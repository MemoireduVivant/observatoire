// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
// B11 — triage des coupures d'infrastructure, extrait une fois pour les 17 routes du répertoire.
import { reponseCoupure } from '@/lib/reponseCoupure'
import pool from '@/lib/db'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { buildGpkg, GpkgNativeUnavailableError, type GpkgTerritoireRow, type GpkgEspeceRow } from '@/lib/gpkgBuilder'
import { octetsDeReponse } from '@/lib/octetsDeReponse'
import { formatDateDDMMYYYY, normalizeFilename } from '@/utils/formatters'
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

import { SQL_GRAIN_DIFFUSION_SANS_COLONNES, SQL_GRAIN_DIFFUSION_SANS_GRAIN, SQL_GRAIN_DIFFUSION_VM, estColonneAbsente } from '@/lib/sensibilite/dilution'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }
// Story 14-1 (AC4) — durcissement bas-risque, piste timeout serverless #2 : borne
// l'exécution de la génération GPKG (import natif better-sqlite3 + I/O tmpdir) à 60 s.
export const maxDuration = 60

// Diagnostic d'un export en échec, dans le conteneur : lire d'abord le statut et `reason`.
// 503 `native-unavailable` : `new (require('better-sqlite3'))(':memory:')` dit pourquoi le binaire
// de `prebuilds/<plateforme>.node` ne charge pas (absent, ou glibc trop ancienne) ; le paquet
// reste hors du paquetage de Next (`serverExternalPackages`). Export lent : `maxDuration`
// ci-dessus et `journal_mode MEMORY` (gpkgBuilder) bornent le risque.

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
    // Requête 1 — géométrie WKB
    const geoResult = await pool.query<{
      code_zone: string
      nom_zone: string
      geom_wkb: Buffer
    }>(
      `SELECT
        a.area_code AS code_zone,
        a.area_name AS nom_zone,
        ST_AsBinary(ST_Transform(ST_SimplifyPreserveTopology(a.geom, 50), 4326)) AS geom_wkb
      FROM ref_geo.l_areas a
      JOIN ref_geo.bib_areas_types bat ON a.id_type = bat.id_type AND bat.type_code = $1
      WHERE a.area_code = $2`,
      [config.areaTypeCode, code]
    )

    if (geoResult.rows.length === 0) {
      return NextResponse.json({ error: 'Territoire introuvable' }, { status: 404 })
    }

    const geoRow = geoResult.rows[0]

    // Requête 2 — stats agrégées
    const statsParams: string[] = config.typeCol && config.typeVal
      ? [code, config.typeVal]
      : [code]

    const statsQuery = config.typeCol && config.typeVal
      ? `SELECT SUM(nb_obs) AS nb_obs, COUNT(DISTINCT cd_ref_sp) AS nb_especes,  -- [20-2] repli sous-espèce → espèce parente
           MIN(an_obs) AS an_obs_min, MAX(an_obs) AS an_obs_max
         FROM ${config.vm} WHERE ${config.codeCol} = $1 AND ${config.typeCol} = $2`
      : `SELECT SUM(nb_obs) AS nb_obs, COUNT(DISTINCT cd_ref_sp) AS nb_especes,  -- [20-2] repli sous-espèce → espèce parente
           MIN(an_obs) AS an_obs_min, MAX(an_obs) AS an_obs_max
         FROM ${config.vm} WHERE ${config.codeCol} = $1`

    const statsResult = await pool.query<{
      nb_obs: string
      nb_especes: string
      an_obs_min: string
      an_obs_max: string
    }>(statsQuery, statsParams)

    const stats = statsResult.rows[0] ?? { nb_obs: '0', nb_especes: '0', an_obs_min: '0', an_obs_max: '0' }

    // Requête 3 — espèces agrégées par cd_ref. Story backlog-sensibilite-7 (AC8) : la colonne
    // `grain_diffusion` ; trois paliers sur `42703` : le grain de la story 7, puis `nb_obs_diluees`
    // seule (grain inconnu : `mixte`), puis `precis` partout, vrai d'une VM construite depuis la source.
    const typeWhere = config.typeCol && config.typeVal ? ` AND ${config.typeCol} = $2` : ''
    const especesQuery = (grain: string) => `SELECT cd_ref::text AS cd_ref,
           MAX(nom_valide) AS nom_valide, MAX(nom_complet) AS nom_complet,
           MAX(nom_vern) AS nom_vern, MAX(group1_inpn) AS group1_inpn,
           MAX(group2_inpn) AS group2_inpn, MAX(ordre) AS ordre,
           MAX(famille) AS famille, MAX(classe) AS classe,
           MAX(phylum) AS phylum, MAX(regne) AS regne,
           SUM(nb_obs)::int AS nb_obs,
           ${grain}
         FROM ${config.vm}
         WHERE ${config.codeCol} = $1${typeWhere}
         GROUP BY cd_ref ORDER BY cd_ref`

    let especesResult
    try {
      especesResult = await pool.query<GpkgEspeceRow>(especesQuery(SQL_GRAIN_DIFFUSION_VM), statsParams)
    } catch (error) {
      if (!estColonneAbsente(error)) throw error
      try {
        especesResult = await pool.query<GpkgEspeceRow>(especesQuery(SQL_GRAIN_DIFFUSION_SANS_GRAIN), statsParams)
      } catch (erreurSansGrain) {
        if (!estColonneAbsente(erreurSansGrain)) throw erreurSansGrain
        especesResult = await pool.query<GpkgEspeceRow>(especesQuery(SQL_GRAIN_DIFFUSION_SANS_COLONNES), statsParams)
      }
    }

    const exportDate = formatDateDDMMYYYY(new Date())

    const dataProvider = (await getAdminConfigForRequestFrais()).seo.data_provider || GENERIC_DATA_PROVIDER
    // Story `backlog-communes-homonymes-departement` (AC4) : l'export nomme la zone comme la liste,
    // « Abancourt (Nord) ». Table absente : le nom nu.
    const nomZone = libelleDepuisHomonymes(
      { code: geoRow.code_zone, nom: geoRow.nom_zone },
      await lireHomonymes(config.areaTypeCode, [geoRow.code_zone]),
    )

    const territoire: GpkgTerritoireRow = {
      code_zone: geoRow.code_zone,
      nom_zone: nomZone,
      geom_wkb: geoRow.geom_wkb,
      nb_obs: parseInt(stats.nb_obs ?? '0', 10),
      nb_especes: parseInt(stats.nb_especes ?? '0', 10),
      an_obs_min: parseInt(stats.an_obs_min ?? '0', 10),
      an_obs_max: parseInt(stats.an_obs_max ?? '0', 10),
    }

    const gpkgBuffer = await buildGpkg(territoire, especesResult.rows, exportDate, dataProvider)
    const filename = `gpkg-${normalizeFilename(nomZone)}-${exportDate}.gpkg`

    // Depuis TypeScript 5.9, un `Buffer` n'est plus un `BodyInit` (notes de version de 5.9) :
    // `octetsDeReponse` le type après vérification, sans copie.
    return new Response(octetsDeReponse(gpkgBuffer), {
      headers: {
        'Content-Type': 'application/geopackage+sqlite3',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    })
  } catch (error) {
    // Module natif better-sqlite3 indisponible (binaire absent pour la plateforme ou refusé par
    // le système) : 503 `native-unavailable`, panne d'infrastructure réversible, plutôt qu'un
    // 500 opaque. Toute autre erreur (vraie panne de base…) reste un 500 inchangé.
    if (error instanceof GpkgNativeUnavailableError) {
      console.error('[gpkg] native module unavailable', error.cause)
      return NextResponse.json(
        { error: 'Export GPKG temporairement indisponible', reason: 'native-unavailable' },
        { status: 503 }
      )
    }
    // ⛔ **B11 — le triage s'insère APRÈS le `503 native-unavailable` ci-dessus**, qui reste en
    // tête et n'est pas touché (story 14-11, AC2). ⚠️ Les deux `reason` restent DISTINCTS —
    // `'native-unavailable'` d'un côté, le motif de coupure de l'autre : deux pannes, deux codes
    // machine. Les confondre ferait chercher un module natif là où c'est le pool qui est à sec.
    // ⚠️ Les TROIS requêtes de cette route vivent dans ce même `try` (géométrie, stats, espèces).
    const coupure = reponseCoupure(error, { route: 'territoires/gpkg', type, code })
    if (coupure) return coupure
    console.error('Erreur API territoires/gpkg:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
