// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — export GeoPackage des mailles 10×10 km d'un taxon supra (Story 14-7),
 * agrégées sur toute sa descendance. Miroir de la route espèce `/api/especes/[cd_ref]/gpkg`
 * avec, en plus, la validation `isTaxonRangSupra` + la résolution serveur du périmètre
 * (`getTaxonLbNom` → `perimetreSupra`).
 *
 * Backend-only (câblage UI = 14-6/14-8). L'ensemble de mailles + `nb_obs` est
 * **identique** à la carte `/api/taxons/[rang]/[cd_ref]/mailles` (même VM, même WHERE,
 * sans filtre) — le GPKG reflète exactement la carte de la fiche taxon.
 *
 * ⚠️ **whereCol seul, sans repli `cd_ref_sp`** (cohérence carte) : voir route espèce.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm, USE_GEOM_SIMPLIFIED } from '@/lib/dbSchema'
import { parseCdRef } from '@/lib/validateCdRef'
import { isTaxonRangSupra, type TaxonRangSupra } from '@/lib/taxonRang'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { perimetreSupra, buildTaxonMaillesGpkgSql, toNumber } from '@/lib/taxonStatsQueries'
import { buildMaillesGpkg, GpkgNativeUnavailableError, type GpkgMailleRow } from '@/lib/gpkgBuilder'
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

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }
// Story 14-1 (AC4) — borne l'exécution (import natif better-sqlite3 + I/O tmpdir) à 60 s.
export const maxDuration = 60

interface RouteContext {
  params: Promise<{ rang: string; cd_ref: string }>
}

/**
 * Le nom français du taxon supra exporté (série `backlog-noms-fr`, D-N12) : « Oiseaux » pour Aves,
 * `null` sans nom (jamais le latin recopié). Le `nom_vern` d'un supra est `null` : sans cette
 * colonne, le GPKG n'écrivait le nom français nulle part.
 */
function nomFrancaisSupra(rang: TaxonRangSupra, lbNom: string): string | null {
  const nom = nomAffichableTaxon({ rang, latin: lbNom })
  return nom.secondaire === null ? null : nom.principal
}

interface GpkgSqlRow {
  code_zone: string
  nb_obs: string | number
  geom_wkb: Buffer
}

// concordance-exempt: export fichier sans bouton dans l'interface (loadTaxonGpkg n'a aucun appelant), le chiffre n'est affiché nulle part ; à rouvrir s'il est branché
export const GET = withSiteAccess(async function GET(request: Request, { params }: RouteContext) {
  const { rang, cd_ref } = await params
  if (!isTaxonRangSupra(rang)) {
    return NextResponse.json({ error: 'rang invalide' }, { status: 400 })
  }
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  // `getTaxonLbNom` impose `id_rang = RANG_ID[rang]` → garantit la cohérence
  // rang↔cd_ref (un cd_ref de famille interrogé en /taxons/ordre/… → null → 404).
  const lbNom = await getTaxonLbNom(rang, cdRef)
  if (lbNom === null) {
    return NextResponse.json({ error: 'Taxon introuvable' }, { status: 404 })
  }

  if (!USE_GEOM_SIMPLIFIED) {
    return NextResponse.json(
      { error: 'Export GPKG indisponible (USE_GEOM_SIMPLIFIED=false)' },
      { status: 501 }
    )
  }

  const maillesVm = vm('observatoire_mailles')
  const geomVm = vm('geom_simplified')

  try {
    const { whereCol, param } = perimetreSupra(rang, lbNom)
    const sql = buildTaxonMaillesGpkgSql(maillesVm, geomVm, whereCol)
    const result = await pool.query<GpkgSqlRow>(sql, [param])

    const mailles: GpkgMailleRow[] = result.rows.map((row) => ({
      code_zone: row.code_zone,
      nb_obs: toNumber(row.nb_obs),
      geom_wkb: row.geom_wkb,
    }))

    const exportDate = formatDateDDMMYYYY(new Date())
    const dataProvider = (await getAdminConfigForRequestFrais()).seo.data_provider || GENERIC_DATA_PROVIDER
    const gpkgBuffer = await buildMaillesGpkg(
      mailles,
      // `nom_francais` (série `backlog-noms-fr`, D-N12) : « Oiseaux » pour Aves, `null` sans nom.
      { cd_ref: String(cdRef), nom_valide: lbNom, nom_vern: null, nom_francais: nomFrancaisSupra(rang, lbNom) },
      exportDate,
      dataProvider,
    )
    const filename = `mailles-${normalizeFilename(lbNom)}-${exportDate}.gpkg`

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
    // le système) : 503 `native-unavailable`. Une VM absente (42P01) ou une vraie panne de base
    // restent un 500 JSON honnête (jamais du HTML).
    if (error instanceof GpkgNativeUnavailableError) {
      console.error('[gpkg] native module unavailable', error.cause)
      return NextResponse.json(
        { error: 'Export GPKG temporairement indisponible', reason: 'native-unavailable' },
        { status: 503 }
      )
    }
    console.error('Erreur API taxons/gpkg:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
