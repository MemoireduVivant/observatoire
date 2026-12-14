// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — description textuelle d'un taxon (espèce ou rang supra).
 *
 * Story prep-postepic10-11 (couche serving). Lit la table `taxon_descriptions`
 * (seedée par scripts/ingest_taxon_descriptions.ts depuis Wikidata/Wikipédia) et
 * renvoie le texte + sa provenance, OU `{ description: null }` si absent. Cible :
 * le panneau Description de l'arbre `/especes` (story 10-12).
 *
 * Garanties (AC3) :
 *   - `force-dynamic`, requête **paramétrée** : `cd_ref` ($1) + `rang` ($2) en
 *     paramètres positionnels (valeurs) — jamais interpolés. `rang` est validé en
 *     amont par la whitelist `isTaxonRangDescriptible` (garde 400 précoce).
 *   - `vm('taxon_descriptions')` — schéma résolu par `DB_SCHEMA`, jamais hardcodé.
 *   - **Fallback gracieux** : table absente (instance non encore seedée → 42P01)
 *     → `{ description: null }` (200), pas de 500. Pattern repris de
 *     `/api/taxons/[rang]/[cd_ref]/stats` (VM `observatoire_taxon_rangs`).
 *
 * Couverture partielle assumée (go-ciblé) : l'absence de description est un
 * fonctionnement nominal (long tail invertébré sans article FR), pas une erreur.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { isTaxonRangDescriptible } from '@/lib/taxonRang'
import {
  buildDescriptionSelectSql,
  mapDescriptionRow,
  EMPTY_DESCRIPTION,
  type TaxonDescriptionRow,
} from '@/lib/taxonDescriptions'
import { PG_UNDEFINED } from '@/lib/pgErrors'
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
  if (!isTaxonRangDescriptible(rang)) {
    return NextResponse.json({ error: 'rang invalide' }, { status: 400 })
  }
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  try {
    const result = await pool.query<TaxonDescriptionRow>(
      buildDescriptionSelectSql(vm('taxon_descriptions')),
      [cdRef, rang]
    )
    const payload =
      result.rows.length > 0 ? mapDescriptionRow(result.rows[0]) : EMPTY_DESCRIPTION
    return NextResponse.json(payload, { headers: CACHE_AGGREGATES })
  } catch (error) {
    // Fallback multi-tenant : table absente (instance non seedée → 42P01) ou
    // colonne absente (42703) → description null gracieuse, pas de 500.
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) {
      return NextResponse.json(EMPTY_DESCRIPTION, { headers: CACHE_AGGREGATES })
    }
    console.error('Erreur API taxons/description:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
