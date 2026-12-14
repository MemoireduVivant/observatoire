// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import WaffleStatutsConservationPresentation from './presentation/WaffleStatutsConservationPresentation'
import { chartSelectionToFilterEvent } from './presentation/translators'
import type { ChartSelection } from './presentation/types'
import { construireWaffleStatuts, type WaffleConstruit } from '@/lib/charts/construire/waffleStatuts'

interface WaffleStatutsConservationProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

/**
 * Conteneur territoire (story 16-5, T3) : dérivation store-couplée (LR par espèce +
 * miroir de comparaison `comparisonStatusValues`) et délégation du rendu à
 * `WaffleStatutsConservationPresentation`. Geste neutre → `applyFilterEvent`
 * (`selectedRedListCategory`, source identique) ; `activeSelection` dérive des filtres.
 */
export default function WaffleStatutsConservation({
  codeZone,
  comparisonCode,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: WaffleStatutsConservationProps) {
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const [waffleData, setWaffleData] = useState<WaffleConstruit | null>(null)

  useEffect(() => {
    if (!speciesData || !communeData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune) return

    // Tous les filtres sauf la catégorie LR (surlignage) ; une espèce comptable dans UNE
    // catégorie, « Non évalué » sans liste rouge. Le constructeur est celui de la Vue tableau
    // (story backlog-vue-tableau-7, D7-1).
    setWaffleData(construireWaffleStatuts(commune.observations, speciesData, filters))
  }, [communeData, speciesData, codeZone, filters])

  // AC9 — comparisonStatusValues : Map<lrLabel, count_espèces> côté territoire comparé.
  const comparisonStatusValues = useMemo<Map<string, number>>(() => {
    if (!comparisonCode || !speciesData || !communeData) return new Map()
    const compComm = communeData.get(comparisonCode)
    if (!compComm) return new Map()
    // Le même constructeur que le territoire courant.
    const map = new Map<string, number>()
    for (const c of construireWaffleStatuts(compComm.observations, speciesData, filters)?.data ?? []) map.set(c.id, c.value)
    return map
  }, [comparisonCode, communeData, speciesData, filters])

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  const activeSelection = useMemo(
    () => ({ dim: 'redListCategory' as const, value: filters.selectedRedListCategory }),
    [filters.selectedRedListCategory],
  )

  const handleSelect = (sel: ChartSelection) => {
    const event = chartSelectionToFilterEvent(sel, 'WaffleStatutsConservation')
    if (event) applyFilterEvent(event)
  }

  return (
    <WaffleStatutsConservationPresentation
      data={waffleData?.data ?? []}
      total={waffleData?.total ?? 0}
      onSelect={handleSelect}
      activeSelection={activeSelection}
      comparisonValues={hasComparison ? comparisonStatusValues : undefined}
      currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
      comparisonTerritoireLabel={hasComparison ? comparisonTerritoireLabel : undefined}
    />
  )
}
