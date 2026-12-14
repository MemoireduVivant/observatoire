// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — grain journalier d'une espèce (`{ journalier: [{ date_iso, nb_obs }] }`).
 *
 * Story 16-1 (Epic 16, A.5 → `calendarObs`). Route **dédiée et lazy** : le jour
 * n'existe PAS dans les VMs `observatoire_*` (grain `(zone × an × mois × cd_ref)`).
 * On la sort donc de `/stats` (appelé systématiquement à l'ouverture de chaque
 * fiche) pour ne pas dégrader le SLO — découpage déjà en place pour `/points` et
 * `/observations` (esprit perf A.12).
 *
 * Story 17-4 (Epic 17) : la matière est désormais servie **VM-first → fallback
 * live** via `fetchJournalier` (helper partagé avec la route taxon). La VM
 * `observatoire_calendrier_densite` précalcule la densité jour (le live cold supra
 * dépassait le SLO, spike 17-3) ; repli sur la couche de diffusion par l'accesseur
 * (`sqlJournalierCouche`, story `backlog-sensibilite-5b`) si la VM est absente (instance mdv).
 * Couche absente à son tour : 503 nommé. Le contrat `{ journalier }` est **inchangé**.
 *
 * Fallback gracieux final `42P01`/`42703` → `{ journalier: [] }` (cohérence
 * multi-tenant — même le live indisponible ne provoque pas de 500).
 */
import { NextResponse } from 'next/server'
import { CACHE_AGGREGATES, entetesSelonPreview } from '@/lib/cacheHeaders'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { parseCdRef } from '@/lib/validateCdRef'
import { fetchJournalier } from '@/lib/fiches/journalierService'
import { reponseCoucheIndisponible } from '@/lib/sensibilite/reponseCoucheIndisponible'
import { lireSousEspeces } from '@/lib/fiches/perimetreEspece'
import { resolveGroupeEspece, parametrePerimetre } from '@/lib/fiches/groupeEspece'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ cd_ref: string }>
}

function emptyJournalier(enPreview: boolean) {
  return NextResponse.json({ journalier: [] }, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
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
    // Story `backlog-fiche-espece-perimetre-sous-especes` (D3), `sse=1` : densité journalière du
    // GROUPE (espèce + sous-espèces). La VM porte `(cd_ref, date_iso)` : `ANY` sur sa colonne de tête.
    const groupe = await resolveGroupeEspece(cdRef, lireSousEspeces(new URL(request.url).searchParams))
    const journalier = await fetchJournalier('cd_ref', parametrePerimetre(groupe).param)
    return NextResponse.json({ journalier }, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
  } catch (error) {
    // ⛔ Couche absente au repli (VM densité ET couche manquantes) : 503 nommé, jamais un
    // calendrier vide qui ressemblerait à une espèce sans données (C4, story backlog-sensibilite-5b).
    const indisponible = reponseCoucheIndisponible(error, 'especes/journalier')
    if (indisponible) return indisponible
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) return emptyJournalier(enPreview)
    console.error('Erreur API especes/journalier:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
