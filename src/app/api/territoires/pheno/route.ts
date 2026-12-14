// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
// B11 — triage des coupures d'infrastructure, extrait une fois pour les 17 routes du répertoire.
import { reponseCoupure } from '@/lib/reponseCoupure'
import pool from '@/lib/db'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import type { PhenoMoisInsee } from '@/types'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'
import { estColonneAbsente } from '@/lib/sensibilite/dilution'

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
    // Story backlog-sensibilite-7 : la part diluée par mois (mois tramés des exports PDF). VM
    // d'avant la story ou d'avant la couche (`42703`) : relue sans elle, le feed d'avant.
    const lire = (avecDilution: boolean) => pool.query<{
      code_zone: string
      mois_obs: number
      cd_ref: string
      nb_donnees: number
      nb_donnees_diluees?: number
    }>(`
      SELECT
        ${config.codeCol}             AS code_zone,
        mois_obs,
        cd_ref::text                  AS cd_ref,
        SUM(nb_obs)::int              AS nb_donnees${avecDilution ? ',\n        SUM(nb_obs_diluees)::int AS nb_donnees_diluees' : ''}
      FROM ${config.vm}
      WHERE ${config.codeCol} = $1${typeFilter}
      GROUP BY ${config.codeCol}, mois_obs, cd_ref
      ORDER BY ${config.codeCol}, mois_obs, cd_ref
    `, params)
    let result
    try {
      result = await lire(true)
    } catch (error) {
      if (!estColonneAbsente(error)) throw error
      result = await lire(false)
    }

    const data: PhenoMoisInsee[] = result.rows.map(row => ({
      'Insee (Pheno!Mois!Insee)': row.code_zone,
      'Mois Obs': row.mois_obs,
      'CD REF (pheno!mois!insee)': row.cd_ref,
      'Nb Donnees': row.nb_donnees,
      ...(row.nb_donnees_diluees === undefined ? {} : { 'Nb Donnees Diluees': row.nb_donnees_diluees }),
    }))

    return NextResponse.json(data, { headers: CACHE_AGGREGATES })
  } catch (error) {
    // ⛔ **B11 — TRIAGE DE LA COUPURE AVANT LE 500.** Une panne d'infrastructure transitoire
    // (plus aucune connexion disponible, requête annulée, socket morte) sort en `503` NOMMÉ et
    // réessayable, jamais en « Erreur serveur » anonyme : « il était trop long » et « il n'y
    // avait plus de connexion » appellent des remèdes OPPOSÉS, et les confondre a déjà coûté
    // une story. ⛔ Tout le reste garde son `500`, à commencer par le `42P01` d'INV-005, dont
    // le repli gracieux ne doit JAMAIS être remplacé par une panne d'infrastructure.
    const coupure = reponseCoupure(error, { route: 'territoires/pheno', type, code })
    if (coupure) return coupure
    console.error('Erreur API territoires/pheno:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
