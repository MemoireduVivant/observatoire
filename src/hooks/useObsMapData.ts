// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { useEffect, useState } from 'react'
import type { RawGeoJSON } from '@/components/ObsMapLayers'
import type { DegradeTerritoire } from '@/lib/territoireVolumeCore'
import { normaliseDegrade } from '@/lib/territoireVolumeCore'
import { loadTerritoirePoints } from '@/utils/csvLoader'

/**
 * Hook fetch ObsMap : charge `/api/territoires/points` quand le territoire change.
 * Retourne rawPoints, isFetching, isTruncated, degrade. Extrait de ObsMap.tsx (R3-bis Phase D).
 *
 * ⚠️ `enabled` (story B12b) met le hook EN VEILLE : aucun fetch, et c'est ce qui rend l'AC05
 * mesurable au réseau plutôt qu'au rendu. Défaut `true` ⇒ tout appelant historique est inchangé.
 *
 * ⚠️ `degrade` (story A5) est DISTINCT d'`isTruncated` : la troncature sert 25 000 points sur
 * davantage, le dégradé n'en sert AUCUN et dit pourquoi. Les confondre remettrait une carte
 * vide sans explication, c'est-à-dire le symptôme que la story a corrigé.
 */
export function useObsMapData(type: string, code: string, enabled = true) {
  const [isFetching, setIsFetching] = useState(true)
  const [rawPoints, setRawPoints] = useState<RawGeoJSON | null>(null)
  const [isTruncated, setIsTruncated] = useState(false)
  const [degrade, setDegrade] = useState<DegradeTerritoire | null>(null)

  useEffect(() => {
    // ⛔ **`enabled` est un gate de CHARGEMENT, pas d'affichage — et c'est la raison d'être de
    // la story B12b.** Sur un territoire dont le défaut est la répartition, cette route n'est
    // PAS appelée au premier affichage : **zéro requête**, pas « une requête rapide ».
    // Inverser un défaut ne déplace pas un coût, il **supprime un appel** — et celui-ci pesait
    // 6 813 Ko pour dessiner 12,4 % des observations.
    //
    // ⚠️ `isFetching` repasse à `false` en veille, sinon la carte afficherait son voile de
    // chargement pour toujours sur le mode qui ne charge rien ici.
    //
    // ⛔ **`rawPoints` est aussi remis à `null`, et ça n'allait pas de soi.** La première version
    // ne touchait qu'`isFetching` : en veille, les points du dernier chargement restaient en
    // mémoire, `filteredPoints` (dérivé dans `ObsMap`) restait donc non vide, et l'effet qui
    // recadre la carte sur leur emprise (`[filteredPoints, isMapReady, type]`, non gaté sur le
    // mode) continuait de tourner à chaque changement de filtre — la carte de mailles sautait
    // vers l'emprise de points invisibles, et les marqueurs de cluster (DOM, hors couche
    // MapLibre) restaient peints par-dessus le choroplèthe. Revue adverse du 2026-09-16.
    if (!enabled) {
      setIsFetching(false)
      setRawPoints(null)
      setIsTruncated(false)
      setDegrade(null)
      return
    }
    const controller = new AbortController()
    setIsFetching(true)
    setRawPoints(null)
    setIsTruncated(false)
    setDegrade(null)
    loadTerritoirePoints<RawGeoJSON>(type, code, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        // Validation contour : payload doit avoir un tableau features (sinon = JSON d'erreur ou réponse malformée)
        if (!data || !Array.isArray(data.features)) {
          throw new Error('payload invalide : features manquant')
        }
        setRawPoints(data)
        setIsTruncated(Boolean(data?.meta?.truncated))
        // ⚠️ NORMALISÉ, jamais recopié verbatim : l'encart de la carte n'est sous aucun
        // `DashboardErrorBoundary`, un marqueur incomplet y ferait tomber la page. Voir
        // `normaliseDegrade`.
        setDegrade(normaliseDegrade(data?.meta?.degrade))
        setIsFetching(false)
      })
      .catch(err => {
        if (err?.name === 'AbortError') return
        console.error('Erreur chargement points:', err)
        if (!controller.signal.aborted) setIsFetching(false)
      })
    return () => { controller.abort() }
  }, [code, type, enabled])

  return { rawPoints, isFetching, isTruncated, degrade }
}
