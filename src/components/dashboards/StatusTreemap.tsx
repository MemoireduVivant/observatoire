// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useChartInteractions } from '../../hooks/useChartInteractions'
import StatusTreemapPresentation from './presentation/StatusTreemapPresentation'
import type { StatusTreemapNode } from './presentation/StatusTreemapPresentation'
import { chartSelectionToInteraction } from './presentation/translators'
import type { ChartSelection } from './presentation/types'
import { construireStatutsReglementaires } from '@/lib/charts/construire/statutsReglementaires'

interface StatusTreemapProps {
  codeZone: string
}

/**
 * Conteneur territoire (story 16-5, T3) : dérivation store-couplée + délégation du rendu
 * à `StatusTreemapPresentation`. Geste neutre retraduit via l'indirection
 * `useChartInteractions` historique (préservée) ; `activeSelection` dérive de
 * `filters.selectedStatutReglementaire`.
 */
export default function StatusTreemap({ codeZone }: StatusTreemapProps) {
  const { communeData, speciesData, filters } = useAppStore()
  const { handleChartClick, handleChartHover } = useChartInteractions()
  const [data, setData] = useState<StatusTreemapNode | null>(null)

  useEffect(() => {
    if (communeData && speciesData && codeZone) {
      const commune = communeData.get(codeZone)
      if (!commune) return

      // Tous les filtres sauf le statut posé (surlignage) ; une tuile par libellé de statut,
      // plus « Non réglementé ». Le constructeur est celui de la Vue tableau
      // (story backlog-vue-tableau-7, D7-1).
      setData(construireStatutsReglementaires(commune.observations, speciesData, filters))
    }
  }, [communeData, speciesData, codeZone, filters])

  const activeSelection = useMemo(
    () => ({ dim: 'statutReglementaire' as const, value: filters.selectedStatutReglementaire }),
    [filters.selectedStatutReglementaire],
  )

  const handleSelect = (sel: ChartSelection) => {
    const interaction = chartSelectionToInteraction(sel)
    if (interaction) handleChartClick(interaction)
  }

  return (
    <StatusTreemapPresentation
      data={data}
      onSelect={handleSelect}
      activeSelection={activeSelection}
      onNodeMouseEnter={(value) => handleChartHover({ chartType: 'treemap', dataKey: 'status', value, action: 'hover' })}
      onNodeMouseLeave={() => handleChartHover(null)}
    />
  )
}
