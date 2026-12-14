// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — grain journalier d'un taxon supra, agrégé sur toute sa descendance
 * (`{ journalier: [{ date_iso, nb_obs }] }`).
 *
 * Story 16-1 (Epic 16, A.5 → `calendarObs`). **Miroir** de
 * `/api/especes/[cd_ref]/journalier` : seule la clause de périmètre change. Le
 * `lb_nom` est résolu **serveur** (`getTaxonLbNom`), jamais reçu du client ; le
 * périmètre est porté par la colonne-rang (`whereCol = RANG_COL[rang]`, valeur
 * `lb_nom` en `$1`), cohérent avec `perimetreSupra`.
 *
 * Story 17-4 (Epic 17) : matière servie **VM-first → fallback live** via le helper
 * partagé `fetchJournalier`. La VM `observatoire_calendrier_densite` agrège
 * plusieurs `cd_ref` sur une même date → `SUM(nb_obs)` côté lecture (cf. builder).
 * Contrat `{ journalier }` **inchangé**.
 *
 * Validation 400 (`isTaxonRangSupra`, `parseCdRef`). Fallback gracieux
 * `42P01`/`42703` → `{ journalier: [] }`.
 *
 * Story 18-59 (Epic 18b) : un handler **POST** est ajouté À CÔTÉ du GET (qui reste
 * STRICTEMENT inchangé → cache 17-2 préservé) pour le re-query SUPRA discriminant.
 * Quand un filtre LR/réglementaire/groupe est posé sur la fiche, le calendrier doit
 * refléter le sous-ensemble d'espèces matchant — le client résout ce set de `cd_ref`
 * (depuis `obsFiltrables`) et le POSTe en BODY (`{ cdRefs }`, jamais en query string →
 * aucune clé de cache polluée) ; le serveur agrège la VM densité par set (`SUM(nb_obs)/
 * jour`). Le spike AC-S1 impose cette agrégation serveur (grain client = 8 Mo Animalia).
 * `force-dynamic` no-cache (le set vit dans le body). Le `lb_nom` reste résolu SERVEUR.
 */
import { NextResponse } from 'next/server'
import { CACHE_AGGREGATES, entetesSelonPreview } from '@/lib/cacheHeaders'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { parseCdRef } from '@/lib/validateCdRef'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { perimetreSupra } from '@/lib/taxonStatsQueries'
import { fetchJournalier, fetchJournalierBySet } from '@/lib/fiches/journalierService'
import { reponseCoucheIndisponible } from '@/lib/sensibilite/reponseCoucheIndisponible'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ rang: string; cd_ref: string }>
}

function emptyJournalier(enPreview: boolean) {
  return NextResponse.json({ journalier: [] }, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
}

export const GET = withSiteAccess(async function GET(_request: Request, { params }: RouteContext) {
  // backlog-admin-04b : cette route lit le périmètre de règnes, prévisualisable ⇒ jamais de cache
  // partagé sous preview (`entetesSelonPreview`).
  const enPreview = await requetePorteUnPreview()
  const { rang, cd_ref } = await params
  if (!isTaxonRangSupra(rang)) {
    return NextResponse.json({ error: 'rang invalide' }, { status: 400 })
  }
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  try {
    const lbNom = await getTaxonLbNom(rang, cdRef)
    if (lbNom === null) {
      // cd_ref inexistant / incohérent avec le rang → payload vide cohérent.
      return emptyJournalier(enPreview)
    }
    const { whereCol, param } = perimetreSupra(rang, lbNom)

    const journalier = await fetchJournalier(whereCol, param)
    return NextResponse.json({ journalier }, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
  } catch (error) {
    // ⛔ Couche absente au repli (VM densité ET couche manquantes) : 503 nommé, jamais un
    // calendrier vide qui ressemblerait à une espèce sans données (C4, story backlog-sensibilite-5b).
    const indisponible = reponseCoucheIndisponible(error, 'taxons/journalier')
    if (indisponible) return indisponible
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) return emptyJournalier(enPreview)
    console.error('Erreur API taxons/journalier:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)

/**
 * Taille maximale du corps, en caractères. Large pour l'usage réel : toutes les espèces d'une
 * grande instance tiennent en quelques centaines de milliers de caractères. Sans elle, la seule
 * borne est celle du framework, soit des millions d'identifiants.
 */
const TAILLE_MAX_CORPS = 1_000_000

/** Plus grand identifiant que le cast `::int[]` de la requête accepte (`int4`). */
const CD_REF_MAX = 2_147_483_647

/**
 * POST : densité journalière d'un SOUS-ENSEMBLE de `cd_ref`. Set en BODY
 * (`{ cdRefs: number[] }`), JAMAIS en query string (aucune clé de cache polluée) → la route
 * est `force-dynamic` no-cache, le GET ci-dessus garde son cache intact. Validation rang +
 * cd_ref identique au GET ; éléments hors entiers `int4` positifs filtrés ; set vide →
 * `{ journalier: [] }`. Corps au-delà de `TAILLE_MAX_CORPS` → 413.
 * Le `lb_nom` (périmètre) est résolu SERVEUR (jamais reçu du client). Fallback gracieux
 * `42P01`/`42703` → `{ journalier: [] }`.
 */
export const POST = withSiteAccess(async function POST(request: Request, { params }: RouteContext) {
  // backlog-admin-04b : cette route lit le périmètre de règnes, prévisualisable ⇒ jamais de cache
  // partagé sous preview (`entetesSelonPreview`).
  const enPreview = await requetePorteUnPreview()
  const { rang, cd_ref } = await params
  if (!isTaxonRangSupra(rang)) {
    return NextResponse.json({ error: 'rang invalide' }, { status: 400 })
  }
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  // Body `{ cdRefs: number[] }` — JSON invalide ou `cdRefs` non-tableau → 400.
  let cdRefs: number[]
  try {
    // La borne tombe sur le texte reçu, avant `JSON.parse` : la liste part entière en un seul
    // paramètre SQL, et son coût suit sa longueur.
    const texte = await request.text()
    if (texte.length > TAILLE_MAX_CORPS) {
      return NextResponse.json({ error: 'corps trop volumineux' }, { status: 413 })
    }
    const body = JSON.parse(texte) as { cdRefs?: unknown }
    if (!Array.isArray(body?.cdRefs)) {
      return NextResponse.json({ error: 'cdRefs invalide' }, { status: 400 })
    }
    // Entiers positifs tenant dans `int4`, chacun une fois (tout autre élément est écarté sans
    // erreur). Le set est de toute façon borné au périmètre du taxon par `${rangCol} = $2`.
    cdRefs = [...new Set(body.cdRefs.filter((n): n is number => Number.isInteger(n) && n > 0 && n <= CD_REF_MAX))]
  } catch {
    return NextResponse.json({ error: 'corps de requête invalide' }, { status: 400 })
  }

  try {
    const lbNom = await getTaxonLbNom(rang, cdRef)
    if (lbNom === null) {
      return emptyJournalier(enPreview)
    }
    const { whereCol, param } = perimetreSupra(rang, lbNom)

    const journalier = await fetchJournalierBySet(whereCol, param, cdRefs)
    return NextResponse.json({ journalier }, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
  } catch (error) {
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) return emptyJournalier(enPreview)
    console.error('Erreur API taxons/journalier (POST):', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
