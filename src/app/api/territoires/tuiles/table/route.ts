// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
// B11 : triage des coupures d'infrastructure, comme les autres routes du répertoire.
import { reponseCoupure } from '@/lib/reponseCoupure'
import pool from '@/lib/db'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { CACHE_TABLE_CONTOURS, entetesSelonPreview } from '@/lib/cacheHeaders'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'
import { lireHomonymes, libelleDepuisHomonymes } from '@/lib/libelleZoneServeur'
import {
  empriseDeLigne,
  estRelationAbsente,
  reponseContoursAbsents,
  reponseCorps,
  sqlTableContours,
  versionDeRequete,
  viderCacheVersionTuiles,
  type LigneTableContours,
  type TableContours,
} from '@/lib/tuilesContours'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée : verdict AVANT le handler, granularité déclarée pour la
// couche de diffusion (D13). Les codes et noms des zones.
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

/**
 * La table des zones des tuiles d'un type (story `backlog-contours-3-route-tuiles`, D3-3) : pour
 * chaque zone de `contours_paliers`, son identifiant de tuile, son code, son nom désambiguïsé et
 * `sans_obs`, plus les paliers de la VM (`minzoom`, `maxzoom` de la source). Le client la charge
 * avant la première tuile : il pose tous les états d'un coup (spike `backlog-contours-2`, Q5).
 * Non filtrée par l'emprise ni par `zones_affichees` : c'est un dictionnaire.
 *
 * `?code=` (story `backlog-contours-5-autres-surfaces`, D5-2) : la même réponse réduite à cette zone,
 * zéro ou une entrée, pour la page territoire et l'image d'export, qui n'ont besoin que de son
 * identifiant et des paliers. Un code que la VM ne porte pas : `zones: []`, jamais le 404 du type.
 */
export const GET = withSiteAccess(async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')?.toLowerCase() ?? 'com'
  const code = searchParams.get('code')
  if (code === '') return NextResponse.json({ error: 'Paramètre code vide' }, { status: 400 })

  const config = await resolveTerritoireConfig(type)
  if (!config) return NextResponse.json({ error: 'Type de territoire inconnu' }, { status: 400 })

  try {
    // D3-5, D3-6 : la version relue ; `v` absent ou périmé, l'état courant hors du cache partagé.
    const version = await versionDeRequete(searchParams.get('v'))
    if (version.courante === null) return reponseContoursAbsents()
    const entetes = entetesSelonPreview(CACHE_TABLE_CONTOURS, version.horsCachePartage || (await requetePorteUnPreview()))

    const { sql, params } = sqlTableContours(config, code ?? undefined)
    // Le nom, désambiguïsé comme celui de la liste (story
    // `backlog-communes-homonymes-departement`) : c'est lui que la carte écrit au clic. Deux lectures : le pool en tient cinq.
    const [result, homonymes] = await Promise.all([
      pool.query<LigneTableContours>(sql, params),
      lireHomonymes(config.areaTypeCode, code === null ? undefined : [code]),
    ])
    // D3-7 : un type connu que la VM ne sert pas. Sous `?code=`, les bornes mènent la jointure : une
    // ligne existe dès que le type est servi, sans identifiant si le code n'y est pas (D5-2).
    if (result.rows.length === 0) return reponseContoursAbsents()

    const premiere = result.rows[0]
    const table: TableContours = {
      v: version.courante,
      type,
      paliers: { min: Number(premiere.palier_min), max: Number(premiere.palier_max) },
      // Sous `?code=`, l'emprise du type n'est pas calculée : omise, jamais un `null` qui dirait
      // « aucune zone observée » (D5-2, mesures de la story).
      ...(code === null ? { emprise: empriseDeLigne(premiere) } : {}),
      zones: result.rows.filter((row) => row.id !== null).map((row) => {
        const nom = libelleDepuisHomonymes({ code: row.code, nom: row.nom }, homonymes)
        return row.sans_obs ? { id: Number(row.id), code: row.code, nom, sans_obs: true } : { id: Number(row.id), code: row.code, nom }
      }),
    }
    // En clair : la compression est celle du proxy (Traefik sur Coolify), jamais de la route. Next
    // retire `Content-Encoding` des réponses de route depuis 15.5.16 (incident du 2026-11-26).
    return reponseCorps(JSON.stringify(table), entetes, 'application/json')
  } catch (error) {
    // D3-7 : VM disparue depuis la lecture de la version, ou d'avant `id_tuile` : le 404 nommé.
    if (estRelationAbsente(error)) {
      viderCacheVersionTuiles()
      return reponseContoursAbsents()
    }
    // ⛔ B11 : une coupure d'infrastructure sort en `503` nommé et réessayable, jamais en 500 anonyme.
    const coupure = reponseCoupure(error, { route: 'territoires/tuiles/table', type })
    if (coupure) return coupure
    console.error('Erreur API territoires/tuiles/table:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
