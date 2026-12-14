// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route /api/territoires/funnel — comptage espèces par tranche de fraîcheur.
 *
 * Agrège depuis la VM territoire (grain mensuel). Retourne 4 scalaires.
 *
 * Params :
 *   ?type=com (défaut) — type de territoire
 *   &code=80021        — code du territoire (obligatoire)
 */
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

// concordance-exempt: route sans appelant dans src (FunnelFraicheur recalcule côté client depuis territoires/synthese) ; à rouvrir si elle est rebranchée
export const GET = withSiteAccess(async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')?.toLowerCase() ?? 'com'
  const code = searchParams.get('code')

  if (!code) {
    return NextResponse.json({ error: 'Paramètre code requis' }, { status: 400 })
  }

  const config = await resolveTerritoireConfig(type)
  if (!config) {
    return NextResponse.json({ error: 'Type non supporté' }, { status: 400 })
  }

  try {
    const currentYear = new Date().getFullYear()
    // typeVal (PNR/RNN) passe TOUJOURS en paramètre positionnel — jamais interpolé
    const typeFilter = config.typeVal ? ` AND ${config.typeCol} = $2` : ''
    const yearParamIdx = config.typeVal ? 3 : 2
    const params = config.typeVal
      ? [code, config.typeVal, currentYear]
      : [code, currentYear]

    const result = await pool.query<{
      total_historique: number
      depuis_10_ans: number
      depuis_5_ans: number
      cette_annee: number
    }>(`
      SELECT
        -- [20-2] repli sous-espèce → espèce parente : cd_ref_sp (colonne VM)
        COUNT(DISTINCT cd_ref_sp)::int AS total_historique,
        COUNT(DISTINCT cd_ref_sp) FILTER (WHERE an_obs >= $${yearParamIdx} - 10)::int AS depuis_10_ans,
        COUNT(DISTINCT cd_ref_sp) FILTER (WHERE an_obs >= $${yearParamIdx} - 5)::int  AS depuis_5_ans,
        COUNT(DISTINCT cd_ref_sp) FILTER (WHERE an_obs >= $${yearParamIdx})::int      AS cette_annee
      FROM ${config.vm}
      WHERE ${config.codeCol} = $1${typeFilter}
    `, params)

    const row = result.rows[0] ?? {
      total_historique: 0,
      depuis_10_ans: 0,
      depuis_5_ans: 0,
      cette_annee: 0,
    }

    return NextResponse.json(row, { headers: CACHE_AGGREGATES })
  } catch (err) {
    // ⛔ **B11 — TRIAGE DE LA COUPURE AVANT LE 500.** Une panne d'infrastructure transitoire
    // (plus aucune connexion disponible, requête annulée, socket morte) sort en `503` NOMMÉ et
    // réessayable, jamais en « Erreur serveur » anonyme : « il était trop long » et « il n'y
    // avait plus de connexion » appellent des remèdes OPPOSÉS, et les confondre a déjà coûté
    // une story. ⛔ Tout le reste garde son `500`, à commencer par le `42P01` d'INV-005, dont
    // le repli gracieux ne doit JAMAIS être remplacé par une panne d'infrastructure.
    const coupure = reponseCoupure(err, { route: 'territoires/funnel', type, code })
    if (coupure) return coupure
    console.error('Erreur route funnel:', err)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
