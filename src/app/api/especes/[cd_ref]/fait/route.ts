// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — Capsule Savoir (« Le saviez-vous ») d'une espèce. **v2**.
 *
 * Stories backlog-capsule-savoir-mvp (socle) + backlog-capsule-savoir-v2 (liste ≤ 5).
 * Lit `taxon_facts` (seedée à la main, scripts/seed_taxon_facts.sql) et renvoie la
 * **liste ordonnée** (≤ 5) des faits de l'espèce — ses faits **propres** d'abord,
 * complétés par les faits **hérités** de l'ascendance — OU `{ faits: [] }`. Cible : le
 * bloc accordéon « Le saviez-vous » de la fiche espèce (`<CapsuleSavoirBloc>`).
 *
 * Garanties (AC4) :
 *   - `force-dynamic`, requêtes **paramétrées** (`$1`) — jamais concaténées.
 *   - `vm('taxon_facts')` / `vm('taxref_species_map')` / `vm('observatoire_especes_catalogue')`
 *     — schémas résolus par `DB_SCHEMA`, jamais hardcodés (INV-003). `taxonomie.taxref`
 *     est un schéma source GeoNature (hardcodé, comme `ref_geo`).
 *   - Serving strict : seul `validated_by_human = true` (gate du bloc permanent).
 *   - Résolution « jusqu'à 5 » À LA LECTURE : propres → groupe (espèce parente via
 *     `taxref_species_map` → famille…règne via `cd_ref_{rang}` du catalogue), dédup par
 *     `id`. Chaque fait porte le nœud servi (`served_*` + `served_nom_vern`, AC6).
 *   - Fallback gracieux (INV-005) : `taxon_facts` absente (`PG_UNDEFINED` = 42P01/42703)
 *     → `{ faits: [] }` en 200, pas de 500. L'enrichissement d'ascendance ET la
 *     résolution vernaculaire sont best-effort : catalogue/map/taxref absents ⇒ on sert
 *     au moins les faits DIRECTS (étiquettes de groupe repliées sur le scientifique).
 *   - Nom français des nœuds servis (série `backlog-noms-fr`, story 4, D-N7) : une espèce, par
 *     `nomFrancaisEspece` sur son `nom_vern` TaxRef (seule lecture TaxRef) ; un rang supra, par le
 *     fichier des noms (`noms-fr.tsv`), jamais par son `nom_vern` TaxRef.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import {
  buildFactSelectSql,
  buildCatalogueAncestrySql,
  buildVernSelectSql,
  firstVernacular,
  especeAncestryCandidates,
  candidateCdRefs,
  resolveFaitsPayload,
  EMPTY_FAITS,
  type CatalogueAncestryRow,
  type TaxonFactRow,
} from '@/lib/taxonFacts'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ cd_ref: string }>
}

function isPgUndefined(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code
  return !!code && PG_UNDEFINED.has(code)
}

// perimetre-espece-exempt: fait marquant éditorial de l'espèce, sans chiffre d'observations du territoire (D8)
export const GET = withSiteAccess(async function GET(_request: Request, { params }: RouteContext) {
  const { cd_ref } = await params
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  try {
    // 1) Enrichissement d'ascendance — best-effort. Si le catalogue ou la map sont
    //    absents (instance non seedée → 42P01), on retombe sur les faits DIRECTS plutôt
    //    que de perdre toute la Capsule : l'ascendance est un bonus, pas un prérequis.
    let cdRefSp: number | null = null
    let catRow: CatalogueAncestryRow | null = null
    try {
      const mapRes = await pool.query<{ cd_ref_sp: number | string | null }>(
        `SELECT cd_ref_sp FROM ${vm('taxref_species_map')} WHERE cd_ref = $1 LIMIT 1`,
        [cdRef],
      )
      const raw = mapRes.rows[0]?.cd_ref_sp
      cdRefSp = raw == null ? null : Number(raw)
      // Pour un taxon absent de la map (genre, famille…) on interroge le catalogue sur
      // SON PROPRE cd_ref : ce repli ne dit pas « c'est une espèce », il dit « quelle
      // ligne de catalogue lire pour l'ascendance ».
      // espece-key-exempt: résolution d'ascendance, aucun comptage d'espèces ici
      const speciesCd = cdRefSp ?? cdRef
      const catRes = await pool.query<CatalogueAncestryRow>(
        buildCatalogueAncestrySql(vm('observatoire_especes_catalogue'), 'cd_ref'),
        [speciesCd],
      )
      catRow = catRes.rows[0] ?? null
    } catch (enrichError) {
      if (!isPgUndefined(enrichError)) throw enrichError
      // catalogue/map absents → direct-only, cdRefSp/catRow restent null.
    }

    // 2) Faits validés de l'ascendance (fiche + ancêtres) en une requête paramétrée.
    const candidates = especeAncestryCandidates(cdRef, cdRefSp, catRow)
    const cds = candidateCdRefs(candidates)
    const factRes = await pool.query<TaxonFactRow>(buildFactSelectSql(vm('taxon_facts')), [cds])

    // 3) Noms français des nœuds servis (étiquette « Chez les … », AC6). Série `backlog-noms-fr`
    //    (D-N7) : un rang supra se nomme par le fichier des noms, identique sur toutes les instances ;
    //    seules les ESPÈCES lisent leur `nom_vern` TaxRef, best-effort : taxref absent (base vierge
    //    → 42P01) ⇒ étiquette repliée sur le scientifique.
    const vernByCd = new Map<number, string | null>()
    for (const c of candidates) {
      if (c.rang === 'espece' || !c.nom) continue
      const nom = nomAffichableTaxon({ rang: c.rang, latin: c.nom })
      vernByCd.set(c.cdRef, nom.nature === 'fr' ? nom.principal : null)
    }
    const cdsEspeces = candidateCdRefs(candidates.filter((c) => c.rang === 'espece'))
    try {
      const vernRes = await pool.query<{ cd_ref: number | string; nom_vern: string | null }>(
        buildVernSelectSql(),
        [cdsEspeces],
      )
      for (const r of vernRes.rows) {
        const cd = Number(r.cd_ref)
        // Une ligne hors des espèces demandées ne nomme rien : un rang supra garde le fichier.
        if (cdsEspeces.includes(cd)) vernByCd.set(cd, firstVernacular(r.nom_vern, cd))
      }
    } catch (vernError) {
      if (!isPgUndefined(vernError)) throw vernError
    }

    return NextResponse.json(resolveFaitsPayload(cdRef, candidates, factRes.rows, vernByCd), {
      headers: CACHE_AGGREGATES,
    })
  } catch (error) {
    // Fallback multi-tenant : `taxon_facts` absente (instance non seedée → 42P01) ou
    // colonne absente (42703) → `{ faits: [] }` gracieux, pas de 500.
    if (isPgUndefined(error)) {
      return NextResponse.json(EMPTY_FAITS, { headers: CACHE_AGGREGATES })
    }
    console.error('Erreur API especes/fait:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
