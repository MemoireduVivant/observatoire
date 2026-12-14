// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — sous-espèces OBSERVÉES d'une espèce (`/api/especes/[cd_ref]/sous-especes`).
 *
 * Story `backlog-comptage-especes-1-lot-comptage`, D4 : à la place d'une clé admin (qui aurait été
 * un interrupteur pour rallumer le défaut), un bloc de la fiche espèce, pour tous les tenants, sans
 * branche. Il dit ce que la card de `/especes` a replié : la liste des sous-espèces observées, et le
 * total du groupe, qui est le chiffre que la card affiche.
 *
 * Une lecture du catalogue (grain `cd_ref`, ~100 ms pour 11 340 lignes). Validation du `cd_ref`
 * par `parseCdRef` ; l'espèce elle-même est déjà dans le périmètre (la fiche a répondu), et ses
 * sous-espèces partagent son règne.
 *
 * ⚠️ Repli gracieux (INV-005) : catalogue absent (`42P01`) ou d'ancien schéma (`42703`) ⇒ liste
 * vide et `groupe: null`, le bloc ne s'affiche pas. Jamais un 500 pour un bloc facultatif.
 * Aucune clé `admin_config` lue ⇒ `CACHE_AGGREGATES` sans garde de preview.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { toNumber } from '@/lib/taxonStatsQueries'
import { buildSousEspecesObserveesSql } from '@/lib/fiches/comptageObsDistinctes'
import type { SousEspecesPayload } from '@/types/fiche-espece'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ cd_ref: string }>
}

interface Ligne {
  cd_ref: number
  nom_valide: string | null
  nom_vern: string | null
  nb_obs: string | number
  nb_communes: string | number
  nb_obs_groupe: string | number | null
  nb_communes_groupe: string | number | null
}

const VIDE: SousEspecesPayload = { sous_especes: [], groupe: null }

// perimetre-espece-exempt: catalogue brut des sous-espèces lu par le cadre inline de /especes (lecture seule, non filtré) ; la fiche lit obs-distinctes
export const GET = withSiteAccess(async function GET(_request: Request, { params }: RouteContext) {
  const { cd_ref } = await params
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  try {
    const res = await pool.query<Ligne>(buildSousEspecesObserveesSql(vm('observatoire_especes_catalogue')), [cdRef])
    if (res.rows.length === 0) return NextResponse.json(VIDE, { headers: CACHE_AGGREGATES })
    const [premiere] = res.rows
    const payload: SousEspecesPayload = {
      sous_especes: res.rows.map((r) => ({
        cd_ref: Number(r.cd_ref),
        nom_valide: r.nom_valide,
        nom_vern: r.nom_vern,
        nb_obs: toNumber(r.nb_obs),
        nb_communes: toNumber(r.nb_communes),
      })),
      // Le total du groupe est porté par chaque ligne (constant par groupe) : on le lit sur la
      // première. NULL (VM en retard, F2) ⇒ pas de total affiché, jamais un 0.
      groupe:
        premiere.nb_obs_groupe === null || premiere.nb_communes_groupe === null
          ? null
          : { nb_obs: toNumber(premiere.nb_obs_groupe), nb_communes: toNumber(premiere.nb_communes_groupe) },
    }
    return NextResponse.json(payload, { headers: CACHE_AGGREGATES })
  } catch (error) {
    const code = (error as { code?: string } | null)?.code
    // ⛔ Le dégradé n'est PAS mis en cache partagé : il naît d'une VM absente ou d'ancien schéma,
    // un état transitoire (fenêtre entre le déploiement et la bascule). Sous `CACHE_AGGREGATES`,
    // le bloc restait masqué 24 h par espèce déjà visitée APRÈS la bascule (revue adverse, 2026-09-29).
    if (code && PG_UNDEFINED.has(code)) return NextResponse.json(VIDE, { headers: { 'Cache-Control': 'no-store' } })
    console.error('Erreur API especes/sous-especes:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
