// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — points d'occurrence d'une espèce (GeoJSON FeatureCollection).
 *
 * Story 8-7 : impl initiale stateless.
 * Story 17-6 : paramétrage temporel — ?mois=, ?annee_min=, ?annee_max=, ?annees=
 *   via EXTRACT(YEAR/MONTH FROM date_min) (AC-CARTE.3/8/11).
 *   Un filtre actif réduit le volume → troncature plus rare, jamais plus fréquente.
 *   Double jointure TaxRef, sentinelle LIMIT 25001 + truncated→no-store : inchangés.
 * Story `backlog-sensibilite-5a` : lit la couche de diffusion par l'accesseur
 *   (`lectureObservations.ts`), plus la source. Seul le grain `precis` se dessine ; le reste de
 *   ce qui est diffusé, aux mêmes filtres, se compte dans `meta.nb_non_ponctuelles`. Couche
 *   absente : 503 nommé, jamais de repli vers la source.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { CACHE_AGGREGATES_GEO, entetesSelonPreview } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { parseGeoFilterParams } from '@/lib/fiches/geoFilterParams'
import { resolveGroupeEspece } from '@/lib/fiches/groupeEspece'
import { getPerimetreRegnes } from '@/lib/perimetreRegnes'
import { getPerimetrePrevisualise, requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { interrogerCouche, sqlNonPonctuellesTaxon, sqlPointsTaxon } from '@/lib/sensibilite/lectureObservations'
import { reponseCoucheIndisponible } from '@/lib/sensibilite/reponseCoucheIndisponible'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'fine' }

const MAX_POINTS = 25000

interface RouteContext {
  params: Promise<{ cd_ref: string }>
}

interface PointRow {
  id_synthese: number
  lon: number
  lat: number
  an: number
  mois: number
  /** `date_min` au jour, formatée en SQL (`YYYY-MM-DD`) — cf. `d` ci-dessous. */
  jour: string
}

export const GET = withSiteAccess(async function GET(request: Request, { params }: RouteContext) {
  // backlog-admin-04b : cette route lit le périmètre de règnes, prévisualisable ⇒ jamais de cache
  // partagé sous preview (`entetesSelonPreview`).
  const enPreview = await requetePorteUnPreview()
  const { cd_ref } = await params
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  const geoFilter = parseGeoFilterParams(new URL(request.url))

  try {
    // Story `backlog-fiche-espece-perimetre-sous-especes` (D3), `sse=1` : points du GROUPE (espèce +
    // sous-espèces), résolu serveur, périmètre de règnes appliqué par la même clause. Groupe de
    // taille 1 ⇒ `tref.cd_ref = $1`.
    const groupe = await resolveGroupeEspece(cdRef, geoFilter.sousEspeces)
    // Périmètre taxonomique du tenant (story backlog-perimetre-regnes-admin) : une espèce
    // hors périmètre ne rend plus de points, même si son URL est connue. L'accesseur numérote
    // lui-même ses paramètres (filtres de temps variables, puis règnes).
    const perimetre = await getPerimetreRegnes(await getPerimetrePrevisualise())
    const lecture = { predicat: { kind: 'espece', groupe }, filtresTemps: geoFilter, perimetre } as const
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
        // Story backlog-popup-points-obs-cachees (AC-3 / D5) — SEUL champ ajouté.
        // ⛔ Pas de `n` (COUNT OVER), pas de `total`, pas d'agrégation par coordonnée : le
        //    panneau compte lui-même les features rendues, et sur cette surface troncature et
        //    vue points ne coexistent jamais (D1).
        // La clé est COURTE par nécessité : la route sert TOUS les points d'un coup (plafond
        // 25 000), donc chaque octet de nom de clé est payé 25 000 fois — `date_min` coûterait
        // 175 Ko de noms répétés pour zéro information. Convention `a`/`m` déjà en place.
        // Formatée en SQL (`TO_CHAR`) et non côté JS : `date_min` remonte en objet `Date` via
        // `pg`, dont la sérialisation JSON est UTC — un décalage de fuseau ferait afficher la
        // veille pour toute observation saisie en soirée.
        d: row.jour,
      },
    }))

    const cacheHeaders = truncated
      ? { 'Cache-Control': 'no-store' }
      : entetesSelonPreview(CACHE_AGGREGATES_GEO, enPreview)

    return NextResponse.json(
      {
        type: 'FeatureCollection',
        features,
        // Story `backlog-sensibilite-5a` (D-R15) : les observations diffusées non dessinées.
        // Le libellé visible appartient à `backlog-sensibilite-7`.
        meta: { truncated, returned: rows.length, limit: MAX_POINTS, nb_non_ponctuelles: compte.rows[0]?.n ?? 0 },
      },
      { headers: cacheHeaders }
    )
  } catch (error) {
    const indisponible = reponseCoucheIndisponible(error, 'especes/points')
    if (indisponible) return indisponible
    console.error('Erreur API especes/points:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
