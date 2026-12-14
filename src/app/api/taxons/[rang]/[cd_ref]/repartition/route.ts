// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — répartition mondiale **agrégée** d'un taxon supra (D4/D6).
 *
 * Story 13-2 (couche serving). Agrège `SUM(nb_occ)` par `country_code` sur les
 * espèces descendantes du taxon : filtre la VM catalogue (Epic 10-1) sur sa
 * colonne `cd_ref_{rang}` (entier) et joint la table `taxon_repartition` sur
 * `cd_ref`. Renvoie la liste des pays triée `nb_occ DESC`, OU
 * `{ pays: [], nb_pays: 0 }`. Pas d'espèce représentative pour la répartition
 * (agrégation de toute la descendance). Cible : carte monde (13-4) + bloc (13-5)
 * sur les fiches taxon supra.
 *
 * Garanties (AC4) :
 *   - `rang` validé via whitelist `isTaxonRangSupra` (`taxonRang.ts`, 5 rangs,
 *     `espece` exclu) → 400 sinon. La colonne `cd_ref_{rang}` est dérivée d'une
 *     constante serveur whitelistée (`RANG_COL`), jamais du param HTTP brut.
 *   - `cd_ref` ($1) = cd_ref **entier** du taxon supra, paramètre positionnel
 *     (valeur D6) — jamais un nom, jamais interpolé. `parseCdRef` → 400 si invalide.
 *   - `force-dynamic`, `vm('observatoire_especes_catalogue')` + `vm('taxon_repartition')`,
 *     jamais hardcodé.
 *   - **Fallback gracieux** : table de répartition OU VM catalogue absente
 *     (instance non seedée / mdv sans la VM Epic 10 → 42P01) ou colonne absente
 *     (42703) → `{ pays: [], nb_pays: 0 }` (200), pas de 500. Route taxon muette
 *     mais fiche jamais cassée. Dépendance de seed taxon supra : la VM
 *     `observatoire_especes_catalogue` est présente sur `web`, à créer via
 *     mdv-pipeline sur `mdv`.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import {
  buildRepartitionAggSql,
  mapRepartitionRows,
  EMPTY_REPARTITION,
  type RepartitionRow,
} from '@/lib/taxonRepartition'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ rang: string; cd_ref: string }>
}

// concordance-exempt: occurrences GBIF mondiales par pays, donnée externe qu'aucune autre surface du produit ne compte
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
    const result = await pool.query<RepartitionRow>(
      buildRepartitionAggSql(vm('observatoire_especes_catalogue'), vm('taxon_repartition'), rang),
      [cdRef]
    )
    return NextResponse.json(mapRepartitionRows(result.rows), { headers: CACHE_AGGREGATES })
  } catch (error) {
    // Fallback multi-tenant : table de répartition OU VM catalogue absente (42P01)
    // ou colonne absente (42703) → répartition vide gracieuse, pas de 500.
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) {
      return NextResponse.json(EMPTY_REPARTITION, { headers: CACHE_AGGREGATES })
    }
    console.error('Erreur API taxons/repartition:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
