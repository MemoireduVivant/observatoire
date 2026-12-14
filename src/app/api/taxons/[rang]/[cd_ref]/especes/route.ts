// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — liste des espèces descendantes d'un taxon supra (bloc D2) +
 * statuts agrégés de la descendance.
 *
 * Story 9-4 (architecture §4.1, §7.2). Deux passes SQL :
 *   1. Liste des espèces présentes (`GROUP BY cd_ref` sur `observatoire_commune`
 *      filtré par périmètre de descendance).
 *   2. Statuts BDC des `cd_ref` retournés (`taxonomie.v_bdc_status`,
 *      `= ANY($1::int[])`).
 * `statutsAgreges` est calculé **côté serveur** dans le même payload
 * (`composeTaxonEspecesPayload`) — pas de 2ᵉ requête côté `/stats`.
 *
 * Volumétrie (W2) : pas de `LIMIT` serveur — le spike 9-1 mesure ~604 espèces
 * max (classe Aves), payload modéré ; la limite top-20 est faite côté UI
 * (Story 9-8). `lb_nom` résolu serveur, jamais reçu du client.
 */
import { buildTaxonEspecesObsDistinctesSql } from '@/lib/fiches/comptageObsDistinctes'
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES, entetesSelonPreview } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { getTerritoireConfig } from '@/lib/territoireConfig'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { getRegionRefCdSig } from '@/lib/regionRef'
// Story `backlog-statuts-s6` — Liste rouge préférée du tenant, déjà gatée (AC8/D4). Elle
// doit atteindre `classifyStatuts` : sans elle, ce cube diverge du badge de la fiche.
import { getListeLrPreferee } from '@/lib/statutsConfigServer'
import { coldVmFirstRows } from '@/lib/fiches/coldVmFirst'
import {
  perimetreSupra,
  buildTaxonEspecesSql,
  buildTaxonStatutsSql,
  composeTaxonEspecesPayload,
  STATUTS_AGREGES_VIDE,
  type TaxonEspeceRow,
  type TaxonStatutRow,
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
  const { rang, cd_ref } = await params
  if (!isTaxonRangSupra(rang)) {
    return NextResponse.json({ error: 'rang invalide' }, { status: 400 })
  }
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  try {
    // backlog-admin-04b : `getTaxonLbNom` applique le périmètre de règnes, prévisualisable. La
    // sortie « taxon hors périmètre » ci-dessous dépend donc du lien : gate sur TOUTES les sorties.
    const enPreview = await requetePorteUnPreview()
    const lbNom = await getTaxonLbNom(rang, cdRef)
    if (lbNom === null) {
      return NextResponse.json(
        { especes: [], statutsAgreges: STATUTS_AGREGES_VIDE },
        { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) }
      )
    }
    const { whereCol, param } = perimetreSupra(rang, lbNom)

    // Grain fin : observatoire_commune couvre toute la base.
    const especesVm = getTerritoireConfig('com')!.vm
    // [backlog-perf-fiche-taxon T1/T3] VM-first : la VM species porte le représentant
    // précalculé `repr_cd_ref` → especes sans array_agg par requête ; fallback gracieux vers
    // le live si absente / taxon hors VM. Byte-identique (golden déféré, lynchpin repr 18-37).
    const especesRows = await coldVmFirstRows<TaxonEspeceRow>(
      // D8 (lot comptage) — chemin froid en observations DISTINCTES (la liste d'Aves portait +28,9 %).
      { sql: buildTaxonEspecesObsDistinctesSql(vm('observatoire_taxon_especes')), params: [rang, param] },
      { sql: buildTaxonEspecesSql(especesVm, whereCol), params: [param] },
    )

    if (especesRows.length === 0) {
      return NextResponse.json(
        { especes: [], statutsAgreges: STATUTS_AGREGES_VIDE },
        { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) }
      )
    }

    const cdRefs = especesRows.map((r) => Number(r.cd_ref))
    const statutsResult = await pool.query<TaxonStatutRow>(buildTaxonStatutsSql(), [cdRefs])

    // Région de référence du tenant (story prep-postepic10-7) : priorité LRR/ZDET
    // régionale courante dans l'agrégat de statuts. Défaut neutre si non configurée.
    const regionRef = await getRegionRefCdSig()
    const payload = composeTaxonEspecesPayload(
      especesRows,
      statutsResult.rows,
      regionRef,
      await getListeLrPreferee()
    )
    // ⛔ **UNE RÉPONSE PRÉVISUALISÉE NE VA JAMAIS DANS UN CACHE PARTAGÉ** — correctif de revue
    // adverse de BAS-5. Ce payload est composé à partir de DEUX clés prévisualisables :
    // `region_ref` (depuis BAS-0) et, depuis BAS-5, `statuts_config` via `getListeLrPreferee()`,
    // laquelle entre dans `classifyStatuts` et déplace le verdict Liste rouge (INV-007).
    // `CACHE_AGGREGATES` porte `s-maxage=86400` et un `netlify-vary` FERMÉ où `preview`
    // n'apparaît pas : sans ce gate, l'URL nue et l'URL prévisualisée collapsent sur la même
    // entrée CDN et la configuration d'un visiteur est servie à tous pendant 24 h. Depuis la
    // story backlog-admin-04b, les deux sorties « vides » ci-dessus passent aussi par le gate :
    // la première dépend du périmètre de règnes prévisualisé.
    return NextResponse.json(payload, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
  } catch (error) {
    console.error('Erreur API taxons/especes:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
