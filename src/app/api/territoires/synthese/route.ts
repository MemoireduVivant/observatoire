// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
// B11 — triage des coupures d'infrastructure, extrait une fois pour les 17 routes du répertoire.
import { reponseCoupure } from '@/lib/reponseCoupure'
import pool from '@/lib/db'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import type { SyntheseInsee } from '@/types'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'
import { SQL_COLONNES_DILUTION_VM, SQL_COLONNES_DILUTION_VM_V3, SQL_COLONNES_DILUTION_VM_V5, estColonneAbsente } from '@/lib/sensibilite/dilution'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

export const GET = withSiteAccess(async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')?.toLowerCase() ?? 'com'
  const code = searchParams.get('code') ?? null
  // Story backlog-revue-demo (AC6, constat B2-A-03) : sans `code`, la route lisait toute la VM du
  // type, sous un cache public de 24 h. Tous les appelants envoient la zone (`src/utils/csvLoader.ts`).
  if (!code) {
    return NextResponse.json({ error: 'Code de zone requis' }, { status: 400 })
  }

  const config = await resolveTerritoireConfig(type)
  if (!config) {
    return NextResponse.json({ error: 'Type non supporté' }, { status: 400 })
  }

  try {
    // Sécurité : config.vm / config.codeCol / config.typeCol sont des identifiants SQL provenant de
    // TERRITOIRE_CONFIG (constante statique serveur) — ne peuvent pas être paramétrés en PostgreSQL.
    // config.typeVal est une valeur et est passé en paramètre positionnel ($2).
    const typeFilter = config.typeVal ? ` AND ${config.typeCol} = $2` : ''
    const params = config.typeVal ? [code, config.typeVal] : [code]
    // Story backlog-sensibilite-7 : la part diluée, la part signalée et le grain le plus fin, à
    // la ligne (zone × an × mois × cd_ref), jamais sommés entre zones (INV-013). Une VM d'avant
    // la story ou d'avant la couche (`42703`) se relit sans eux : le feed d'avant, toutes les
    // observations précises, jamais un 500.
    const lire = (colonnes: string | null) => pool.query<{
      code_zone: string
      an_obs: number
      mois_obs: number
      cd_ref: string
      cd_ref_sp: string
      nb_obs: number
      nb_obs_diluees?: number
      nb_obs_signalees?: number
      grain_dilue?: string | null
      grains_signales?: number
    }>(`
      SELECT
        ${config.codeCol}             AS code_zone,
        an_obs,
        mois_obs,
        cd_ref::text                  AS cd_ref,
        cd_ref_sp::text               AS cd_ref_sp,
        SUM(nb_obs)::int              AS nb_obs${colonnes ? `,
        ${colonnes}` : ''}
      FROM ${config.vm}
      WHERE ${config.codeCol} = $1${typeFilter}
      GROUP BY ${config.codeCol}, an_obs, mois_obs, cd_ref, cd_ref_sp
      ORDER BY ${config.codeCol}, an_obs, mois_obs, cd_ref
    `, params)
    // Quatre paliers, du plus riche au plus pauvre : les grains des signalées (story
    // backlog-diffusion-etiquette-compte : l'étiquette cite le grain réel), les colonnes de la
    // story 7 (l'étiquette lit le repli), celles de la story 4 seules (`nb_obs_diluees` : mention,
    // compteur et mois tramés restent, sans étiquette), puis le feed d'avant la couche.
    const lireParPaliers = async () => {
      for (const colonnes of [SQL_COLONNES_DILUTION_VM_V5, SQL_COLONNES_DILUTION_VM, SQL_COLONNES_DILUTION_VM_V3]) {
        try {
          return await lire(colonnes)
        } catch (error) {
          if (!estColonneAbsente(error)) throw error
        }
      }
      return lire(null)
    }
    const result = await lireParPaliers()

    const data: SyntheseInsee[] = result.rows.map(row => ({
      'Insee (Synthese!Insee)': row.code_zone,
      'An Obs': row.an_obs,
      'Mois Obs': row.mois_obs,
      'Cd Ref': row.cd_ref,
      // [20-2] repli sous-espèce → espèce parente pour le comptage client
      'Cd Ref Sp': row.cd_ref_sp,
      'Nb Obs': row.nb_obs,
      ...(row.nb_obs_diluees === undefined
        ? {}
        : {
            'Nb Obs Diluees': row.nb_obs_diluees,
            'Nb Obs Signalees': row.nb_obs_signalees ?? 0,
            'Grain Dilue': row.grain_dilue ?? null,
            ...(row.grains_signales === undefined ? {} : { 'Grains Signales': row.grains_signales ?? 0 }),
          }),
    }))

    return NextResponse.json(data, { headers: CACHE_AGGREGATES })
  } catch (error) {
    // ⛔ **B11 — TRIAGE DE LA COUPURE AVANT LE 500.** Une panne d'infrastructure transitoire
    // (plus aucune connexion disponible, requête annulée, socket morte) sort en `503` NOMMÉ et
    // réessayable, jamais en « Erreur serveur » anonyme : « il était trop long » et « il n'y
    // avait plus de connexion » appellent des remèdes OPPOSÉS, et les confondre a déjà coûté
    // une story. ⛔ Tout le reste garde son `500`, à commencer par le `42P01` d'INV-005, dont
    // le repli gracieux ne doit JAMAIS être remplacé par une panne d'infrastructure.
    const coupure = reponseCoupure(error, { route: 'territoires/synthese', type, code })
    if (coupure) return coupure
    console.error('Erreur API territoires/synthese:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
