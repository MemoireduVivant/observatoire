// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — observations brutes d'une espèce (fallback "Données limitées").
 *
 * Story 8-6 AC2 (UX §6.3). Pour les espèces avec moins de 5 observations en
 * base, on remplace les graphiques par la liste tabulaire des observations
 * individuelles : un graphique sur 2 points serait trompeur.
 *
 * Source : la couche de diffusion, par l'accesseur `lectureObservations.ts` (story
 * `backlog-sensibilite-5a`), plus la source. Une observation `non_diffuse` n'y est pas ;
 * une observation diffusée hors du grain `precis` est listée par sa date seule (la route ne sert
 * aucun champ qui localise). Double jointure `taxref → taxref.cd_ref` pour couvrir les synonymes
 * (docs/sql-geonature.md).
 *
 * Anonymisation par défaut : `observateur = 'Anonyme'`. Si la politique de
 * données du producteur l'autorise, on remontera `s.observateurs`
 * réel en clair ; pour l'instant on n'expose pas de nom personnel.
 *
 * TODO confirmer la politique observateurs : RGPD + accord du
 * producteur de données requis avant d'exposer les noms en clair.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { CACHE_AGGREGATES_LIMITE, entetesSelonPreview } from '@/lib/cacheHeaders'
import { getPerimetreRegnes } from '@/lib/perimetreRegnes'
import { getPerimetrePrevisualise, requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { parseCdRef } from '@/lib/validateCdRef'
import { toNumber } from '@/lib/taxonStatsQueries'
import { resolveGroupeEspece } from '@/lib/fiches/groupeEspece'
import { lireSousEspeces } from '@/lib/fiches/perimetreEspece'
import { DONNEES_LIMITEES_THRESHOLD } from '@/lib/ficheThresholds'
import { interrogerCouche, sqlGardeDonneesLimitees, sqlObservationsTaxon } from '@/lib/sensibilite/lectureObservations'
import { reponseCoucheIndisponible } from '@/lib/sensibilite/reponseCoucheIndisponible'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'fine' }

const DEFAULT_LIMIT = 5
const MIN_LIMIT = 1
const MAX_LIMIT = 20

interface RouteContext {
  params: Promise<{ cd_ref: string }>
}

interface NbObsRow {
  n: string | number | null
}

interface ObservationRow {
  an: number | null
  mois: number | null
  jour: number | null
  date_iso: string | null
}

function parseLimit(raw: string | null): number {
  if (raw === null) return DEFAULT_LIMIT
  const n = Number(raw)
  if (!Number.isFinite(n) || !Number.isInteger(n)) return DEFAULT_LIMIT
  if (n < MIN_LIMIT) return MIN_LIMIT
  if (n > MAX_LIMIT) return MAX_LIMIT
  return n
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

  const url = new URL(request.url)
  const limit = parseLimit(url.searchParams.get('limit'))

  try {
    // Story `backlog-fiche-espece-perimetre-sous-especes` (D3), `sse=1` : la garde ET la liste portent
    // sur le GROUPE (espèce + sous-espèces). Une espèce sous le seuil dont une sous-espèce est
    // documentée sort du repli en mode groupe (AC12) : c'est cette garde qui le permet côté serveur.
    const groupe = await resolveGroupeEspece(cdRef, lireSousEspeces(url.searchParams))
    // Périmètre taxonomique du tenant (story backlog-perimetre-regnes-admin) : une espèce
    // hors périmètre ne rend plus d'observations, même par URL directe. La garde le porte aussi.
    const perimetre = await getPerimetreRegnes(await getPerimetrePrevisualise())
    const predicat = { kind: 'espece', groupe } as const
    // Garde `nb_obs` côté serveur — défense en profondeur (deferred 8-6 W1).
    // Cette route ne sert que le fallback UX « données limitées » : le hook
    // `useFicheEspeceData` ne l'appelle QUE quand `nb_obs < DONNEES_LIMITEES_THRESHOLD`.
    // Un appel direct (hors hook) pour un taxon bien couvert ne doit donc pas
    // exposer la liste d'observations brutes.
    // Story `backlog-sensibilite-5a` (B5) : la garde compte sur la COUCHE, au périmètre de la
    // liste, jusqu'au seuil seulement. Elle lisait `SUM(nb_obs)` sur `observatoire_commune`, une
    // somme qui franchit les frontières de zone et que la dilution gonfle ; la route ne dépend
    // plus d'aucune VM et compte ce qu'elle liste.
    const garde = sqlGardeDonneesLimitees({ predicat, perimetre, seuil: DONNEES_LIMITEES_THRESHOLD })
    const nbObsResult = await interrogerCouche(() => pool.query<NbObsRow>(garde.sql, garde.params))
    const nbObs = toNumber(nbObsResult.rows[0]?.n)

    if (nbObs >= DONNEES_LIMITEES_THRESHOLD) {
      // Réponse vide cadrée : même forme de payload (`{ observations: [] }`),
      // 200 — pas une erreur. Court-circuite la lecture de la liste.
      return NextResponse.json(
        { observations: [] },
        { headers: entetesSelonPreview(CACHE_AGGREGATES_LIMITE, enPreview) }
      )
    }

    // Double jointure synonymes dans l'accesseur : `t.cd_nom = o.cd_nom` résout le cd_nom saisi
    // (peut être un synonyme), `tref.cd_nom = t.cd_ref` remonte au taxon de référence.
    const liste = sqlObservationsTaxon({ predicat, perimetre, limite: limit })
    const result = await interrogerCouche(() => pool.query<ObservationRow>(liste.sql, liste.params))

    // `rang` : place dans l'ordre servi, clé d'affichage. Jamais l'identifiant de l'observation.
    const observations = result.rows.map((row, i) => ({
      rang: i + 1,
      date: row.date_iso,
      an: row.an,
      mois: row.mois,
      jour: row.jour,
      observateur: 'Anonyme' as const,
    }))

    return NextResponse.json(
      { observations },
      { headers: entetesSelonPreview(CACHE_AGGREGATES_LIMITE, enPreview) }
    )
  } catch (error) {
    const indisponible = reponseCoucheIndisponible(error, 'especes/observations')
    if (indisponible) return indisponible
    console.error('Erreur API especes/observations:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
