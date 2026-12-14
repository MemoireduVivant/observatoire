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

// Retourne les valeurs distinctes pour un niveau taxonomique donné, scopé au type de territoire
// (la cascade opère sur la VM du territoire actif — sinon l'utilisateur sur znieff/ens peut
// sélectionner une famille issue des communes mais absente du VM cible → choroplèthe vide silencieux).
//
// ?type=com|znieff|ens|pnr|rnn|epci|mailles  (défaut com)
// ?level=group2                              → group2_inpn distincts
// ?level=ordre&group2=X                      → ordres distincts pour le groupe X
// ?level=famille&ordre=Y                     → familles distinctes pour l'ordre Y
// ?level=espece&famille=Z                    → cd_ref + nom_valide pour la famille Z
export const GET = withSiteAccess(async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const type    = searchParams.get('type')?.toLowerCase() ?? 'com'
  const level   = searchParams.get('level') ?? 'group2'
  const group2  = searchParams.get('group2')  ?? null
  const ordre   = searchParams.get('ordre')   ?? null
  const famille = searchParams.get('famille') ?? null

  const config = await resolveTerritoireConfig(type)
  if (!config) {
    return NextResponse.json({ error: 'Type non supporté' }, { status: 400 })
  }

  // VM partagée (ex. PNR/RNN → observatoire_protection) : ajoute le discriminant.
  const typeFilter = config.typeVal
    ? { sql: `${config.typeCol} = $TYPE_PARAM AND `, value: config.typeVal as string }
    : { sql: '', value: null as string | null }

  try {
    if (level === 'group2') {
      const params: string[] = typeFilter.value !== null ? [typeFilter.value] : []
      const sql = `
        SELECT DISTINCT group2_inpn AS value
        FROM ${config.vm}
        WHERE ${typeFilter.sql.replace('$TYPE_PARAM', '$1')}group2_inpn IS NOT NULL AND group2_inpn <> ''
        ORDER BY group2_inpn
      `
      const { rows } = await pool.query<{ value: string }>(sql, params)
      return NextResponse.json(rows.map(r => r.value), { headers: CACHE_AGGREGATES })
    }

    if (level === 'ordre' && group2) {
      const baseParams = typeFilter.value !== null ? [typeFilter.value] : []
      const params = [...baseParams, group2]
      const idx = baseParams.length + 1
      const sql = `
        SELECT DISTINCT ordre AS value
        FROM ${config.vm}
        WHERE ${typeFilter.sql.replace('$TYPE_PARAM', '$1')}group2_inpn = $${idx}
          AND ordre IS NOT NULL AND ordre <> ''
        ORDER BY ordre
      `
      const { rows } = await pool.query<{ value: string }>(sql, params)
      return NextResponse.json(rows.map(r => r.value), { headers: CACHE_AGGREGATES })
    }

    if (level === 'famille' && ordre) {
      const baseParams = typeFilter.value !== null ? [typeFilter.value] : []
      const params = [...baseParams, group2, ordre]
      const g2Idx = baseParams.length + 1
      const ordreIdx = baseParams.length + 2
      const sql = `
        SELECT DISTINCT famille AS value
        FROM ${config.vm}
        WHERE ${typeFilter.sql.replace('$TYPE_PARAM', '$1')}($${g2Idx}::text IS NULL OR group2_inpn = $${g2Idx})
          AND ordre = $${ordreIdx}
          AND famille IS NOT NULL AND famille <> ''
        ORDER BY famille
      `
      const { rows } = await pool.query<{ value: string }>(sql, params)
      return NextResponse.json(rows.map(r => r.value), { headers: CACHE_AGGREGATES })
    }

    if (level === 'espece' && famille) {
      const baseParams = typeFilter.value !== null ? [typeFilter.value] : []
      const params = [...baseParams, group2, ordre, famille]
      const g2Idx = baseParams.length + 1
      const ordreIdx = baseParams.length + 2
      const familleIdx = baseParams.length + 3
      const sql = `
        SELECT cd_ref, MAX(nom_valide) AS nom_valide
        FROM ${config.vm}
        WHERE ${typeFilter.sql.replace('$TYPE_PARAM', '$1')}($${g2Idx}::text IS NULL OR group2_inpn = $${g2Idx})
          AND ($${ordreIdx}::text IS NULL OR ordre = $${ordreIdx})
          AND famille = $${familleIdx}
          AND cd_ref IS NOT NULL
        GROUP BY cd_ref
        ORDER BY MAX(nom_valide)
      `
      const { rows } = await pool.query<{ cd_ref: number; nom_valide: string }>(sql, params)
      return NextResponse.json(rows, { headers: CACHE_AGGREGATES })
    }

    return NextResponse.json([], { headers: CACHE_AGGREGATES })
  } catch (error) {
    // ⛔ **B11 — TRIAGE DE LA COUPURE AVANT LE 500.** Une panne d'infrastructure transitoire
    // (plus aucune connexion disponible, requête annulée, socket morte) sort en `503` NOMMÉ et
    // réessayable, jamais en « Erreur serveur » anonyme : « il était trop long » et « il n'y
    // avait plus de connexion » appellent des remèdes OPPOSÉS, et les confondre a déjà coûté
    // une story. ⛔ Tout le reste garde son `500`, à commencer par le `42P01` d'INV-005, dont
    // le repli gracieux ne doit JAMAIS être remplacé par une panne d'infrastructure.
    const coupure = reponseCoupure(error, { route: 'territoires/taxo-groups', type })
    if (coupure) return coupure
    console.error('Erreur API territoires/taxo-groups:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
