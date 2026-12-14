// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
// B11 : triage des coupures d'infrastructure, comme les autres routes du répertoire.
import { reponseCoupure } from '@/lib/reponseCoupure'
import pool from '@/lib/db'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { filtreAccueilDeRequete, sqlFiltreEmprise, sqlFiltreEmpriseAvecVides } from '@/lib/seuilEmprise'
import { zonesVidesDeRequete } from '@/lib/zonesAfficheesServeur'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { CACHE_TUILES, entetesSelonPreview } from '@/lib/cacheHeaders'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'
import {
  TYPE_MVT,
  estRelationAbsente,
  reponseContoursAbsents,
  reponseCorps,
  sqlTuileContours,
  validerTuile,
  versionDeRequete,
  viderCacheVersionTuiles,
} from '@/lib/tuilesContours'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée : verdict AVANT le handler, granularité déclarée pour la
// couche de diffusion (D13). Des contours de zones, la seule route qui en sert depuis le retrait des
// routes GeoJSON (story `backlog-contours-7-retrait`).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

/**
 * Une tuile MVT des contours d'un type (story `backlog-contours-3-route-tuiles`) : couche `zones`,
 * géométrie et identifiant entier `id_tuile` seuls, lus au palier `z` de `contours_paliers`. Les
 * filtres sont ceux qu'appliquaient les routes GeoJSON retirées (présence, emprise de l'accueil, zones vides) ; la
 * table des zones (`/api/territoires/tuiles/table/`) traduit l'identifiant en code et en nom.
 */
export const GET = withSiteAccess(async function GET(
  request: Request,
  { params }: { params: Promise<{ z: string; x: string; y: string }> },
) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')?.toLowerCase() ?? 'com'

  // D3-8 : z, x, y validés avant toute requête, jamais interpolés.
  const p = await params
  const tuile = validerTuile(p.z, p.x, p.y)
  if (!tuile) return NextResponse.json({ error: 'Tuile invalide' }, { status: 400 })

  const config = await resolveTerritoireConfig(type)
  if (!config) return NextResponse.json({ error: 'Type de territoire inconnu' }, { status: 400 })

  try {
    // D3-5, D3-6 : la version relue ; `v` absent ou périmé, l'état courant hors du cache partagé.
    const version = await versionDeRequete(searchParams.get('v'))
    if (version.courante === null) return reponseContoursAbsents()

    // D3-4 : les filtres de l'accueil, les helpers partagés avec la liste, dans le même ordre.
    const { filtre, horsCachePartage } = await filtreAccueilDeRequete(searchParams)
    const vides = await zonesVidesDeRequete(searchParams, type, filtre)
    const filtreZone = filtre
      ? vides.actif
        ? (colonne: string, n: number, observee?: string) => sqlFiltreEmpriseAvecVides(filtre, colonne, n, type, config.areaTypeCode, observee)
        : (colonne: string, n: number) => sqlFiltreEmprise(filtre, colonne, n, type, config.areaTypeCode)
      : undefined
    const entetes = entetesSelonPreview(
      CACHE_TUILES,
      version.horsCachePartage || horsCachePartage || vides.horsCachePartage || (await requetePorteUnPreview()),
    )

    const { sql, params: valeurs } = sqlTuileContours(config, tuile, { vides: vides.actif, filtreZone })
    const brute = (await pool.query<{ tuile: Buffer | null }>(sql, valeurs)).rows[0]?.tuile ?? null

    // `ST_AsMVT` sur zéro ligne : `NULL` ou un bytea vide. Une tuile sans feature, corps vide.
    if (!brute || brute.length === 0) {
      return new Response(null, { status: 200, headers: { ...entetes, 'Content-Type': TYPE_MVT, Vary: 'Accept-Encoding' } })
    }
    // En clair : la compression est celle du proxy, jamais de la route (incident du 2026-11-26).
    return reponseCorps(brute, entetes, TYPE_MVT)
  } catch (error) {
    // D3-7 : VM disparue depuis la lecture de la version (script rejoué à l'instant), ou d'avant
    // `id_tuile` : le 404 nommé, jamais un 500 ni un 503. La version mémoïsée est oubliée.
    if (estRelationAbsente(error)) {
      viderCacheVersionTuiles()
      return reponseContoursAbsents()
    }
    // ⛔ B11 : une coupure d'infrastructure sort en `503` nommé et réessayable, jamais en 500 anonyme.
    const coupure = reponseCoupure(error, { route: 'territoires/tuiles', type })
    if (coupure) return coupure
    console.error('Erreur API territoires/tuiles:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
