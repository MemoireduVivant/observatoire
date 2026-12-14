// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — **cube structure** de la descendance d'un taxon supra (Epic 16,
 * story 16-3, insight A.12 « socle mutualisé »).
 *
 * Route **lazy** et **taxon-only** : une seule route alimente les douze stats de
 * structure/composition (`scatterRichesse`, `swarmplotEspeces`, `radarComparaison`,
 * `bumpFamilles`, `areaBumpFamilles`, `topEspeces`, `accumulationCurve`,
 * `decouvertesAnnuelles`, `funnelFraicheur` taxon, `heatmapGroupe`, `sunburstTaxo`,
 * `treemapTaxo`) — chaque composant n'est qu'une marginale/projection côté client
 * (câblage 16-6/16-7), **y compris la hiérarchie radiale** (rollup pur des colonnes
 * d'ascendance déjà dénormalisées : garde A.12 levée). Pas appelée dans `/stats`
 * systématique (scan large des espèces × années + 5 colonnes d'ascendance).
 *
 * Miroir structurel de `/api/taxons/[rang]/[cd_ref]/especes`, **plus simple** :
 * 2 passes SQL sur la **seule** VM grain fin (`observatoire_commune`), aucune
 * lecture des observations, de `v_bdc_status` ni de `taxref`, pas de `getRegionRefCdSig` ni de
 * `classifyStatuts` (versant structure, pas conservation) :
 *   1. Cube par espèce × année + ascendance (`buildTaxonStructureSql`,
 *      `GROUP BY cd_ref, an_obs`).
 *   2. Saisonnalité `(mois × group2_inpn)` (`buildTaxonSaisonnaliteGroupeSql`,
 *      sibling aggregate distinct du cube — `heatmapGroupe`).
 * Le cube est composé **côté serveur** (`composeTaxonStructureCube`) → une ligne
 * par `cd_ref`, identité préservée (`COUNT(DISTINCT)` non additif sur l'année
 * reste exact côté client).
 *
 * `lb_nom` résolu serveur, jamais reçu du client. Fallback gracieux `PG_UNDEFINED`
 * (`42P01`/`42703`, instance mdv minimale / colonne d'ascendance absente) → cube
 * vide en 200, jamais 500.
 */
import { buildTaxonStructureObsDistinctesSql } from '@/lib/fiches/comptageObsDistinctes'
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES, entetesSelonPreview } from '@/lib/cacheHeaders'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { parseCdRef } from '@/lib/validateCdRef'
import { getTerritoireConfig } from '@/lib/territoireConfig'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { coldVmFirstRows } from '@/lib/fiches/coldVmFirst'
import {
  perimetreSupra,
  buildTaxonStructureSql,
  buildTaxonSaisonnaliteGroupeSql,
  composeTaxonStructureCube,
  STRUCTURE_CUBE_VIDE,
  type TaxonStructureRow,
  type TaxonSaisonGroupeRow,
} from '@/lib/taxonStatsQueries'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ rang: string; cd_ref: string }>
}

export const GET = withSiteAccess(async function GET(_request: Request, { params }: RouteContext) {
  // backlog-admin-04b : cette route lit le périmètre de règnes, prévisualisable ⇒ jamais de cache
  // partagé sous preview (`entetesSelonPreview`).
  const enPreview = await requetePorteUnPreview()
  const { rang, cd_ref } = await params
  if (!isTaxonRangSupra(rang)) {
    return NextResponse.json({ error: 'rang invalide' }, { status: 400 })
  }
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  try {
    const lbNom = await getTaxonLbNom(rang, cdRef)
    if (lbNom === null) {
      return NextResponse.json(STRUCTURE_CUBE_VIDE, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
    }
    const { whereCol, param } = perimetreSupra(rang, lbNom)

    // Grain fin : observatoire_commune couvre toute la base + porte l'ascendance.
    const structureVm = getTerritoireConfig('com')!.vm

    // Pass 1 — cube par espèce × année + ascendance taxonomique.
    // [backlog-perf-fiche-taxon T1] VM-first : la VM species pré-agrège d'un cran
    // (structure·Aves 739 → ~12 ms) ; fallback gracieux vers le live si absente / taxon
    // hors VM. Byte-identique (golden déféré).
    const structureRows = await coldVmFirstRows<TaxonStructureRow>(
      // D8 (lot comptage) — chemin froid en observations DISTINCTES.
      { sql: buildTaxonStructureObsDistinctesSql(vm('observatoire_taxon_especes')), params: [rang, param] },
      { sql: buildTaxonStructureSql(structureVm, whereCol), params: [param] },
    )

    if (structureRows.length === 0) {
      return NextResponse.json(STRUCTURE_CUBE_VIDE, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
    }

    // Pass 2 — saisonnalité (mois × groupe), sibling aggregate distinct du cube.
    // ⚠️ Reste en LIVE : grain (mois × group2 × ordre × famille) non couvert par les VMs
    // agrégats (species = an sans mois ; coarse = mois sans group2/ascendance). Résidu
    // assumé (hors périmètre T1/T2 ; le gain prouvé porte sur le cube cd_ref × année).
    const saisonResult = await pool.query<TaxonSaisonGroupeRow>(
      buildTaxonSaisonnaliteGroupeSql(structureVm, whereCol),
      [param]
    )

    const payload = composeTaxonStructureCube(structureRows, saisonResult.rows)
    return NextResponse.json(payload, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
  } catch (error) {
    // Fallback gracieux : VM/relation/colonne absente (instance mdv minimale,
    // colonne d'ascendance absente) → cube vide en 200, jamais 500.
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      PG_UNDEFINED.has(String((error as { code: string }).code))
    ) {
      return NextResponse.json(STRUCTURE_CUBE_VIDE, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
    }
    console.error('Erreur API taxons/structure:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
