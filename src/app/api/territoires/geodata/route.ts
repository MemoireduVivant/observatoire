// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
// B11 — triage des coupures d'infrastructure, extrait une fois pour les 17 routes du répertoire.
import { reponseCoupure } from '@/lib/reponseCoupure'
import pool from '@/lib/db'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
// Story BAS-1 (AC2, G5) — porte UNIQUE des surfaces publiques. ⚠️ Cette route lisait
// `getAdminConfig()` en LIVE : le câblage ne change donc RIEN à son coût (l'aiguillage
// fait exactement le même appel sur le chemin preview).
// ⚠️ Effet DIFFÉRÉ : cette route est atteinte par un LIEN, qui ne porte pas encore le
// paramètre — c'est BAS-1bis. Le câblage n'est pas raté, il attend son émetteur.
// ⚠️ Variante FRAÎCHE de la porte (correctif de revue adverse du 2026-09-03) : cette route
// lisait `getAdminConfig()` en LIVE, et `getAdminConfigCached` interdit lui-même son usage
// dans un Route Handler. La porte standard l'y aurait fait basculer, avec une staleness
// NON BORNÉE sur un déploiement multi-conteneurs (`revalidateTag` est process-local).
import { getAdminConfigForRequestFrais } from '@/lib/adminConfigEffective'
import { GENERIC_DATA_PROVIDER } from '@/lib/productIdentity'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'
import { lireHomonymes, libelleDepuisHomonymes } from '@/lib/libelleZoneServeur'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

function formatDateDDMMYYYY(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const yyyy = date.getFullYear()
  return `${dd}-${mm}-${yyyy}`
}

export const GET = withSiteAccess(async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')?.toLowerCase()
  const code = searchParams.get('code')

  if (!code) {
    return NextResponse.json({ error: 'Paramètre code manquant' }, { status: 400 })
  }

  const config = await resolveTerritoireConfig(type ?? '')
  if (!config) {
    return NextResponse.json(
      { error: `Type de territoire inconnu : ${type ?? ''}` },
      { status: 400 }
    )
  }

  try {
    // Requête géométrie
    const geoResult = await pool.query<{
      code_zone: string
      nom_zone: string
      geometry: object
    }>(
      `SELECT
        a.area_code AS code_zone,
        a.area_name AS nom_zone,
        ST_AsGeoJSON(ST_Transform(ST_SimplifyPreserveTopology(a.geom, 50), 4326))::json AS geometry
      FROM ref_geo.l_areas a
      JOIN ref_geo.bib_areas_types bat ON a.id_type = bat.id_type AND bat.type_code = $1
      WHERE a.area_code = $2`,
      [config.areaTypeCode, code]
    )

    if (geoResult.rows.length === 0) {
      return NextResponse.json({ error: 'Territoire introuvable' }, { status: 404 })
    }

    const geoRow = geoResult.rows[0]

    if (!geoRow.geometry) {
      return NextResponse.json({ error: 'Géométrie introuvable' }, { status: 404 })
    }

    // Requête stats depuis la VM — avec ou sans discriminant typeVal
    let statsResult: { nb_obs: string; nb_especes: string; an_obs_min: string; an_obs_max: string }
    if (config.typeCol && config.typeVal) {
      const res = await pool.query<{
        nb_obs: string
        nb_especes: string
        an_obs_min: string
        an_obs_max: string
      }>(
        `SELECT
          SUM(nb_obs) AS nb_obs,
          COUNT(DISTINCT cd_ref_sp) AS nb_especes,  -- [20-2] repli sous-espèce → espèce parente
          MIN(an_obs) AS an_obs_min,
          MAX(an_obs) AS an_obs_max
        FROM ${config.vm}
        WHERE ${config.codeCol} = $1
          AND ${config.typeCol} = $2`,
        [code, config.typeVal]
      )
      statsResult = res.rows[0] ?? { nb_obs: '0', nb_especes: '0', an_obs_min: '0', an_obs_max: '0' }
    } else {
      const res = await pool.query<{
        nb_obs: string
        nb_especes: string
        an_obs_min: string
        an_obs_max: string
      }>(
        `SELECT
          SUM(nb_obs) AS nb_obs,
          COUNT(DISTINCT cd_ref_sp) AS nb_especes,  -- [20-2] repli sous-espèce → espèce parente
          MIN(an_obs) AS an_obs_min,
          MAX(an_obs) AS an_obs_max
        FROM ${config.vm}
        WHERE ${config.codeCol} = $1`,
        [code]
      )
      statsResult = res.rows[0] ?? { nb_obs: '0', nb_especes: '0', an_obs_min: '0', an_obs_max: '0' }
    }

    const exportDate = formatDateDDMMYYYY(new Date())
    const dataProvider = (await getAdminConfigForRequestFrais()).seo.data_provider || GENERIC_DATA_PROVIDER
    // Story `backlog-communes-homonymes-departement` (AC4) : l'export nomme la zone comme la liste,
    // « Abancourt (Nord) ». Table absente : le nom nu.
    const nomZone = libelleDepuisHomonymes(
      { code: geoRow.code_zone, nom: geoRow.nom_zone },
      await lireHomonymes(config.areaTypeCode, [geoRow.code_zone]),
    )

    const geojson = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: geoRow.geometry,
          properties: {
            code_zone: geoRow.code_zone,
            nom_zone: nomZone,
            nb_obs: parseInt(statsResult.nb_obs ?? '0', 10),
            nb_especes: parseInt(statsResult.nb_especes ?? '0', 10),
            an_obs_min: parseInt(statsResult.an_obs_min ?? '0', 10),
            an_obs_max: parseInt(statsResult.an_obs_max ?? '0', 10),
            source: dataProvider,
            export_date: exportDate,
          },
        },
      ],
    }

    return NextResponse.json(geojson)
  } catch (error) {
    // ⛔ **B11 — TRIAGE DE LA COUPURE AVANT LE 500.** Une panne d'infrastructure transitoire
    // (plus aucune connexion disponible, requête annulée, socket morte) sort en `503` NOMMÉ et
    // réessayable, jamais en « Erreur serveur » anonyme : « il était trop long » et « il n'y
    // avait plus de connexion » appellent des remèdes OPPOSÉS, et les confondre a déjà coûté
    // une story. ⛔ Tout le reste garde son `500`, à commencer par le `42P01` d'INV-005, dont
    // le repli gracieux ne doit JAMAIS être remplacé par une panne d'infrastructure.
    const coupure = reponseCoupure(error, { route: 'territoires/geodata', type, code })
    if (coupure) return coupure
    console.error('Erreur API territoires/geodata:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
