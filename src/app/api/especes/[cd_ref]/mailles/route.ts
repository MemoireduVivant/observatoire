// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — densité de présence d'une espèce par maille 10×10 km (GeoJSON).
 *
 * Story 8-7 : impl initiale stateless.
 * Story 17-6 : paramétrage temporel — ?mois=, ?annee_min=, ?annee_max=, ?annees=
 *   (AC-CARTE.3/9/11). Filtre absent/vide → SQL identique à 8-7 (AC-CARTE.10).
 *   ETag (`buildAggregateETag`) **dérivé du périmètre + filtres + agrégats data**
 *   (nb features + total nb_obs) → varie au REFRESH VM (sinon un 304 servirait une
 *   choroplèthe périmée). `If-None-Match`→304. Réponse cachée via `CACHE_AGGREGATES_GEO`
 *   (netlify-vary inclut les params filtre — sans quoi le CDN collapse les filtres).
 *   Fallback 42P01 / 501 : inchangés.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm, USE_GEOM_SIMPLIFIED } from '@/lib/dbSchema'
import { CACHE_AGGREGATES_GEO, buildAggregateETag, entetesSelonPreview } from '@/lib/cacheHeaders'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { parseCdRef } from '@/lib/validateCdRef'
import { buildTaxonMaillesSql, toNumber } from '@/lib/taxonStatsQueries'
import { parseGeoFilterParams } from '@/lib/fiches/geoFilterParams'
import { resolveGroupeEspece, parametrePerimetre } from '@/lib/fiches/groupeEspece'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ cd_ref: string }>
}

interface MailleRow {
  code_zone: string
  nb_obs: string | number
  an_min: number | null
  an_max: number | null
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon | object | null
}


export const GET = withSiteAccess(async function GET(request: Request, { params }: RouteContext) {
  // backlog-admin-04b : cette route lit le périmètre de règnes, prévisualisable ⇒ jamais de cache
  // partagé sous preview (`entetesSelonPreview`), et le 304 y est neutralisé.
  const enPreview = await requetePorteUnPreview()
  const { cd_ref } = await params
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  if (!USE_GEOM_SIMPLIFIED) {
    return NextResponse.json(
      { error: 'Carte mailles indisponible (USE_GEOM_SIMPLIFIED=false)' },
      { status: 501 }
    )
  }

  const geoFilter = parseGeoFilterParams(new URL(request.url))

  const maillesVm = vm('observatoire_mailles')
  const geomVm = vm('geom_simplified')

  try {
    // Story `backlog-fiche-espece-perimetre-sous-especes` (D3), `sse=1` : carte du GROUPE (espèce +
    // sous-espèces), résolu serveur. Groupe de taille 1 ⇒ SQL et paramètres inchangés.
    const groupe = await resolveGroupeEspece(cdRef, geoFilter.sousEspeces)
    const { param: p1, enGroupe } = parametrePerimetre(groupe)
    const { sql, extraParams } = buildTaxonMaillesSql(maillesVm, geomVm, 'cd_ref', geoFilter, undefined, enGroupe)
    const result = await pool.query<MailleRow>(sql, [p1, ...extraParams])

    const features = result.rows
      .filter((row) => row.geometry !== null)
      .map((row) => ({
        type: 'Feature' as const,
        geometry: row.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon,
        properties: {
          code: row.code_zone,
          nb_obs: toNumber(row.nb_obs),
          // B10/AC16 — période couverte. Agrégée dans le MÊME `GROUP BY` que `nb_obs`
          // (aucune requête de plus, aucun coût par clic ⇒ la clause de repli de l'AC
          // n'a pas à jouer). `null` quand la maille n'a aucune année renseignée : le
          // panneau se tait alors, il n'invente pas de période.
          an_min: row.an_min,
          an_max: row.an_max,
        },
      }))

    // ETag dérivé du périmètre + filtres + agrégats data → varie au REFRESH VM.
    const totalNbObs = features.reduce((s, f) => s + f.properties.nb_obs, 0)
    // ⚠️ Sentinelle de FORME du payload (`shape:`), patron de `taxons/[rang]/[cd_ref]/stats` —
    // l'ETag ne dépend que du périmètre, des filtres et des agrégats, PAS des clés sérialisées.
    // Sans ce jeton, l'ajout d'`an_min`/`an_max` (B10/AC16) ne faisait varier AUCUNE des parts
    // hachées : un client — ou une entrée CDN — détenant le corps d'avant B10 revalidait, recevait
    // un 304, et reservait indéfiniment un payload SANS période. Le panneau au clic se taisait
    // alors pour toujours, sans erreur ni trace, tant qu'un REFRESH VM ne déplaçait ni le nombre
    // de mailles ni `SUM(nb_obs)`. ⛔ Bumper à chaque évolution de la forme des `properties`.
    const etag = buildAggregateETag([
      'shape:code+nb_obs+an_min+an_max',
      'cd_ref', cdRef,
      geoFilter.mois.join(','),
      geoFilter.anneeMin, geoFilter.anneeMax,
      geoFilter.annees.join(','),
      features.length, totalNbObs,
      // AC19 : deux périmètres, deux ETag ; jeton posé seulement en groupe (l'espèce seule ne bouge pas).
      ...(enGroupe ? [`groupe:${groupe.join(',')}`] : []),
    ])
    if (!enPreview && request.headers.get('if-none-match') === etag) {
      return new Response(null, { status: 304, headers: { ...CACHE_AGGREGATES_GEO, ETag: etag } })
    }

    return NextResponse.json(
      { type: 'FeatureCollection', features },
      { headers: entetesSelonPreview({ ...CACHE_AGGREGATES_GEO, ETag: etag }, enPreview) }
    )
  } catch (error) {
    // Multi-tenant gracieux : VM mailles ou geom_simplified absente → 200 features=[].
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) {
      return NextResponse.json(
        { type: 'FeatureCollection', features: [] },
        { headers: entetesSelonPreview(CACHE_AGGREGATES_GEO, enPreview) }
      )
    }
    console.error('Erreur API especes/mailles:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
