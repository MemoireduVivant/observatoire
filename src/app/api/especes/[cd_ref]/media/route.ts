// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — photos d'une espèce (carrousel du bloc « En quelques mots », 13-5).
 *
 * Story 13-3 (couche serving). Lit la table `taxon_media` (seedée par
 * scripts/ingest_taxon_media.ts depuis iNaturalist) et renvoie jusqu'à N photos
 * triées par `rang ASC` (default_photo en tête), filtrées selon le flag tenant
 * `photos_nc_allowed`, OU `{ photos: [] }` si absent.
 *
 * Garanties (AC3) :
 *   - `force-dynamic`, requête **paramétrée** : `cd_ref` ($1) en paramètre
 *     positionnel (valeur) — jamais interpolé. `parseCdRef` → 400 si invalide.
 *   - `vm('taxon_media')` — schéma résolu par `DB_SCHEMA`, jamais hardcodé.
 *   - **Filtre licence par tenant** : `photos_nc_allowed` (D3, défaut `true`). Si
 *     `false` → seules les licences commerciales (D2) ; sinon toutes les stockées.
 *   - **Fallback gracieux** : table absente (instance non seedée → 42P01) ou
 *     colonne absente (42703) → `{ photos: [] }` (200), pas de 500.
 *
 * Couverture partielle assumée (spike 13-1, photos ~94 % mais ~68 % utilisables
 * sur AuRA / ~18 % si NC masqué) : l'absence de photo est un fonctionnement
 * nominal (état sans-photo digne, 13-5), pas une erreur.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { getPhotosNcAllowed } from '@/lib/adminConfig'
import {
  buildMediaSelectSql,
  mapMediaRows,
  filterByTenant,
  EMPTY_MEDIA,
  type MediaRow,
} from '@/lib/taxonMedia'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ cd_ref: string }>
}

// perimetre-espece-exempt: photos de l'espèce elle-même ; les sous-espèces ont leurs propres fiches et leurs propres photos (D8)
export const GET = withSiteAccess(async function GET(_request: Request, { params }: RouteContext) {
  const { cd_ref } = await params
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  try {
    const result = await pool.query<MediaRow>(buildMediaSelectSql(vm('taxon_media')), [cdRef])
    const ncAllowed = await getPhotosNcAllowed()
    const { photos } = mapMediaRows(result.rows)
    return NextResponse.json({ photos: filterByTenant(photos, ncAllowed) }, { headers: CACHE_AGGREGATES })
  } catch (error) {
    // Fallback multi-tenant : table absente (instance non seedée → 42P01) ou
    // colonne absente (42703) → photos vides gracieuses, pas de 500.
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) {
      return NextResponse.json(EMPTY_MEDIA, { headers: CACHE_AGGREGATES })
    }
    console.error('Erreur API especes/media:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
