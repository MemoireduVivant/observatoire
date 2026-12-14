// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — galerie des « espèces filles » illustrées d'un taxon supra (18-23).
 *
 * Donnée d'enrichissement (hors-matrice parité) : pour rendre la **diversité** d'une
 * famille/ordre/classe/phylum/règne, renvoie un **round-robin stratifié d'espèces
 * filles × 1 photo seedée** (story 18-48 : 1 espèce de chaque sous-groupe puis on
 * reboucle, photo choisie par offset hebdomadaire déterministe) + `nbEspecesTotal`
 * (compte de TOUTES les espèces filles, avec ou sans photo) pour le label « N sur M ».
 * Chaque vignette mène à sa fiche espèce (UI = story 18-24). Le seed `taxon_media` est
 * la story 18-25 — sans lui, `especes: []` est NOMINAL (pas un bug).
 *
 * Garanties :
 *   - `rang` validé via whitelist `isTaxonRangSupra` (`taxonRang.ts`, 5 rangs,
 *     `espece`/`genre` exclus) → 400 sinon. La colonne `cd_ref_{rang}` est dérivée
 *     d'une constante serveur whitelistée (`catalogueRangCol`), jamais du param brut.
 *   - `cd_ref` ($1) = cd_ref **entier** du taxon supra, paramètre positionnel ;
 *     limite ($2) = `ENFANTS_MEDIA_LIMIT`. `parseCdRef` → 400 si invalide.
 *   - **Filtre tenant partagé EXISTS == LATERAL** (piège n°1) : `getPhotosNcAllowed()`
 *     gouverne l'injection SQL de la clause licence commerciale à l'identique dans le
 *     CTE `eligibles` ET le sous-select du pick (où le `COUNT(*) OVER ()` est
 *     post-filtre) — pas de `filterByTenant` JS ici.
 *   - **Seed du pick photo** : `seedBase(rang, isoWeek(new Date()))` calculé ICI (seule
 *     frontière impure, AC8) et passé en `$2` du SELECT.
 *   - `force-dynamic`, `vm('observatoire_especes_catalogue')` + `vm('taxon_media')`,
 *     `CACHE_AGGREGATES`.
 *   - **Fallback gracieux** : VM catalogue OU table media absente (42P01) / colonne
 *     absente (42703) → `EMPTY_ENFANTS_MEDIA` (200), pas de 500.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { getPhotosNcAllowed } from '@/lib/adminConfig'
import { seedBase, isoWeek } from '@/lib/taxonMediaSeed'
import {
  buildEnfantsMediaSql,
  buildEnfantsCountSql,
  mapEnfantsMediaRows,
  ENFANTS_MEDIA_LIMIT,
  EMPTY_ENFANTS_MEDIA,
  type EnfantMediaRow,
} from '@/lib/taxonEnfantsMedia'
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
    // Le flag tenant gouverne l'injection de la clause licence DANS le LATERAL
    // (piège n°1) → résolu AVANT de construire le SQL SELECT.
    const ncAllowed = await getPhotosNcAllowed()
    const catalogueTable = vm('observatoire_especes_catalogue')
    const mediaTable = vm('taxon_media')

    // Frontière pure/impure (AC8) : SEULE la route lit l'horloge. `seedBase` (décalage
    // inter-niveau + n° de semaine ISO) part en paramètre SQL `$2` du SELECT ; les
    // helpers purs (`taxonMediaSeed`, `taxonEnfantsMedia`) n'appellent jamais `now()`.
    const seed = seedBase(rang, isoWeek(new Date()))

    // COUNT total (toutes espèces filles) + SELECT round-robin seedé, en parallèle.
    const [countRes, selectRes] = await Promise.all([
      pool.query<{ nb_especes_total: number }>(buildEnfantsCountSql(catalogueTable, rang), [cdRef]),
      pool.query<EnfantMediaRow>(
        buildEnfantsMediaSql(catalogueTable, mediaTable, rang, ncAllowed),
        [cdRef, seed, ENFANTS_MEDIA_LIMIT]
      ),
    ])

    const nbEspecesTotal = Number(countRes.rows[0]?.nb_especes_total ?? 0)
    return NextResponse.json(mapEnfantsMediaRows(selectRes.rows, nbEspecesTotal), {
      headers: CACHE_AGGREGATES,
    })
  } catch (error) {
    // Fallback multi-tenant : VM catalogue OU table media absente (42P01) ou colonne
    // absente (42703) → galerie vide gracieuse, pas de 500.
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) {
      return NextResponse.json(EMPTY_ENFANTS_MEDIA, { headers: CACHE_AGGREGATES })
    }
    console.error('Erreur API taxons/enfants-media:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
