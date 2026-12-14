// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — points d'occurrence d'un taxon supra (GeoJSON FeatureCollection),
 * agrégés sur toute sa descendance.
 *
 * Story 16-1 : impl initiale stateless.
 * Story 17-6 : paramétrage temporel — miroir de `/api/especes/[cd_ref]/points`.
 *   ?mois=, ?annee_min=, ?annee_max=, ?annees= via EXTRACT(YEAR/MONTH FROM s.date_min).
 *   Double jointure TaxRef, LIMIT 25001, truncated→no-store : inchangés.
 * Story `backlog-sensibilite-5a` : lit la couche de diffusion par l'accesseur, comme la route de
 *   l'espèce : seul le grain `precis` se dessine, le reste se compte (`meta.nb_non_ponctuelles`).
 *   Aucun consommateur dans l'interface (`maillesOnly`), mais atteignable par URL.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { CACHE_AGGREGATES_GEO, entetesSelonPreview } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { perimetreSupra } from '@/lib/taxonStatsQueries'
import { parseGeoFilterParams } from '@/lib/fiches/geoFilterParams'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { getPerimetreRegnes } from '@/lib/perimetreRegnes'
import { getPerimetrePrevisualise, requetePorteUnPreview } from '@/lib/adminConfigEffective'
import {
  interrogerCouche,
  sqlNonPonctuellesTaxon,
  sqlPointsTaxon,
  type ColonneRangSupra,
} from '@/lib/sensibilite/lectureObservations'
import { reponseCoucheIndisponible } from '@/lib/sensibilite/reponseCoucheIndisponible'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'fine' }

const MAX_POINTS = 25000

interface RouteContext {
  params: Promise<{ rang: string; cd_ref: string }>
}

interface PointRow {
  id_synthese: number
  lon: number
  lat: number
  an: number
  mois: number
}

function emptyFeatureCollection(enPreview: boolean) {
  return NextResponse.json(
    { type: 'FeatureCollection', features: [], meta: { truncated: false, returned: 0, limit: MAX_POINTS, nb_non_ponctuelles: 0 } },
    { headers: entetesSelonPreview(CACHE_AGGREGATES_GEO, enPreview) }
  )
}

// concordance-exempt: le seul chiffre servi, meta.nb_non_ponctuelles (story backlog-sensibilite-5a), n'est affiché nulle part et la route n'a aucun appelant dans l'interface (maillesOnly) ; la paire D1 prouve la règle sur la route de l'espèce, qui partage l'accesseur
export const GET = withSiteAccess(async function GET(request: Request, { params }: RouteContext) {
  // backlog-admin-04b : cette route lit le périmètre de règnes, prévisualisable ⇒ jamais de cache
  // partagé sous preview (`entetesSelonPreview`).
  const enPreview = await requetePorteUnPreview()
  const { rang, cd_ref } = await params
  if (!isTaxonRangSupra(rang)) {
    return NextResponse.json({ error: 'rang invalide' }, { status: 400 })
  }
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  const geoFilter = parseGeoFilterParams(new URL(request.url))

  try {
    // Story `backlog-sensibilite-5a` (B8) : `null` aussi pour un taxon sans observation diffusée,
    // la même réponse qu'un taxon inconnu.
    const lbNom = await getTaxonLbNom(rang, cdRef)
    if (lbNom === null) {
      return emptyFeatureCollection(enPreview)
    }
    const { whereCol, param } = perimetreSupra(rang, lbNom)

    // Périmètre taxonomique du tenant (story backlog-perimetre-regnes-admin) : un taxon
    // hors périmètre ne rend plus de points, même par URL directe. L'accesseur numérote lui-même
    // ses paramètres (filtres de temps variables, puis règnes).
    const perimetre = await getPerimetreRegnes(await getPerimetrePrevisualise())
    const lecture = {
      // `whereCol` vient de `RANG_COL` (constante serveur) ; l'accesseur la revérifie sur sa liste.
      predicat: { kind: 'supra', colonne: whereCol as ColonneRangSupra, valeur: param },
      filtresTemps: geoFilter,
      perimetre,
    } as const
    const points = sqlPointsTaxon({ ...lecture, limite: MAX_POINTS + 1 })
    const nonPonctuelles = sqlNonPonctuellesTaxon(lecture)
    // En séquence, pas en `Promise.all` : une connexion du pool (`POOL_MAX`) par requête de page.
    const result = await interrogerCouche(() => pool.query<PointRow>(points.sql, points.params))
    const compte = await interrogerCouche(() => pool.query<{ n: number }>(nonPonctuelles.sql, nonPonctuelles.params))

    const truncated = result.rows.length > MAX_POINTS
    const rows = truncated ? result.rows.slice(0, MAX_POINTS) : result.rows

    const features = rows.map((row) => ({
      type: 'Feature' as const,
      geometry: {
        type: 'Point' as const,
        coordinates: [row.lon, row.lat] as [number, number],
      },
      properties: {
        id: row.id_synthese,
        a: row.an,
        m: row.mois,
      },
    }))

    const cacheHeaders = truncated
      ? { 'Cache-Control': 'no-store' }
      : entetesSelonPreview(CACHE_AGGREGATES_GEO, enPreview)

    return NextResponse.json(
      {
        type: 'FeatureCollection',
        features,
        meta: { truncated, returned: rows.length, limit: MAX_POINTS, nb_non_ponctuelles: compte.rows[0]?.n ?? 0 },
      },
      { headers: cacheHeaders }
    )
  } catch (error) {
    // ⛔ AVANT le repli `PG_UNDEFINED` : une couche absente n'est pas une VM absente, elle ne rend
    // jamais une collection vide (B7).
    const indisponible = reponseCoucheIndisponible(error, 'taxons/points')
    if (indisponible) return indisponible
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) return emptyFeatureCollection(enPreview)
    console.error('Erreur API taxons/points:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
