// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook orchestrateur — charge en parallèle les routes API de la fiche taxon
 * supra (règne…famille). Story 9-7 (AC1).
 *
 * Généralisation de `useFicheEspeceData` (Epic 8) **sans le modifier** : fichier
 * séparé, non-régression maximale (archi §8.2). Diffèrences notables :
 *   - `/stats` retourne `{ kpi (nb_especes/nb_zones), pheno, annuel, anMois }`
 *   - `/especes` retourne `{ especes, statutsAgreges }` — alimente le bandeau
 *     statuts agrégé (toujours rendu, même en données limitées) et la table D2
 *     (Story 9-8).
 *   - **pas de fetch mailles ici** : la carte (`EspeceMap` en mode mailles)
 *     fetch son propre endpoint `/api/taxons/{rang}/{cdRef}/mailles`.
 *   - **pas de fetch observations** : aucune route `/api/taxons/.../observations`
 *     n'existe ; le fallback `<DonneesLimitees>` taxon affiche une liste vide.
 *
 * Comme `useFicheEspeceData` : **aucune écriture du store Zustand** (archi §8.1).
 */

import { useEffect, useState } from 'react'
import { DONNEES_LIMITEES_THRESHOLD } from './useFicheEspeceData'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type {
  TaxonStatsPayload,
  TaxonEspecesPayload,
  TaxonStatutsCubePayload,
  TaxonStructureCubePayload,
  TaxonJournalierPoint,
} from '@/types/fiche-taxon'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'
import { loadTaxonTerritoires } from '@/utils/csvLoader'
import { ronde1UrlsTaxon } from '@/lib/fiches/ronde1Urls'
import { useTrackFicheView } from './useTrackFicheView'
import { avecPreviewFetch } from '@/lib/previewFetch'

/**
 * Seuil « Données limitées » — réexporté de la constante Epic 8 pour garder une
 * source unique (UX §6.3, 2026-05-26).
 */
export { DONNEES_LIMITEES_THRESHOLD }

export interface FicheTaxonData {
  stats: TaxonStatsPayload | null
  especes: TaxonEspecesPayload | null
}

export interface FicheTaxonState {
  loading: boolean
  error: string | null
  data: FicheTaxonData
  donneesLimitees: boolean
  /**
   * Matière territoriale agrégée (story 15-9, UNION cross-VM 15-5) — chargée
   * UNE fois par taxon (jamais re-fetchée au filtre, A.7). `null` tant que non
   * chargée ; `{ rows: [] }` si route absente (D5/AC4) ; `{ rows: [], tooLarge,
   * count }` pour un taxon supra trop large (D5bis/AC4bis — Aves/règne sur
   * une base réelle). `useFicheDerivedData` en dérive le cross-filtering + `donneesLimitees`
   * dynamique. Ce hook reste store-agnostique (non-régression).
   */
  territoires: TerritoiresBreakdownPayload | null
  /** Cube statuts (16-2, lazy) — `null` tant que non chargé/demandé. Story 16-7. */
  cubeStatuts: TaxonStatutsCubePayload | null
  /** Cube structure + saisonnalité (16-3, lazy) — `null` tant que non chargé/demandé. Story 16-7. */
  cubeStructure: TaxonStructureCubePayload | null
  /** Journalier (16-1, lazy) — alimente `calendarObs`. `null` tant que non chargé/demandé. Story 16-7. */
  journalier: TaxonJournalierPoint[] | null
  /**
   * Chargement des cubes lazy (statuts/structure/journalier 16-2/16-3/16-1) en cours
   * (story 16-7, anti-saut C.4). `true` tant qu'au moins un cube demandé est in-flight.
   * Consommé par l'Explorable pour afficher un squelette de zone et NE composer
   * `statsOrder` (gates) qu'une seule fois le payload arrivé. `false` si aucun cube demandé.
   */
  cubeLoading: boolean
}

const INITIAL_DATA: FicheTaxonData = {
  stats: null,
  especes: null,
}

export interface UseFicheTaxonDataOptions {
  /** Déclenche le fetch lazy du cube statuts (16-2) — ssi une stat consommatrice est rendue (16-7). */
  loadStatuts?: boolean
  /** Déclenche le fetch lazy du cube structure (16-3) — ssi une stat consommatrice est rendue (16-7). */
  loadStructure?: boolean
  /** Déclenche le fetch lazy du journalier (16-1) — ssi `calendarObs` est rendu (16-7). */
  loadJournalier?: boolean
}

export function useFicheTaxonData(
  rang: TaxonRangSupra | null,
  cdRef: number | null,
  options: UseFicheTaxonDataOptions = {}
): FicheTaxonState {
  const [state, setState] = useState<FicheTaxonState>({
    loading: true,
    error: null,
    data: INITIAL_DATA,
    donneesLimitees: false,
    territoires: null,
    cubeStatuts: null,
    cubeStructure: null,
    journalier: null,
    cubeLoading: false,
  })

  // Analytics (story analytics-2, AC2) — émission UNIQUE par (rang, cd_ref). Miroir exact
  // du câblage de `useFicheEspeceData`. N'influe sur AUCUN état de ce hook.
  useTrackFicheView(rang, cdRef)

  useEffect(() => {
    if (rang === null || cdRef === null) {
      setState({ loading: false, error: null, data: INITIAL_DATA, donneesLimitees: false, territoires: null, cubeStatuts: null, cubeStructure: null, journalier: null, cubeLoading: false })
      return
    }

    const controller = new AbortController()
    const { signal } = controller

    setState({ loading: true, error: null, data: INITIAL_DATA, donneesLimitees: false, territoires: null, cubeStatuts: null, cubeStructure: null, journalier: null, cubeLoading: false })

    const run = async () => {
      try {
        // ⛔ Source UNIQUE d'URL (B7 / D7) : ces chemins sont aussi ceux que le Server
        // Component ANNONCE au navigateur avant même que ce hook n'existe. Un littéral
        // recopié ici ferait viser l'annonce à côté, et le navigateur téléchargerait
        // deux fois — sans que rien ne rougisse. Slash final → anti-308 (AC3/INV-C).
        const urls = ronde1UrlsTaxon(rang, cdRef)
        const [statsRes, especesRes, territoires] = await Promise.all([
          fetch(avecPreviewFetch(urls.stats), { signal }),
          fetch(avecPreviewFetch(urls.especes), { signal }),
          loadTaxonTerritoires(rang, cdRef, signal),
        ])

        if (!statsRes.ok) throw new Error(`stats HTTP ${statsRes.status}`)
        if (!especesRes.ok) throw new Error(`especes HTTP ${especesRes.status}`)

        const [stats, especes] = await Promise.all([
          statsRes.json() as Promise<TaxonStatsPayload>,
          especesRes.json() as Promise<TaxonEspecesPayload>,
        ])

        if (signal.aborted) return

        const nbObs = stats.kpi?.nb_obs ?? 0
        // Spread `...prev` : préserve les champs cube gérés par l'effet lazy dédié (16-7).
        setState((prev) => ({
          ...prev,
          loading: false,
          error: null,
          data: { stats, especes },
          donneesLimitees: nbObs < DONNEES_LIMITEES_THRESHOLD,
          territoires,
        }))
      } catch (err) {
        if (signal.aborted) return
        const name = (err as { name?: string } | null)?.name
        if (name === 'AbortError') return
        console.error('Erreur chargement fiche taxon:', err)
        setState((prev) => ({
          ...prev,
          loading: false,
          error: 'Erreur chargement fiche taxon',
          data: prev.data,
          donneesLimitees: prev.donneesLimitees,
          territoires: prev.territoires,
        }))
      }
    }

    run()
    return () => { controller.abort() }
  }, [rang, cdRef])

  // ─── Fetch LAZY des cubes (statuts 16-2 / structure 16-3 / journalier 16-1) — story 16-7 ───
  // Effet SÉPARÉ : ne fetch un cube QUE si une stat consommatrice est rendue (flags
  // `loadStatuts`/`loadStructure`/`loadJournalier` calculés par l'Explorable depuis le
  // catalogue résolu — A.10/AC10). Routes à fallback gracieux 42P01→cube vide.
  const { loadStatuts, loadStructure, loadJournalier } = options
  useEffect(() => {
    if (rang === null || cdRef === null) {
      setState((prev) => ({ ...prev, cubeStatuts: null, cubeStructure: null, journalier: null, cubeLoading: false }))
      return
    }
    const want = !!(loadStatuts || loadStructure || loadJournalier)
    if (!want) {
      setState((prev) => ({ ...prev, cubeStatuts: null, cubeStructure: null, journalier: null, cubeLoading: false }))
      return
    }

    const controller = new AbortController()
    const { signal } = controller
    const base = `/api/taxons/${rang}/${cdRef}`
    setState((prev) => ({ ...prev, cubeLoading: true }))

    const fetchJson = async <T,>(url: string): Promise<T | null> => {
      const res = await fetch(avecPreviewFetch(url), { signal })
      if (!res.ok) throw new Error(`${url} HTTP ${res.status}`)
      return (await res.json()) as T
    }

    const run = async () => {
      try {
        // Slash final → anti-308 (trailingSlash, AC3/INV-C).
        const [cubeStatuts, cubeStructure, journalierPayload] = await Promise.all([
          loadStatuts ? fetchJson<TaxonStatutsCubePayload>(`${base}/statuts/`) : Promise.resolve(null),
          loadStructure ? fetchJson<TaxonStructureCubePayload>(`${base}/structure/`) : Promise.resolve(null),
          loadJournalier ? fetchJson<{ journalier: TaxonJournalierPoint[] }>(`${base}/journalier/`) : Promise.resolve(null),
        ])
        if (signal.aborted) return
        setState((prev) => ({
          ...prev,
          cubeStatuts,
          cubeStructure,
          journalier: journalierPayload?.journalier ?? null,
          cubeLoading: false,
        }))
      } catch (err) {
        if (signal.aborted) return
        const name = (err as { name?: string } | null)?.name
        if (name === 'AbortError') return
        console.error('Erreur chargement cubes fiche taxon:', err)
        setState((prev) => ({ ...prev, cubeStatuts: null, cubeStructure: null, journalier: null, cubeLoading: false }))
      }
    }
    run()
    return () => { controller.abort() }
  }, [rang, cdRef, loadStatuts, loadStructure, loadJournalier])

  return state
}
