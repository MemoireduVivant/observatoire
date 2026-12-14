// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — export GeoPackage des mailles 10×10 km d'une espèce (Story 14-7).
 *
 * Backend-only (le câblage du bouton « Télécharger » de la modale fiche appartient
 * à 14-6/14-8). Miroir de `/api/especes/[cd_ref]/mailles` pour le périmètre + la
 * garde `USE_GEOM_SIMPLIFIED`, mais renvoie un **GPKG binaire** (couche `mailles`
 * de type features) au lieu du GeoJSON. L'ensemble de mailles + `nb_obs` est
 * **identique** à la carte de répartition affichée (même VM, même WHERE, sans filtre).
 *
 * ⚠️ **cd_ref seul, sans repli `cd_ref_sp`** (cohérence carte) : sur une fiche
 * *sous-espèce*, les observations rattachées au `cd_ref` de l'espèce **parente** ne
 * sont **pas** remontées dans le GPKG — conséquence assumée, identique à la carte.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm, USE_GEOM_SIMPLIFIED } from '@/lib/dbSchema'
import { parseCdRef } from '@/lib/validateCdRef'
import { getEspeceIdentite } from '@/lib/especeServerData'
import { buildTaxonMaillesGpkgSql, toNumber } from '@/lib/taxonStatsQueries'
import { resolveGroupeEspece, parametrePerimetre } from '@/lib/fiches/groupeEspece'
import { lireSousEspeces } from '@/lib/fiches/perimetreEspece'
import { buildMaillesGpkg, GpkgNativeUnavailableError, type GpkgMailleRow } from '@/lib/gpkgBuilder'
import { octetsDeReponse } from '@/lib/octetsDeReponse'
import { nomFrancaisOuNull } from '@/lib/nomsFr/nomAffichableTaxon'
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
  params: Promise<{ cd_ref: string }>
}

interface GpkgSqlRow {
  code_zone: string
  nb_obs: string | number
  geom_wkb: Buffer
}

// concordance-exempt: export fichier sans bouton dans l'interface (loadEspeceGpkg n'a aucun appelant), le chiffre n'est affiché nulle part ; à rouvrir s'il est branché
export const GET = withSiteAccess(async function GET(request: Request, { params }: RouteContext) {
  const { cd_ref } = await params
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  const identite = await getEspeceIdentite(cdRef, request.headers)
  if (identite === null) {
    return NextResponse.json({ error: 'Espèce introuvable' }, { status: 404 })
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
    // Story `backlog-fiche-espece-perimetre-sous-especes` (D3), `sse=1` : l'export porte le GROUPE
    // (espèce + sous-espèces), comme la carte qu'il reflète. Groupe de taille 1 ⇒ SQL inchangé.
    const groupe = await resolveGroupeEspece(cdRef, lireSousEspeces(new URL(request.url).searchParams))
    const { param: p1, enGroupe } = parametrePerimetre(groupe)
    const sql = buildTaxonMaillesGpkgSql(maillesVm, geomVm, 'cd_ref', enGroupe)
    const result = await pool.query<GpkgSqlRow>(sql, [p1])

    const mailles: GpkgMailleRow[] = result.rows.map((row) => ({
      code_zone: row.code_zone,
      nb_obs: toNumber(row.nb_obs),
      geom_wkb: row.geom_wkb,
    }))

    const exportDate = formatDateDDMMYYYY(new Date())
    const dataProvider = (await getAdminConfigForRequestFrais()).seo.data_provider || GENERIC_DATA_PROVIDER
    const gpkgBuffer = await buildMaillesGpkg(
      mailles,
      // `nom_francais` (série `backlog-noms-fr`, D-N12) : le nom de l'espèce, colonne finale du GPKG.
      { cd_ref: String(cdRef), nom_valide: identite.nomValide, nom_vern: identite.nomVern, nom_francais: nomFrancaisOuNull({ latin: identite.nomValide, nomVern: identite.nomVern, cdRef }) },
      exportDate,
      dataProvider,
    )
    const filename = `mailles-${normalizeFilename(identite.nomValide)}-${exportDate}.gpkg`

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
    // le système) : 503 `native-unavailable`. Distinct d'une VM absente (42P01) ou d'une vraie
    // panne de base, qui restent un 500 JSON honnête (jamais du HTML) pour `describeGpkgError`.
    if (error instanceof GpkgNativeUnavailableError) {
      console.error('[gpkg] native module unavailable', error.cause)
      return NextResponse.json(
        { error: 'Export GPKG temporairement indisponible', reason: 'native-unavailable' },
        { status: 503 }
      )
    }
    console.error('Erreur API especes/gpkg:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
