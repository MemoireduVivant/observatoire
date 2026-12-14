// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — contrat **« grain-ligne fiche »** d'une espèce (cd_ref) : dataset
 * filtrable au grain `(type_territoire × code_zone × an_obs × mois_obs × cd_ref)`,
 * UNION cross-VM `observatoire_{type}`, **`cd_ref` conservé** + colonnes taxo +
 * statuts joints par `cd_ref`.
 *
 * Story 17-2 (couche data, Epic 17 — parité de filtrage totale). NEUVE et
 * **distincte** de `/observations` (liste légère des observations diffusées, fallback « données
 * limitées ») : deux contrats = deux routes (A2), jamais une URL servant tantôt
 * 30 Ko tantôt 2 Mo. Consommée par le moteur de filtres câblé en **17-5** (axes
 * taxo/LR/réglementaire) — ici on ne pose **que la donnée** (aucun moteur touché).
 *
 * Grain MOIS figé (verdict spike 17-3) : lit la **VM**, jamais les observations, pas
 * de jour. Garde nb_obs cheap d'abord → mode dégradé `donneesPartielles` sans
 * matérialiser (AC-2.3). Cache `s-maxage` + ETag proxy refresh-VM + `If-None-Match`
 * → 304 (AC-2.4). `vm()` multi-tenant + fallback gracieux 42P01 (AC-2.5).
 */
import { NextResponse } from 'next/server'
import { CACHE_AGGREGATES, entetesSelonPreview } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { fetchObservationsFiltrables } from '@/lib/fiches/observationsFiltrablesService'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ cd_ref: string }>
}

// perimetre-espece-exempt: route sans appelant côté client (la fiche espèce lit stats et territoires) ; à câbler si elle est rebranchée
// concordance-exempt: route sans appelant dans src (la fiche espèce lit stats et territoires), son chiffre n'atteint aucun visiteur ; à rouvrir si elle est rebranchée
export const GET = withSiteAccess(async function GET(request: Request, { params }: RouteContext) {
  const { cd_ref } = await params
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  try {
    // ⛔ **UNE RÉPONSE PRÉVISUALISÉE NE VA JAMAIS DANS UN CACHE PARTAGÉ** — correctif de revue
    // adverse de BAS-5. Cette route varie avec DEUX clés prévisualisables : `region_ref`
    // (depuis BAS-0) et, depuis BAS-5, `statuts_config` via `getListeLrPreferee()`, qui entre
    // dans `classifyStatuts` et déplace donc le verdict Liste rouge de chaque espèce.
    // `CACHE_AGGREGATES` porte `s-maxage=86400` et un `netlify-vary` FERMÉ où `preview`
    // n'apparaît pas : sans ce gate, l'URL nue et l'URL prévisualisée collapsent sur la MÊME
    // entrée CDN, et la configuration d'un visiteur est servie à tous les autres 24 h durant.
    // Fuite muette, gardes au vert : c'est mot pour mot la 2ᵉ forme documentée dans
    // `adminConfigEffective.ts` (`requetePorteUnPreview`).
    const enPreview = await requetePorteUnPreview()
    // ⚠️ Le 304 est neutralisé sous preview : l'ETag ne porte PAS `region_ref`, donc un
    // `If-None-Match` calculé sans lien rendrait « non modifié » une réponse que le lien
    // change. Sous preview on recalcule, toujours.
    const ifNoneMatch = enPreview ? null : request.headers.get('if-none-match')
    const { notModified, etag, payload } = await fetchObservationsFiltrables(
      'cd_ref',
      cdRef,
      ifNoneMatch
    )
    const headers = entetesSelonPreview({ ...CACHE_AGGREGATES, ETag: etag }, enPreview)
    if (notModified) {
      return new NextResponse(null, { status: 304, headers })
    }
    return NextResponse.json(payload, { headers })
  } catch (error) {
    console.error('Erreur API especes/observations-filtrables:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
