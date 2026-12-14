// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
// B11 — triage des coupures d'infrastructure, extrait une fois pour les 17 routes du répertoire.
import { reponseCoupure } from '@/lib/reponseCoupure'
import pool from '@/lib/db'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

// concordance-exempt: route sans appelant dans src (loadTerritoirePhenoAnnuel n'est jamais appelé), son chiffre n'atteint aucun visiteur ; à rouvrir si elle est rebranchée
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
    const typeFilter = config.typeVal ? ` AND ${config.typeCol} = $2` : ''
    const result = await pool.query<{ an_obs: number; mois_obs: number; nb_obs: number }>(`
      SELECT
        an_obs,
        mois_obs,
        SUM(nb_obs)::int AS nb_obs
      FROM ${config.vm}
      WHERE ${config.codeCol} = $1${typeFilter}
      GROUP BY an_obs, mois_obs
      ORDER BY an_obs, mois_obs
    `, config.typeVal ? [code, config.typeVal] : [code])

    return NextResponse.json(result.rows, { headers: CACHE_AGGREGATES })
  } catch (error) {
    // ⛔ **B11 — TRIAGE DE LA COUPURE AVANT LE 500.** Une panne d'infrastructure transitoire
    // (plus aucune connexion disponible, requête annulée, socket morte) sort en `503` NOMMÉ et
    // réessayable, jamais en « Erreur serveur » anonyme : « il était trop long » et « il n'y
    // avait plus de connexion » appellent des remèdes OPPOSÉS, et les confondre a déjà coûté
    // une story. ⛔ Tout le reste garde son `500`, à commencer par le `42P01` d'INV-005, dont
    // le repli gracieux ne doit JAMAIS être remplacé par une panne d'infrastructure.
    const coupure = reponseCoupure(error, { route: 'territoires/pheno-annuel', type, code })
    if (coupure) return coupure
    console.error('Erreur API territoires/pheno-annuel:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
