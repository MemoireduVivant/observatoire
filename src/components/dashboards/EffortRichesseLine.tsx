// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useCallback, useMemo } from 'react'
import { useAppStore } from '../../store/useAppStore'
import EffortRichesseLinePresentation from './presentation/EffortRichesseLinePresentation'
import type { EffortRichesseRawSerie } from './presentation/EffortRichesseLinePresentation'
import type { ChartActiveSelection, ChartSelection } from './presentation/types'

import type { SyntheseInsee } from '../../types'
import type { SpeciesData } from '../../utils/dataJoiner'
import type { FilterState } from '../../types'
import { construireEffortRichesse } from '@/lib/charts/construire/effortRichesse'

/**
 * Les deux séries normalisées en % du maximum, valeur brute conservée (`rawValue`). Le calcul brut
 * vit dans le constructeur partagé avec la Vue tableau (story backlog-vue-tableau-5, D5-1).
 */
export function buildEffortRichesseData(
  observations: SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState
): { id: string; data: { x: number; y: number; rawValue: number }[] }[] {
  return construireEffortRichesse(observations, speciesData, filters).map(s => {
    const max = Math.max(...s.data.map(p => p.value)) || 1
    return { id: s.id, data: s.data.map(p => ({ x: p.an_obs, y: Math.round((p.value / max) * 100), rawValue: p.value })) }
  })
}

interface EffortRichesseLineProps {
  codeZone: string
}

/**
 * Conteneur store-couplé (story 18-57, commit ①) : conserve `useAppStore` +
 * `buildEffortRichesseData`/le highlight-filter `selectedAnnee`, projette les 2 séries en
 * VALEURS BRUTES (`{ an_obs, value }`) et DÉLÈGUE le rendu à `EffortRichesseLinePresentation`
 * (qui absorbe la normalisation `% du max`, le surlignage, le tooltip-refs et le miroir
 * comparaison). Surface d'appel inchangée (2 call-sites : ZoneDashboards + ComparisonStatsGrid).
 */
export default function EffortRichesseLine({ codeZone }: EffortRichesseLineProps) {
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()

  // Valeurs BRUTES — la présentation normalise (% du max par série). Le constructeur est celui de
  // la Vue tableau (story backlog-vue-tableau-5, D5-1) : la table lit ces séries.
  const series = useMemo<EffortRichesseRawSerie[]>(() => {
    if (!communeData || !speciesData) return []
    const commune = communeData.get(codeZone)
    if (!commune) return []
    return construireEffortRichesse(commune.observations, speciesData, filters)
  }, [communeData, speciesData, codeZone, filters])

  // Highlight-filter : `selectedAnnee` SURLIGNE (la donnée l'ignore, cf. buildEffortRichesseData).
  const activeSelection = useMemo<ChartActiveSelection>(
    () => ({ dim: 'annee', value: filters.selectedAnnee ?? null }),
    [filters.selectedAnnee],
  )

  const handleSelect = useCallback((sel: ChartSelection) => {
    if (sel.dim !== 'annee' || sel.value == null) return
    const year = Number(sel.value)
    if (!year) return
    applyFilterEvent({ filterKey: 'selectedAnnee', value: year, source: 'EffortRichesseLine' })
  }, [applyFilterEvent])

  return (
    <EffortRichesseLinePresentation
      series={series}
      activeSelection={activeSelection}
      onSelect={handleSelect}
    />
  )
}
