// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook re-fetch GeoJSON debouncé pour la carte d'occurrence fiche (story 17-6).
 *
 * Architecture (A7 / AC-CARTE.1/2/7) :
 *   - **Debounce 300 ms** : N changements rapides → 1 seul fetch (le dernier état).
 *     Timer nettoyé au unmount ET à chaque nouveau changement.
 *   - **AbortController dédié** : recréé à chaque déclenchement effectif ; `abort()`
 *     du précédent avant d'en créer un neuf → seul le dernier fetch résout la carte
 *     (pas de réponse périmée gagnant la course).
 *   - **Hors `Promise.all` identité** : ce hook est event-driven (réagit aux filtres)
 *     vs `useFicheEspeceData`/`useFicheTaxonData` (mount-once). Ne JAMAIS brancher ici.
 *   - Aucun `useAppStore`/`setFilter` (isolation AD1/CS4 — AC-CARTE.7).
 *
 * Référence étendue : `useObsMapData.ts` (AbortController sur dépendances) +
 * debounce + sérialisation filtres (T1 `geoFilterParams.ts`).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { serializeGeoFilters } from '@/lib/fiches/geoFilterParams'
import type { FicheFilterState } from '@/lib/fiches/types'
import { avecPreviewFetch } from '@/lib/previewFetch'

const DEBOUNCE_MS = 300

export interface FicheMaillesGeojson {
  type: 'FeatureCollection'
  features: unknown[]
  /**
   * ⚠️ `degrade` (story B12b) : le marqueur d'état dégradé HONNÊTE que la route territoire pose
   * quand sa ceinture a coupé la requête. Sans lui, une coupure rendrait une carte **vide et
   * muette** — c'est-à-dire précisément le symptôme qu'A5 existe pour supprimer, réintroduit par
   * la porte de la seconde route. Le champ est optionnel : aucune route de fiche ne l'émet.
   * ⚠️ `nb_non_ponctuelles` (story `backlog-sensibilite-5a`) : les observations diffusées qui ne
   * se dessinent pas, servies par les routes de points ; transmis tel quel avec `geojson`, dit par
   * `CompteurDiffusionCarte` (story 7).
   * ⚠️ `nb_non_representees` (story `backlog-sensibilite-5b`) : sur la carte de mailles du
   * territoire, les observations diffusées à une maille plus large que la grille servie, qui
   * n'entrent dans aucune cellule ; absent si le compteur n'a pas tourné. Dit par `CompteurDiffusionCarte` (story 7).
   */
  meta?: {
    truncated?: boolean
    returned?: number
    limit?: number
    degrade?: unknown
    nb_non_ponctuelles?: number
    nb_non_representees?: number
  }
}

export interface UseFicheMaillesDataResult {
  geojson: FicheMaillesGeojson | null
  isFetching: boolean
  truncated: boolean
}

interface Options {
  /** Endpoint complet, e.g. `/api/especes/67890/mailles` ou `/api/taxons/classe/123/points`. */
  endpoint: string
  /** Filtres actifs (depuis `useFicheFilters().filters`). */
  filters: FicheFilterState
  /** `false` = hook en veille, aucun fetch (ex. mode inactif). Défaut `true`. */
  enabled?: boolean
  /**
   * Story 18-37 — set de `cd_ref` filtrés (option B spike, intersection LR/statut côté client).
   * Canal ADDITIONNEL à `serializeGeoFilters` — ne remplace PAS le temporel. `null`/absent ⇒
   * aucun param `cd_refs` dans l'URL (byte-identique 17-6). `[]` ⇒ `cd_refs=` vide ⇒ carte vide.
   * Jamais passé pour la fiche espèce (une seule espèce — sans objet).
   */
  cdRefs?: number[] | null
}

/**
 * **Le CŒUR du chargement GeoJSON debouncé**, partagé par les deux mondes depuis
 * `backlog-perf-carte-mailles-territoire` (B12b).
 *
 * ⛔ **Il prend une CHAÎNE de requête déjà sérialisée, jamais un état de filtres.** C'est ce qui
 * lui permet de servir la fiche (dont les filtres sont un `FicheFilterState`) **et** le territoire
 * (dont les filtres vivent dans le store Zustand global, sous une tout autre forme) sans qu'aucun
 * des deux n'ait à connaître l'autre. Un hook qui accepterait les deux formes serait deux hooks
 * dans un seul corps, et ils divergeraient au premier correctif — c'est le fork de la couche
 * menu/export de carte que le dépôt a déjà payé une fois.
 *
 * ⚠️ **La dépendance est la CHAÎNE, et c'est plus sûr qu'un objet** : une référence d'objet
 * instable relancerait un fetch à chaque rendu du parent, sans qu'aucun filtre n'ait changé. Le
 * même raisonnement a déjà servi dans `EspeceMap` (`cleFiltres`, le ré-armement du bouton refusé).
 */
export function useGeoJsonDebounce({
  endpoint,
  queryString,
  enabled = true,
}: {
  endpoint: string
  /** Query déjà sérialisée, **sans** le `?` — chaîne vide si aucun filtre. */
  queryString: string
  enabled?: boolean
}): UseFicheMaillesDataResult {
  const [geojson, setGeojson] = useState<FicheMaillesGeojson | null>(null)
  const [isFetching, setIsFetching] = useState(false)
  const [truncated, setTruncated] = useState(false)

  // Ref vers l'AbortController en cours → abort() avant chaque nouveau fetch.
  const controllerRef = useRef<AbortController | null>(null)
  // Ref pour le timer de debounce.
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!enabled) {
      setIsFetching(false)
      // ⛔ **La troncature appartient à une RÉPONSE, pas au hook** (correctif de revue adverse
      // B10, 2026-09-15). Sans ce reset, `truncated` survivait à la mise en veille, si bien
      // qu'un second chargement également tronqué rendait `true` → `true` : React bailout, la
      // dépendance de l'effet de repli d'`EspeceMap` ne bougeait pas, et ce repli ne se
      // redéclenchait PAS. Depuis que B10 ré-arme le bouton au changement de filtre (AC06-bis),
      // ce chemin est devenu ATTEIGNABLE : le visiteur suivait « restreignez la période » à la
      // lettre, revenait aux observations détaillées, et obtenait une carte tronquée à 25 000
      // points présentée comme complète — sans bascule, sans toast, sans message. C'est le
      // mensonge d'interface exact que B10 existe pour retirer, et il était PIRE qu'avant elle
      // (cet état était alors inatteignable, le bouton restant refusé toute la visite).
      // ⚠️ Verrou : `EspeceMap.test.tsx` « une période encore trop large RE-déclenche le repli ».
      setTruncated(false)
      return
    }

    // Nettoyer le timer précédent.
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current)
    }

    debounceRef.current = setTimeout(() => {
      // Aborter la requête in-flight précédente.
      controllerRef.current?.abort()
      const controller = new AbortController()
      controllerRef.current = controller

      const url = queryString ? `${endpoint}?${queryString}` : endpoint

      setIsFetching(true)

      fetch(avecPreviewFetch(url), { signal: controller.signal })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          return res.json() as Promise<FicheMaillesGeojson>
        })
        .then((data) => {
          if (controller.signal.aborted) return
          if (!data || !Array.isArray(data.features)) {
            setGeojson({ type: 'FeatureCollection', features: [] })
            setTruncated(false)
          } else {
            setGeojson(data)
            setTruncated(Boolean(data.meta?.truncated))
          }
          setIsFetching(false)
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return
          if ((err as { name?: string })?.name === 'AbortError') return
          console.error('[useFicheMaillesData] fetch error:', err)
          // Dégradé gracieux : état vide propre, pas de crash.
          setGeojson({ type: 'FeatureCollection', features: [] })
          setTruncated(false)
          setIsFetching(false)
        })
    }, DEBOUNCE_MS)

    return () => {
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current)
        debounceRef.current = null
      }
    }
  }, [enabled, endpoint, queryString])

  // Abort au unmount.
  useEffect(() => {
    return () => {
      controllerRef.current?.abort()
    }
  }, [])

  return { geojson, isFetching, truncated }
}

/**
 * L'adaptateur **FICHE** : sérialise un `FicheFilterState` (plus le canal `cd_refs` de 18-37) et
 * délègue à {@link useGeoJsonDebounce}.
 *
 * ⛔ **Un adaptateur, pas une seconde implémentation** : tout ce qui est délicat — le debounce,
 * l'`AbortController`, le reset de `truncated` à la mise en veille, le dégradé gracieux — vit
 * dans le cœur, et donc à un seul endroit pour les deux mondes.
 */
export function useFicheMaillesData({
  endpoint,
  filters,
  enabled = true,
  cdRefs = null,
}: Options): UseFicheMaillesDataResult {
  const queryString = useMemo(() => {
    const params = serializeGeoFilters(filters)
    // Story 18-37 — canal additionnel cd_refs (ne modifie PAS serializeGeoFilters).
    if (cdRefs !== null && cdRefs !== undefined) {
      params.set('cd_refs', cdRefs.join(','))
    }
    return params.toString()
  }, [filters, cdRefs])

  return useGeoJsonDebounce({ endpoint, queryString, enabled })
}
