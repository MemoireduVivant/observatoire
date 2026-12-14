// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
// B11 — triage des coupures d'infrastructure, extrait une fois pour les 17 routes du répertoire.
import { reponseCoupure } from '@/lib/reponseCoupure'
import pool from '@/lib/db'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { CACHE_GEOMETRIES } from '@/lib/cacheHeaders'
import { diffusion } from '@/lib/dbSchema'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

/**
 * Les géométries d'une zone, en 2154 : `ref_geo` pour un type historique, le zonage publié pour un
 * générique (story `backlog-contours-4`, D4-11 ; mêmes branches que `geom_simplified`). `$1` le code
 * du type (code source pour un générique), `$2` le code de la zone.
 */
function sqlGeometriesZone(generique: boolean): string {
  return generique
    ? `SELECT zz.geom FROM ${diffusion('zonage_zone')} zz WHERE zz.code_source = $1 AND zz.code = $2`
    : `SELECT a.geom
      FROM ref_geo.l_areas a
      JOIN ref_geo.bib_areas_types bat ON a.id_type = bat.id_type AND bat.type_code = $1
      WHERE a.area_code = $2`
}

/**
 * La boîte de la zone en 4326 et un point intérieur (`ST_PointOnSurface`, calculé en 2154 puis
 * transformé) : la carte d'accueil en tuiles y zoome et y pose son marqueur (D4-10, D4-11). Le
 * point reste dans la zone, même concave, ce que la moyenne des sommets ne garantissait pas.
 */
function sqlBboxZone(generique: boolean): string {
  return `SELECT
        ST_XMin(b.e) AS minlng,
        ST_YMin(b.e) AS minlat,
        ST_XMax(b.e) AS maxlng,
        ST_YMax(b.e) AS maxlat,
        ST_X(b.p) AS px,
        ST_Y(b.p) AS py
      FROM (
        SELECT ST_Extent(ST_Transform(g.geom, 4326)) AS e,
               ST_Transform(ST_PointOnSurface(ST_Union(g.geom)), 4326) AS p
          FROM (${sqlGeometriesZone(generique)}) g
      ) b`
}

export const GET = withSiteAccess(async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')?.toLowerCase() ?? 'com'
  const code = searchParams.get('code')

  if (!code) {
    return NextResponse.json({ error: 'Paramètre code manquant' }, { status: 400 })
  }

  const config = await resolveTerritoireConfig(type)
  if (!config) {
    return NextResponse.json({ error: `Type de territoire inconnu : ${type}` }, { status: 400 })
  }

  try {
    const result = await pool.query<{
      minlng: number
      minlat: number
      maxlng: number
      maxlat: number
      px?: number | null
      py?: number | null
    }>(sqlBboxZone(Boolean(config.generique)), [config.areaTypeCode, code])

    const row = result.rows[0]
    if (!row || row.minlng == null) {
      return NextResponse.json({ error: 'Territoire introuvable' }, { status: 404 })
    }

    return NextResponse.json({
      minLng: row.minlng,
      minLat: row.minlat,
      maxLng: row.maxlng,
      maxLat: row.maxlat,
      // D4-11 : ajouté, jamais exigé ; un point illisible n'est pas servi plutôt que servi faux.
      ...(row.px != null && row.py != null ? { point: [Number(row.px), Number(row.py)] } : {}),
    }, { headers: CACHE_GEOMETRIES })
  } catch (error) {
    // ⛔ **B11 — TRIAGE DE LA COUPURE AVANT LE 500.** Une panne d'infrastructure transitoire
    // (plus aucune connexion disponible, requête annulée, socket morte) sort en `503` NOMMÉ et
    // réessayable, jamais en « Erreur serveur » anonyme : « il était trop long » et « il n'y
    // avait plus de connexion » appellent des remèdes OPPOSÉS, et les confondre a déjà coûté
    // une story. ⛔ Tout le reste garde son `500`, à commencer par le `42P01` d'INV-005, dont
    // le repli gracieux ne doit JAMAIS être remplacé par une panne d'infrastructure.
    const coupure = reponseCoupure(error, { route: 'territoires/bbox', type, code })
    if (coupure) return coupure
    console.error('Erreur API territoires/bbox:', error)
    return NextResponse.json({ error: 'Erreur serveur lors du calcul de la bbox' }, { status: 500 })
  }
}, ACCES)
