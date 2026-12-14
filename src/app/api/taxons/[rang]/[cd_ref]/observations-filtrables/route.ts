// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — contrat **« grain-ligne fiche »** d'un taxon supra (rang + cd_ref) :
 * dataset filtrable de toute sa descendance au grain `(type_territoire × code_zone
 * × an_obs × mois_obs × cd_ref)`, UNION cross-VM. **Miroir** de
 * `/api/especes/[cd_ref]/observations-filtrables`, seule la clause de périmètre
 * change (`WHERE {RANG_COL[rang]} = $1` au lieu de `WHERE cd_ref = $1`).
 *
 * Story 17-2 (couche data, Epic 17). Le `lb_nom` qui compose le périmètre est
 * résolu **serveur** (`getTaxonLbNom`), jamais reçu du client ; il part en
 * paramètre positionnel via `perimetreSupra` (point de verrouillage unique du
 * périmètre supra). `cd_ref` inexistant / incohérent avec le rang → payload vide
 * 200 (la garde 404 est en SSR).
 *
 * Mêmes garanties que l'espèce : grain MOIS (VM, jamais les observations brutes), garde
 * nb_obs cheap → `donneesPartielles`, cache + ETag + 304, `vm()` multi-tenant +
 * fallback 42P01. Moteur **non touché** (câblage axes = 17-5).
 */
import { NextResponse } from 'next/server'
import { CACHE_AGGREGATES, entetesSelonPreview } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { perimetreSupra } from '@/lib/taxonStatsQueries'
import {
  fetchObservationsFiltrables,
} from '@/lib/fiches/observationsFiltrablesService'
import { OBSERVATIONS_FILTRABLES_VIDE } from '@/lib/fiches/observationsFiltrablesQuery'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ rang: string; cd_ref: string }>
}

export const GET = withSiteAccess(async function GET(request: Request, { params }: RouteContext) {
  const { rang, cd_ref } = await params
  if (!isTaxonRangSupra(rang)) {
    return NextResponse.json({ error: 'rang invalide' }, { status: 400 })
  }
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  try {
    // ⛔ Miroir exact de la route espèce : une réponse prévisualisée ne va JAMAIS dans un
    // cache partagé. Cette route varie avec `region_ref` (BAS-0) ET, depuis BAS-5, avec
    // `statuts_config` via `getListeLrPreferee()`. `CACHE_AGGREGATES` porte `s-maxage=86400`
    // et un `netlify-vary` fermé sans `preview` ⇒ collapse CDN. Voir `requetePorteUnPreview`.
    // Depuis backlog-admin-04b, `getTaxonLbNom` applique le périmètre de règnes prévisualisé :
    // la sortie « taxon hors périmètre » ci-dessous passe aussi par le gate.
    const enPreview = await requetePorteUnPreview()
    // Périmètre de descendance : lb_nom résolu serveur, jamais reçu du client.
    const lbNom = await getTaxonLbNom(rang, cdRef)
    if (lbNom === null) {
      return NextResponse.json(OBSERVATIONS_FILTRABLES_VIDE, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
    }
    const { whereCol, param } = perimetreSupra(rang, lbNom)

    // 304 neutralisé sous preview : l'ETag ne porte pas `region_ref`.
    const ifNoneMatch = enPreview ? null : request.headers.get('if-none-match')
    const { notModified, etag, payload } = await fetchObservationsFiltrables(
      whereCol,
      param,
      ifNoneMatch
    )
    const headers = entetesSelonPreview({ ...CACHE_AGGREGATES, ETag: etag }, enPreview)
    if (notModified) {
      return new NextResponse(null, { status: 304, headers })
    }
    return NextResponse.json(payload, { headers })
  } catch (error) {
    console.error('Erreur API taxons/observations-filtrables:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
