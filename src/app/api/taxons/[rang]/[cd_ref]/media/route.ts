// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — photo(s) d'un taxon supra via son **espèce représentative** (D4).
 *
 * ┌──────────────────────────────────────────────────────────────────────────────────┐
 * │ ⚠️ DÉPRÉCIÉE (2026-08-03) — PLUS AUCUN CONSOMMATEUR DE RENDU. NE PAS RECÂBLER.     │
 * └──────────────────────────────────────────────────────────────────────────────────┘
 *
 * La règle « une famille est représentée par son espèce la plus observée »
 * (`nb_obs DESC LIMIT 1`) s'est révélée **structurellement fragile** : `taxon_media` est une
 * table d'enrichissement partiellement peuplée par construction (couverture mesurée 77 % sur
 * une base réelle le 2026-08-03), donc un `LIMIT 1` a une probabilité non négligeable de tomber sur
 * une espèce non seedée — et cette probabilité croît avec le nombre d'espèces rares, c'est-à-dire
 * exactement là où l'observatoire a de la valeur. Constaté en prod : **Aphididae** → aucune
 * photo alors que 10 de ses espèces filles sont illustrées ; **Arthropodes** → 5 photos du seul
 * Vulcain là où la fiche en montrait 10 espèces.
 *
 * Les deux surfaces (cadre d'aperçu de l'arbre, fiche) servent désormais `/enfants-media`
 * (galerie d'espèces filles) via l'arbitre unique `useFicheImages`. Cette route reste en place
 * uniquement parce que sa suppression demande d'abord une mesure de trafic tiers — pas parce
 * qu'elle serait encore la bonne réponse à « les photos de ce taxon ».
 *
 * ⚠️ Ne PAS la faire retomber sur les espèces filles « pour réparer » : une route dont la
 * sémantique dépend de l'état du seed renvoie tantôt 1 espèce, tantôt 10, pour le même appel.
 * Les fallbacks gracieux de ce projet replient sur RIEN (`42P01` → payload vide), jamais sur
 * autre chose.
 *
 * Story 13-3 (couche serving). Un taxon supra (règne…famille) n'a pas de photo
 * propre : on dérive AUTO l'espèce la plus observée de sa descendance (catalogue
 * Epic 10-1, `cd_ref_{rang}` + `nb_obs DESC LIMIT 1`, aucune curation A.5) puis on
 * renvoie SES photos `taxon_media`, filtrées par le flag tenant — mêmes règles que
 * la route espèce (AC3). Renvoie `{ photos: [] }` si pas d'espèce représentative
 * (catalogue absent / vide) ou pas de photo.
 *
 * Garanties (AC4) :
 *   - `rang` validé via whitelist `isTaxonRangSupra` (`taxonRang.ts`, 5 rangs,
 *     `espece` exclu) → 400 sinon. La colonne `cd_ref_{rang}` est dérivée d'une
 *     constante serveur whitelistée (`catalogueRangCol`), jamais du param HTTP brut.
 *   - `cd_ref` ($1) = cd_ref **entier** du taxon supra, paramètre positionnel —
 *     jamais un nom, jamais interpolé. `parseCdRef` → 400 si invalide.
 *   - `force-dynamic`, `vm('observatoire_especes_catalogue')` + `vm('taxon_media')`,
 *     jamais hardcodé.
 *   - **Fallback gracieux** : VM catalogue OU table media absente (42P01) / colonne
 *     absente (42703) → `{ photos: [] }` (200), pas de 500.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { getPhotosNcAllowed } from '@/lib/adminConfig'
import {
  buildRepresentativeSpeciesSql,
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
  params: Promise<{ rang: string; cd_ref: string }>
}

// concordance-exempt: route dépréciée sans consommateur, nb_obs n'y sert qu'à choisir l'espèce représentative, aucun chiffre n'est renvoyé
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
    // 1. Espèce représentative (la plus observée de la descendance, D4).
    const rep = await pool.query<{ cd_ref: number }>(
      buildRepresentativeSpeciesSql(vm('observatoire_especes_catalogue'), rang),
      [cdRef]
    )
    if (rep.rows.length === 0) {
      return NextResponse.json(EMPTY_MEDIA, { headers: CACHE_AGGREGATES })
    }

    // 2. Photos de cette espèce, filtrées par le flag tenant.
    const result = await pool.query<MediaRow>(buildMediaSelectSql(vm('taxon_media')), [
      rep.rows[0].cd_ref,
    ])
    const ncAllowed = await getPhotosNcAllowed()
    const { photos } = mapMediaRows(result.rows)
    return NextResponse.json({ photos: filterByTenant(photos, ncAllowed) }, { headers: CACHE_AGGREGATES })
  } catch (error) {
    // Fallback multi-tenant : VM catalogue OU table media absente (42P01) ou colonne
    // absente (42703) → photos vides gracieuses, pas de 500.
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) {
      return NextResponse.json(EMPTY_MEDIA, { headers: CACHE_AGGREGATES })
    }
    console.error('Erreur API taxons/media:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
