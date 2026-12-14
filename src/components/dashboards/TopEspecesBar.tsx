// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useState, useMemo } from 'react'
import { useAppStore } from '../../store/useAppStore'
import TopEspecesBarPresentation, { type TopEspeceBar } from './presentation/TopEspecesBarPresentation'
import { barresTopEspeces, buildTopEspecesData, type TopSpeciesItem } from '@/lib/charts/construire/topEspeces'

// Le constructeur vit dans `src/lib/charts/construire/topEspeces.ts` (story backlog-vue-tableau-4,
// D4-1) : la Vue tableau l'appelle aussi. Réexporté pour ses lecteurs historiques.
export { buildTopEspecesData }

interface TopEspecesBarProps {
  codeZone: string
}

/**
 * Wrapper TERRITOIRE store-couplé (story 18-56, T1) — conserve `useAppStore` + `buildTopEspecesData`
 * (highlight-filter `selectedEspece` exclu des données) et **délègue le rendu** à la présentation
 * pure `TopEspecesBarPresentation` (régression-zéro). Mappe `onSelect → applyFilterEvent(selectedEspece)`
 * et passe l'action tooltip « Cliquez pour filtrer par espèce » + le surlignage `activeEspece`.
 *
 * Les barres sont passées en ordre RANG DESC (#1 en tête) : `buildTopEspecesData` retourne l'ordre
 * d'affichage Nivo (ASC, `.reverse()` interne, verrouillé par `TopEspecesBar.test.tsx`) → on le
 * RE-INVERSE ici pour livrer le rang DESC attendu par la présentation (qui ré-applique son `.reverse()`).
 */
export default function TopEspecesBar({ codeZone }: TopEspecesBarProps) {
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const [rawData, setRawData] = useState<TopSpeciesItem[] | null>(null)

  useEffect(() => {
    if (!communeData || !speciesData) {
      setRawData([])
      return
    }
    const commune = communeData.get(codeZone)
    if (!commune) {
      setRawData([])
      return
    }

    const result = buildTopEspecesData(commune.observations, speciesData, filters)
    setRawData(result)
  }, [communeData, speciesData, codeZone, filters])

  // `rawData` est en ordre d'affichage (ASC, déjà `.reverse()`) → on RE-INVERSE en rang DESC (#1 en
  // tête) pour la présentation, qui ré-applique son propre `.reverse()` d'affichage.
  const bars = useMemo<TopEspeceBar[]>(() => {
    if (!rawData || rawData.length === 0) return []
    return barresTopEspeces(rawData)
  }, [rawData])

  // Null guard initial (pas de flash)
  if (rawData === null) return null

  return (
    <TopEspecesBarPresentation
      bars={bars}
      activeEspece={filters.selectedEspece}
      actions={['Cliquez pour filtrer par espèce']}
      onSelect={(item) =>
        applyFilterEvent({
          filterKey: 'selectedEspece',
          value: item.cdRef,
          source: 'TopEspecesBar',
        })
      }
    />
  )
}
