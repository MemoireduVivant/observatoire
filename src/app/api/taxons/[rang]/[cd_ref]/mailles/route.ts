// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — densité de présence d'un taxon supra par maille 10×10 km (GeoJSON),
 * agrégée sur toute sa descendance.
 *
 * Story 9-4 : impl initiale stateless.
 * Story 17-6 : paramétrage temporel — miroir de `/api/especes/[cd_ref]/mailles`.
 *   ?mois=, ?annee_min=, ?annee_max=, ?annees= (AC-CARTE.3/9/11).
 *   ETag dérivé périmètre + filtres + agrégats data (varie au REFRESH VM) +
 *   `If-None-Match`→304. Réponse via `CACHE_AGGREGATES_GEO` (netlify-vary filtres).
 *   Fallback multi-tenant inchangé.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm, USE_GEOM_SIMPLIFIED } from '@/lib/dbSchema'
import { CACHE_AGGREGATES_GEO, buildAggregateETag, entetesSelonPreview } from '@/lib/cacheHeaders'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { parseCdRef } from '@/lib/validateCdRef'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { perimetreSupra, buildTaxonMaillesSql, toNumber } from '@/lib/taxonStatsQueries'
import { parseGeoFilterParams } from '@/lib/fiches/geoFilterParams'
import { lireCdRefsParam } from '@/lib/cdRefsParam'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ rang: string; cd_ref: string }>
}

interface MailleRow {
  code_zone: string
  nb_obs: string | number
  an_min: number | null
  an_max: number | null
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon | object | null
}


function emptyFeatureCollection(enPreview: boolean) {
  return NextResponse.json(
    { type: 'FeatureCollection', features: [] },
    { headers: entetesSelonPreview(CACHE_AGGREGATES_GEO, enPreview) }
  )
}

export const GET = withSiteAccess(async function GET(request: Request, { params }: RouteContext) {
  // backlog-admin-04b : cette route lit le périmètre de règnes, prévisualisable ⇒ jamais de cache
  // partagé sous preview (`entetesSelonPreview`), et le 304 y est neutralisé.
  const enPreview = await requetePorteUnPreview()
  const { rang, cd_ref } = await params
  if (!isTaxonRangSupra(rang)) {
    return NextResponse.json({ error: 'rang invalide' }, { status: 400 })
  }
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

  const url = new URL(request.url)
  const geoFilter = parseGeoFilterParams(url)
  // Story 18-37 — parse ?cd_refs= (CSV d'entiers positifs, longueur bornée, invalides ignorés).
  // ⚠️ Le parseur vit désormais dans `@/lib/cdRefsParam`, PARTAGÉ avec la carte du territoire
  // (B12b) : il portait le même contrat à deux endroits dès que le second monde en a eu besoin,
  // et la distinction absent/vide ci-dessous est précisément ce qui diverge en silence.
  // Param ABSENT ⇒ `undefined` ⇒ SQL byte-identique 17-6 (carte pleine). Param PRÉSENT (même vide,
  // ex. set filtré client `[]`) ⇒ `number[]` ⇒ clause `ANY()` appliquée, `[]` donnant une carte
  // vide honnête (§63 / AC1) — jamais un repli silencieux vers la carte pleine.
  const cdRefs = lireCdRefsParam(url.searchParams)

  const maillesVm = vm('observatoire_mailles')
  const geomVm = vm('geom_simplified')

  try {
    const lbNom = await getTaxonLbNom(rang, cdRef)
    if (lbNom === null) {
      return emptyFeatureCollection(enPreview)
    }
    const { whereCol, param } = perimetreSupra(rang, lbNom)

    const { sql, extraParams } = buildTaxonMaillesSql(maillesVm, geomVm, whereCol, geoFilter, cdRefs)
    const result = await pool.query<MailleRow>(sql, [param, ...extraParams])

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

    // ETag dérivé du périmètre (rang + lbNom) + filtres + cd_refs + agrégats data → varie au REFRESH VM.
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
      whereCol, param,
      geoFilter.mois.join(','),
      geoFilter.anneeMin, geoFilter.anneeMax,
      geoFilter.annees.join(','),
      cdRefs !== undefined ? cdRefs.join(',') : '',
      features.length, totalNbObs,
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
      return emptyFeatureCollection(enPreview)
    }
    console.error('Erreur API taxons/mailles:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
