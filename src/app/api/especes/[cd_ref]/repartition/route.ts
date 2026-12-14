// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — répartition mondiale d'une espèce (pays d'observation + nb_occ).
 *
 * Story 13-2 (couche serving). Lit la table `taxon_repartition` (seedée par
 * scripts/ingest_taxon_repartition.ts depuis GBIF) et renvoie la liste des pays
 * triée `nb_occ DESC`, OU `{ pays: [], nb_pays: 0 }` si absent. Cible : la carte
 * monde (story 13-4, le héros) et le bloc « En quelques mots » (story 13-5).
 *
 * Garanties (AC3) :
 *   - `force-dynamic`, requête **paramétrée** : `cd_ref` ($1) en paramètre
 *     positionnel (valeur) — jamais interpolé. `parseCdRef` → 400 si invalide.
 *   - `vm('taxon_repartition')` — schéma résolu par `DB_SCHEMA`, jamais hardcodé.
 *   - **Fallback gracieux** : table absente (instance non encore seedée → 42P01)
 *     ou colonne absente (42703) → `{ pays: [], nb_pays: 0 }` (200), pas de 500.
 *     Pattern repris de `/api/taxons/[rang]/[cd_ref]/description`.
 *
 * Couverture partielle assumée (spike 13-1) : l'absence de répartition est un
 * fonctionnement nominal (long tail invertébré non mappé GBIF), pas une erreur.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import {
  buildRepartitionSelectSql,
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
  params: Promise<{ cd_ref: string }>
}

// perimetre-espece-exempt: répartition mondiale GBIF de l'espèce, donnée externe indépendante des observations du territoire (D8)
export const GET = withSiteAccess(async function GET(_request: Request, { params }: RouteContext) {
  const { cd_ref } = await params
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  try {
    const result = await pool.query<RepartitionRow>(
      buildRepartitionSelectSql(vm('taxon_repartition')),
      [cdRef]
    )
    return NextResponse.json(mapRepartitionRows(result.rows), { headers: CACHE_AGGREGATES })
  } catch (error) {
    // Fallback multi-tenant : table absente (instance non seedée → 42P01) ou
    // colonne absente (42703) → répartition vide gracieuse, pas de 500.
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) {
      return NextResponse.json(EMPTY_REPARTITION, { headers: CACHE_AGGREGATES })
    }
    console.error('Erreur API especes/repartition:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
