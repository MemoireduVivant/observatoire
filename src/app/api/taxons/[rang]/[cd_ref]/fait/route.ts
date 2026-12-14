// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — Capsule Savoir (« Le saviez-vous ») d'un taxon supra (règne…famille). **v2**.
 *
 * Stories backlog-capsule-savoir-mvp (socle) + backlog-capsule-savoir-v2 (liste ≤ 5).
 * Miroir de la route espèce : lit `taxon_facts` et renvoie la **liste ordonnée** (≤ 5)
 * des faits du taxon — ses faits **propres** d'abord, complétés par les faits **hérités**
 * des rangs supérieurs — OU `{ faits: [] }`. Cible : le bloc accordéon de la fiche taxon.
 *
 * Garanties (AC4) :
 *   - `force-dynamic`, requêtes **paramétrées** (`$1`), `vm()` (INV-003). `taxonomie.taxref`
 *     est un schéma source GeoNature (hardcodé, comme `ref_geo`).
 *   - Garde `isTaxonRangSupra(rang)` → 400 (parité routes `/api/taxons/*`).
 *   - Serving strict : `validated_by_human = true` seulement.
 *   - Résolution « jusqu'à 5 » À LA LECTURE : soi → rangs strictement supérieurs
 *     (famille→…→règne), cd_ref via les colonnes `cd_ref_{rang}` du catalogue. Dédup par
 *     `id`. Chaque fait porte le nœud servi (`served_*` + `served_nom_vern`, AC6).
 *   - Fallback gracieux (INV-005) : `PG_UNDEFINED` (42P01/42703) → `{ faits: [] }` en
 *     200. Catalogue absent ⇒ on sert au moins les faits DIRECTS.
 *   - Nom français des nœuds servis (série `backlog-noms-fr`, story 4, D-N7) : tous sont des rangs
 *     supra, nommés par le fichier des noms (`noms-fr.tsv`), identique sur toutes les instances ;
 *     le `nom_vern` TaxRef d'un rang supra n'est plus lu (une requête de moins).
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { isTaxonRangSupra, catalogueRangCol } from '@/lib/taxonRang'
import {
  buildFactSelectSql,
  buildCatalogueAncestrySql,
  supraAncestryCandidates,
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
  params: Promise<{ rang: string; cd_ref: string }>
}

function isPgUndefined(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code
  return !!code && PG_UNDEFINED.has(code)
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
    // 1) Enrichissement d'ascendance — best-effort (catalogue absent → direct-only).
    let catRow: CatalogueAncestryRow | null = null
    try {
      const catRes = await pool.query<CatalogueAncestryRow>(
        buildCatalogueAncestrySql(vm('observatoire_especes_catalogue'), catalogueRangCol(rang)),
        [cdRef],
      )
      catRow = catRes.rows[0] ?? null
    } catch (enrichError) {
      if (!isPgUndefined(enrichError)) throw enrichError
    }

    // 2) Faits validés de l'ascendance (taxon + rangs supérieurs) en une requête.
    const candidates = supraAncestryCandidates(rang, cdRef, catRow)
    const cds = candidateCdRefs(candidates)
    const factRes = await pool.query<TaxonFactRow>(buildFactSelectSql(vm('taxon_facts')), [cds])

    // 3) Noms français des nœuds servis (étiquette « Chez les … », AC6). Série `backlog-noms-fr`
    //    (D-N7) : un rang supra se nomme par le fichier des noms, jamais par le `nom_vern` TaxRef
    //    lu à l'exécution ; sans nom français, `null` (l'étiquette se replie sur le latin).
    const vernByCd = new Map<number, string | null>()
    for (const c of candidates) {
      if (c.rang === 'espece' || !c.nom) continue
      const nom = nomAffichableTaxon({ rang: c.rang, latin: c.nom })
      vernByCd.set(c.cdRef, nom.nature === 'fr' ? nom.principal : null)
    }

    return NextResponse.json(resolveFaitsPayload(cdRef, candidates, factRes.rows, vernByCd), {
      headers: CACHE_AGGREGATES,
    })
  } catch (error) {
    if (isPgUndefined(error)) {
      return NextResponse.json(EMPTY_FAITS, { headers: CACHE_AGGREGATES })
    }
    console.error('Erreur API taxons/fait:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
