// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useChartInteractions } from '../../hooks/useChartInteractions'
import RedListBarPresentation from './presentation/RedListBarPresentation'
import type { RedListBarDatum } from './presentation/RedListBarPresentation'
import { chartSelectionToInteraction } from './presentation/translators'
import type { ChartSelection } from './presentation/types'
import { construireListesRouges } from '@/lib/charts/construire/listesRouges'

interface RedListBarProps {
  codeZone: string
}

/**
 * Conteneur territoire (story 16-5, T3) : conserve la dérivation store-couplée
 * (`useAppStore` + `filterObservations`) et délègue le rendu à `RedListBarPresentation`.
 * Le geste neutre `onSelect` est retraduit via l'indirection `useChartInteractions`
 * historique (préservée) ; `activeSelection` dérive de `filters.selectedRedListCategory`.
 */
export default function RedListBar({ codeZone }: RedListBarProps) {
  const { communeData, speciesData, filters } = useAppStore()
  const { handleChartClick, handleChartHover } = useChartInteractions()
  const [data, setData] = useState<RedListBarDatum[]>([])

  useEffect(() => {
    if (communeData && speciesData && codeZone) {
      const commune = communeData.get(codeZone)
      if (!commune) return

      // Tous les filtres sauf la catégorie LR (surlignage) ; une espèce comptable dans UNE
      // catégorie ; ordre UICN de NE à EX. Le constructeur est celui de la Vue tableau
      // (story backlog-vue-tableau-7, D7-1).
      setData(construireListesRouges(commune.observations, speciesData, filters))
    }
  }, [communeData, speciesData, codeZone, filters])

  const activeSelection = useMemo(
    () => ({ dim: 'redListCategory' as const, value: filters.selectedRedListCategory }),
    [filters.selectedRedListCategory],
  )

  const handleSelect = (sel: ChartSelection) => {
    const interaction = chartSelectionToInteraction(sel)
    if (interaction) handleChartClick(interaction)
  }

  return (
    <RedListBarPresentation
      data={data}
      onSelect={handleSelect}
      activeSelection={activeSelection}
      onBarMouseEnter={(value) => handleChartHover({ chartType: 'bar', dataKey: 'status', value, action: 'hover' })}
      onBarMouseLeave={() => handleChartHover(null)}
    />
  )
}
