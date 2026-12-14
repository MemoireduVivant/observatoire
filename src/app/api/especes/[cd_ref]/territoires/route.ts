// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — ventilation territoriale d'une **espèce** (cd_ref) : observations
 * par territoire × année × mois, UNION cross-VM `observatoire_{type}`.
 *
 * Story 15-5 (couche data, Epic 15). NEUVE : pose la dimension territoire absente
 * des endpoints fiche actuels. Les routes `stats`/`observations` existantes
 * restent pour les KPI/charts non-territorialisés. Consommée par 15-9 (binding)
 * pour le cross-filtering territorial + la dérivation des années/mois.
 *
 * Garanties (AC1/AC3/AC4) :
 *   - `force-dynamic` ; `parseCdRef` → 400 si invalide ; requête **paramétrée**.
 *   - UNION ALL sur tous les types **whitelistés** (`getTerritoireConfig`), `vm()`
 *     partout (jamais `web.*` hardcodé) ; `pnr`/`rnn` discriminés par `type_zone`
 *     en positionnel ; `type_territoire` issu de la constante serveur.
 *   - **Fallback gracieux** : une VM absente sort de l'UNION (jamais 500) ; toutes
 *     absentes → `{ rows: [] }`. Garde-seuil `tooLarge` (AC7) côté service.
 */
import { NextResponse } from 'next/server'
import { CACHE_AGGREGATES, entetesSelonPreview } from '@/lib/cacheHeaders'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { parseCdRef } from '@/lib/validateCdRef'
import { fetchTerritoiresBreakdown } from '@/lib/fiches/territoiresService'
import { lireSousEspeces } from '@/lib/fiches/perimetreEspece'
import { resolveGroupeEspece, parametrePerimetre } from '@/lib/fiches/groupeEspece'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ cd_ref: string }>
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

  try {
    // Story `backlog-fiche-espece-perimetre-sous-especes` (D3), `sse=1` : ventilation du GROUPE
    // (espèce + sous-espèces), résolu serveur. Une observation n'a qu'un `cd_ref` : la somme de zone
    // reste exacte sur le groupe. Groupe de taille 1 ⇒ `$1 = cdRef`, SQL inchangé.
    const groupe = await resolveGroupeEspece(cdRef, lireSousEspeces(new URL(request.url).searchParams))
    const payload = await fetchTerritoiresBreakdown('cd_ref', parametrePerimetre(groupe).param)
    return NextResponse.json(payload, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
  } catch (error) {
    console.error('Erreur API especes/territoires:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
