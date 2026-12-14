// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
// B11 — triage des coupures d'infrastructure, extrait une fois pour les 17 routes du répertoire.
import { reponseCoupure } from '@/lib/reponseCoupure'
import pool from '@/lib/db'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import { resolveChoroplethFilter } from '@/lib/choroplethTaxo'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

export const GET = withSiteAccess(async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const type    = searchParams.get('type')?.toLowerCase() ?? 'com'

  const config = await resolveTerritoireConfig(type)
  if (!config) {
    return NextResponse.json({ error: 'Type non supporté' }, { status: 400 })
  }

  // ── Filtre 1-DIMENSION (story backlog-choropleth-a, AC5) ────────────────────
  // `?rang=<rang>&valeur=<v>` accepté EN PLUS (et non à la place — AC6) de l'ancien
  // quadruplet ; s'il est présent, il court-circuite le chemin cascade. `rang` est
  // validé par whitelist (`resolveChoroplethFilter`) : rang inconnu OU valeur espèce
  // non entière ⇒ 400, jamais une interpolation SQL. La COLONNE résolue est une
  // constante serveur whitelistée (interpolable) ; la VALEUR reste positionnelle.
  const rangParam = searchParams.get('rang')
  const use1D = rangParam !== null && rangParam !== ''

  // `?? null` (au lieu de `|| null`) pour préserver le littéral '0' au cas où un nom
  // taxonomique futur l'utiliserait — défense en profondeur.
  const group2   = use1D ? null : (searchParams.get('group2')  ?? null)
  const ordre    = group2  ? (searchParams.get('ordre')   ?? null) : null
  const famille  = ordre   ? (searchParams.get('famille') ?? null) : null
  // `?cd_ref=` (vide) traité comme absent ; `?cd_ref=abc` → 400 explicite ;
  // sinon Number.isFinite filtre NaN/Infinity (sans guard, pg lève 500 cacheable).
  const cdRefRaw = famille ? searchParams.get('cd_ref') : null
  const cdRefStr = cdRefRaw === '' ? null : cdRefRaw
  const cdRefParsed = cdRefStr !== null ? parseInt(cdRefStr, 10) : null
  if (cdRefStr !== null && !Number.isFinite(cdRefParsed)) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }
  const cdRef = cdRefParsed

  // Résolution 1D en amont du try : un rang hors whitelist doit répondre 400 sans query.
  const resolved1D = use1D ? resolveChoroplethFilter(rangParam, searchParams.get('valeur') ?? '') : null
  if (use1D && !resolved1D) {
    return NextResponse.json({ error: 'rang inconnu ou valeur invalide' }, { status: 400 })
  }

  try {
    // config.vm / config.codeCol / config.typeCol sont des identifiants statiques (whitelist serveur)
    // config.typeVal est une valeur et passe en $1 si présent
    let whereClause: string
    let params: (string | number | null)[]

    if (resolved1D) {
      // Filtre 1D — deux branches (D6) portées par `resolveChoroplethFilter` : espèce =
      // colonne `cd_ref_sp` + entier ; supra/groupe = colonne dénormalisée + texte.
      // `resolved1D.col` est whitelisté (interpolable) ; `resolved1D.value` positionnel.
      if (config.typeVal) {
        whereClause = `WHERE ${config.typeCol} = $1 AND ${resolved1D.col} = $2`
        params = [config.typeVal, resolved1D.value]
      } else {
        whereClause = `WHERE ${resolved1D.col} = $1`
        params = [resolved1D.value]
      }
    } else if (config.typeVal) {
      // VM partagée avec discriminant (ex: PNR/RNN → observatoire_protection)
      whereClause = `
        WHERE ${config.typeCol} = $1
          AND ($2::text IS NULL OR group2_inpn = $2)
          AND ($3::text IS NULL OR ordre       = $3)
          AND ($4::text IS NULL OR famille     = $4)
          AND ($5::int  IS NULL OR cd_ref      = $5)`
      params = [config.typeVal, group2, ordre, famille, cdRef]
    } else {
      whereClause = `
        WHERE ($1::text IS NULL OR group2_inpn = $1)
          AND ($2::text IS NULL OR ordre       = $2)
          AND ($3::text IS NULL OR famille     = $3)
          AND ($4::int  IS NULL OR cd_ref      = $4)`
      params = [group2, ordre, famille, cdRef]
    }

    const { rows } = await pool.query<{ code: string; nb_obs: number; nb_esp: number }>(`
      SELECT
        ${config.codeCol}             AS code,
        SUM(nb_obs)::int              AS nb_obs,
        -- [20-2] repli sous-espèce → espèce parente : cd_ref_sp (colonne VM)
        COUNT(DISTINCT cd_ref_sp)::int AS nb_esp
      FROM ${config.vm}
      ${whereClause}
      GROUP BY ${config.codeCol}
    `, params)

    return NextResponse.json(rows, { headers: CACHE_AGGREGATES })
  } catch (error) {
    // ⛔ **B11 — TRIAGE DE LA COUPURE AVANT LE 500.** Une panne d'infrastructure transitoire
    // (plus aucune connexion disponible, requête annulée, socket morte) sort en `503` NOMMÉ et
    // réessayable, jamais en « Erreur serveur » anonyme : « il était trop long » et « il n'y
    // avait plus de connexion » appellent des remèdes OPPOSÉS, et les confondre a déjà coûté
    // une story. ⛔ Tout le reste garde son `500`, à commencer par le `42P01` d'INV-005, dont
    // le repli gracieux ne doit JAMAIS être remplacé par une panne d'infrastructure.
    const coupure = reponseCoupure(error, { route: 'territoires/choropleth', type })
    if (coupure) return coupure
    console.error('Erreur API territoires/choropleth:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
