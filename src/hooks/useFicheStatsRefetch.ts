// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook re-fetch STATS debouncé pour les surfaces lourdes d'une fiche dégradée
 * (Epic 17, story 17-7 — Option C, re-fetch serveur paramétré).
 *
 * Réplique le patron de `useFicheMaillesData` (17-6) sur les surfaces stats (KPI,
 * annuel, richesse, phéno, listes rouges, réglementaire). Activé UNIQUEMENT en mode
 * DÉGRADÉ + FILTRÉ (`enabled`, AC-7.1) : un gros taxon (`donneesVolumineuses`) /
 * une espèce très commune (`derived.tooLarge`) dont les surfaces lourdes ne peuvent
 * PAS être re-dérivées client (matière grain-ligne non chargée) re-fetche l'agrégat
 * DÉJÀ FILTRÉ côté serveur — jamais de grain transféré au client.
 *
 * Architecture (AC-7.2/7.3/7.8) :
 *   - **Debounce 300 ms** : N changements rapides → 1 seul fetch (le dernier état).
 *     Timer nettoyé au unmount ET à chaque nouveau changement.
 *   - **AbortController dédié** : recréé à chaque déclenchement ; `abort()` du précédent
 *     → seule la DERNIÈRE requête peint les surfaces (pas de réponse périmée gagnante).
 *   - **Hors `Promise.all` identité** : event-driven (réagit aux filtres), JAMAIS branché
 *     dans `useFicheEspeceData`/`useFicheTaxonData` (mount-once). Aucun `useAppStore`/
 *     `setFilter` (isolation AD1/CS4 — AC-7.8).
 *   - **Dégradé gracieux** (AC-7.9) : `42P01`/erreur réseau → état vide propre, pas de crash.
 *
 * `enabled=false` (sous le seuil OU aucun filtre actif) ⇒ le hook se met en veille,
 * abort + reset à `null` : les surfaces retombent sur le payload de montage (totaux /
 * re-dérivation client 17-1/2/3) — comportement byte-identique (AC-7.1).
 */
import { useEffect, useRef, useState } from 'react'
import { serializeStatsFilters, type LieuSelection } from '@/lib/fiches/geoFilterParams'
import type { FicheFilterState } from '@/lib/fiches/types'
import type { TaxonStatutsCubePayload } from '@/types/fiche-taxon'
import { avecPreviewFetch } from '@/lib/previewFetch'

const DEBOUNCE_MS = 300

export interface UseFicheStatsRefetchResult<TStats> {
  /** Payload `/stats` re-fetché filtré (KPI/annuel/pheno/anMois) — `null` en veille / avant 1ᵉʳ fetch. */
  stats: TStats | null
  /** Cube `/statuts` re-fetché filtré (listes rouges + réglementaire) — `null` si pas d'`endpointStatuts`. */
  statutsCube: TaxonStatutsCubePayload | null
  /** `true` pendant un fetch en vol (UX désaturation/optimistic côté binding). */
  isFetching: boolean
}

interface Options {
  /** Endpoint `/stats` (ex. `/api/taxons/classe/123/stats`). */
  endpointStats: string
  /** Endpoint `/statuts` (taxon supra only) — absent côté espèce. */
  endpointStatuts?: string
  /** Filtres actifs (depuis `useFicheFilters().filters`). */
  filters: FicheFilterState
  /**
   * Lieu(x) RÉSOLU(S) (`{ type, codes }`, `resolveStatsLieu`) depuis l'axe `geographic`, le type
   * de l'état et `availableTerritoires` — `null` ⇒ source `observatoire_commune`. Résolu côté
   * composant (D-STATS.1). Plusieurs lieux d'un type : story `backlog-filtres-especes-8`.
   */
  lieu: LieuSelection | null
  /**
   * `true` ⇒ mode dégradé + ≥1 filtre utilisateur actif (le composant croise
   * `donneesVolumineuses`/`derived.tooLarge` ET `!isFicheFilterUserEmpty`). `false` ⇒
   * veille (abort + reset null) → surfaces sur le payload de montage (AC-7.1).
   */
  enabled: boolean
}

export function useFicheStatsRefetch<TStats>({
  endpointStats,
  endpointStatuts,
  filters,
  lieu,
  enabled,
}: Options): UseFicheStatsRefetchResult<TStats> {
  const [stats, setStats] = useState<TStats | null>(null)
  const [statutsCube, setStatutsCube] = useState<TaxonStatutsCubePayload | null>(null)
  const [isFetching, setIsFetching] = useState(false)

  // AbortController en cours → abort() avant chaque nouveau fetch.
  const controllerRef = useRef<AbortController | null>(null)
  // Timer de debounce.
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Clé stable (string) du lieu — évite de déclencher l'effet sur chaque render quand
  // `resolveStatsLieu` retourne un nouvel objet avec les mêmes valeurs (AC-7.2/7.3 : le
  // debounce doit s'armer sur un VRAI changement de lieu, pas sur un nouveau `{}` référence).
  const lieuKey = lieu ? `${lieu.type}:${lieu.codes.join(',')}` : null

  useEffect(() => {
    // Veille : aucun fetch, abort l'en-vol, reset à null (surfaces → totaux de montage).
    if (!enabled) {
      controllerRef.current?.abort()
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current)
        debounceRef.current = null
      }
      setIsFetching(false)
      setStats(null)
      setStatutsCube(null)
      return
    }

    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current)
    }

    debounceRef.current = setTimeout(() => {
      controllerRef.current?.abort()
      const controller = new AbortController()
      controllerRef.current = controller

      // `currentYear` injecté ici (edge React) : l'exclusion de l'année en cours part en borne (D5).
      const qs = serializeStatsFilters(filters, lieu, new Date().getFullYear()).toString()
      const statsUrl = qs ? `${endpointStats}?${qs}` : endpointStats

      setIsFetching(true)

      const fetchStats = fetch(avecPreviewFetch(statsUrl), { signal: controller.signal }).then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<TStats>
      })

      const fetchStatuts = endpointStatuts
        ? fetch(avecPreviewFetch(qs ? `${endpointStatuts}?${qs}` : endpointStatuts), {
            signal: controller.signal,
          }).then(
            (res) => (res.ok ? (res.json() as Promise<TaxonStatutsCubePayload>) : { especes: [] }),
          )
        : Promise.resolve<TaxonStatutsCubePayload | null>(null)

      Promise.all([fetchStats, fetchStatuts])
        .then(([statsData, statutsData]) => {
          if (controller.signal.aborted) return
          setStats(statsData ?? null)
          setStatutsCube(statutsData ?? null)
          setIsFetching(false)
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return
          if ((err as { name?: string })?.name === 'AbortError') return
          console.error('[useFicheStatsRefetch] fetch error:', err)
          // Dégradé gracieux (AC-7.9) : état vide propre, pas de crash.
          setStats(null)
          setStatutsCube(endpointStatuts ? { especes: [] } : null)
          setIsFetching(false)
        })
    }, DEBOUNCE_MS)

    return () => {
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current)
        debounceRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, endpointStats, endpointStatuts, filters, lieuKey])

  // Abort au unmount.
  useEffect(() => {
    return () => {
      controllerRef.current?.abort()
    }
  }, [])

  return { stats, statutsCube, isFetching }
}
