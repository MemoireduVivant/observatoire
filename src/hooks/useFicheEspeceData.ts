// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook orchestrateur — charge en parallèle les routes API de la fiche espèce.
 *
 * Story 8-1 (squelette identite + stats placeholder), enrichi Story 8-6 :
 *   - `/stats` retourne désormais `{ kpi, pheno, annuel, anMois }`
 *   - drapeau `donneesLimitees` (UX §6.3) posé quand `kpi.nb_obs < 5`
 *   - fetch conditionnel `/observations?limit=5` quand le drapeau est levé
 *
 * Différence majeure vs `useTerritoireData` : aucune écriture dans le store
 * Zustand global — la fiche espèce est un contexte de lecture isolé.
 */

import { useEffect, useState } from 'react'
import type {
  EspeceIdentitePayload,
  EspeceStatsPayload,
  EspeceObservationsPayload,
  EspeceJournalierPoint,
} from '@/types/fiche-espece'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'
import { loadEspeceTerritoires } from '@/utils/csvLoader'
import { ronde1UrlsEspece } from '@/lib/fiches/ronde1Urls'
import { DONNEES_LIMITEES_THRESHOLD } from '@/lib/ficheThresholds'
import { useTrackFicheView } from './useTrackFicheView'
import { avecPreviewFetch } from '@/lib/previewFetch'

/**
 * Seuil "Données limitées" — réexporté depuis `@/lib/ficheThresholds` (source
 * unique partagée client + serveur). Conservé en export ici pour rétro-compat
 * des imports existants (hooks, composants, tests).
 */
export { DONNEES_LIMITEES_THRESHOLD }

export interface FicheEspeceData {
  identite: EspeceIdentitePayload | null
  stats: EspeceStatsPayload | null
  observations: EspeceObservationsPayload | null
}

export interface FicheEspeceState {
  loading: boolean
  error: string | null
  data: FicheEspeceData
  donneesLimitees: boolean
  /**
   * Matière territoriale agrégée (story 15-9, UNION cross-VM 15-5) — chargée
   * UNE fois par `cd_ref` (jamais re-fetchée au changement de filtre, A.7). `null`
   * tant que non chargée ; `{ rows: [] }` si route absente (D5/AC4) ; `tooLarge`
   * si taxon trop large (D5bis/AC4bis — non applicable côté espèce mais shape
   * partagée). Le cross-filtering + `donneesLimitees` DYNAMIQUE en dérivent via
   * `useFicheDerivedData` (15-9). Ce hook reste store-agnostique (non-régression).
   */
  territoires: TerritoiresBreakdownPayload | null
  /** Journalier (16-1, lazy) — alimente `calendarObs` espèce (story 16-7). `null` tant
   * que non chargé/demandé. Fetché ssi `loadJournalier` (calendarObs rendu). */
  journalier: EspeceJournalierPoint[] | null
}

const INITIAL_DATA: FicheEspeceData = {
  identite: null,
  stats: null,
  observations: null,
}

export interface UseFicheEspeceDataOptions {
  /** Déclenche le fetch lazy du journalier (16-1) — ssi `calendarObs` est rendu (story 16-7). */
  loadJournalier?: boolean
}

export function useFicheEspeceData(
  cdRef: number | null,
  options: UseFicheEspeceDataOptions = {}
): FicheEspeceState {
  const [state, setState] = useState<FicheEspeceState>({
    loading: true,
    error: null,
    data: INITIAL_DATA,
    donneesLimitees: false,
    territoires: null,
    journalier: null,
  })

  // Analytics (story analytics-2, AC2) — émission UNIQUE par cd_ref. Effet de bord
  // fire-and-forget, indépendant du chargement : une fiche ouverte est une fiche vue,
  // qu'elle ait des données ou non. N'influe sur AUCUN état de ce hook.
  useTrackFicheView('espece', cdRef)

  useEffect(() => {
    if (cdRef === null) {
      setState({ loading: false, error: null, data: INITIAL_DATA, donneesLimitees: false, territoires: null, journalier: null })
      return
    }

    const controller = new AbortController()
    const { signal } = controller

    setState({ loading: true, error: null, data: INITIAL_DATA, donneesLimitees: false, territoires: null, journalier: null })

    const run = async () => {
      try {
        // ⛔ Source UNIQUE d'URL (B7 / D7) : ces chemins sont aussi ceux que le Server
        // Component ANNONCE au navigateur avant même que ce hook n'existe. Un littéral
        // recopié ici ferait viser l'annonce à côté, et le navigateur téléchargerait
        // deux fois — sans que rien ne rougisse.
        // Slash final avant le `?` : `trailingSlash: true` (next.config.js) redirige
        // sinon `/stats` → `/stats/` en 308 sur CHAQUE appel (anti-308, AC3/INV-C).
        const urls = ronde1UrlsEspece(cdRef)
        const [identiteRes, statsRes, territoires] = await Promise.all([
          fetch(avecPreviewFetch(urls.identite), { signal }),
          fetch(avecPreviewFetch(urls.stats), { signal }),
          loadEspeceTerritoires(cdRef, signal),
        ])

        if (!identiteRes.ok) throw new Error(`identite HTTP ${identiteRes.status}`)
        if (!statsRes.ok) throw new Error(`stats HTTP ${statsRes.status}`)

        const [identite, stats] = await Promise.all([
          identiteRes.json() as Promise<EspeceIdentitePayload>,
          statsRes.json() as Promise<EspeceStatsPayload>,
        ])

        if (signal.aborted) return

        const nbObs = stats.kpi?.nb_obs ?? 0
        const isLimitee = nbObs < DONNEES_LIMITEES_THRESHOLD

        if (isLimitee) {
          const obsRes = await fetch(
            avecPreviewFetch(`/api/especes/${cdRef}/observations/?limit=${DONNEES_LIMITEES_THRESHOLD}`),
            { signal }
          )
          if (!obsRes.ok) throw new Error(`observations HTTP ${obsRes.status}`)
          const observations = (await obsRes.json()) as EspeceObservationsPayload

          if (signal.aborted) return
          // Spread `...prev` : préserve `journalier` géré par l'effet lazy dédié (16-7).
          setState((prev) => ({
            ...prev,
            loading: false,
            error: null,
            data: { identite, stats, observations },
            donneesLimitees: true,
            territoires,
          }))
          return
        }

        setState((prev) => ({
          ...prev,
          loading: false,
          error: null,
          data: { identite, stats, observations: null },
          donneesLimitees: false,
          territoires,
        }))
      } catch (err) {
        if (signal.aborted) return
        const name = (err as { name?: string } | null)?.name
        if (name === 'AbortError') return
        console.error('Erreur chargement fiche espèce:', err)
        setState((prev) => ({
          ...prev,
          loading: false,
          error: 'Erreur chargement fiche espèce',
          data: prev.data,
          donneesLimitees: prev.donneesLimitees,
          territoires: prev.territoires,
        }))
      }
    }

    run()
    return () => { controller.abort() }
  }, [cdRef])

  // ─── Fetch LAZY du journalier (16-1) pour `calendarObs` — story 16-7 ───
  // Effet séparé : fetch `/journalier/` UNIQUEMENT si la stat `calendarObs` est rendue
  // (`loadJournalier`, calculé par l'Explorable depuis le catalogue résolu).
  // Route à fallback gracieux 42P01→`{ journalier: [] }` (200) → jamais bloquant.
  const { loadJournalier } = options
  useEffect(() => {
    if (cdRef === null || !loadJournalier) {
      setState((prev) => ({ ...prev, journalier: null }))
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    const run = async () => {
      try {
        const res = await fetch(avecPreviewFetch(`/api/especes/${cdRef}/journalier/`), { signal })
        if (!res.ok) throw new Error(`journalier HTTP ${res.status}`)
        const payload = (await res.json()) as { journalier: EspeceJournalierPoint[] }
        if (signal.aborted) return
        setState((prev) => ({ ...prev, journalier: payload.journalier ?? [] }))
      } catch (err) {
        if (signal.aborted) return
        const name = (err as { name?: string } | null)?.name
        if (name === 'AbortError') return
        console.error('Erreur chargement journalier fiche espèce:', err)
        setState((prev) => ({ ...prev, journalier: null }))
      }
    }
    run()
    return () => { controller.abort() }
  }, [cdRef, loadJournalier])

  return state
}
