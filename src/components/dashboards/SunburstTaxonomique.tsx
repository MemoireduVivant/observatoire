// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { construireSunburstTaxo } from '@/lib/charts/construire/sunburstTaxo'
import { useChartRamp } from '../../hooks/useChartRamp'
import SunburstTaxonomiquePresentation from './presentation/SunburstTaxonomiquePresentation'
import type { SunburstNode } from './presentation/SunburstTaxonomiquePresentation'
import { chartSelectionToFilterEvent } from './presentation/translators'
import type { ChartSelection } from './presentation/types'

// Construit un map plat nodeId → valeur agrégée depuis l'arbre (lookup tooltip miroir)
function buildNodeValueMap(node: SunburstNode): Map<string, number> {
  const map = new Map<string, number>()
  function traverse(n: SunburstNode): number {
    if (n.children && n.children.length > 0) {
      const total = n.children.reduce((sum, child) => sum + traverse(child), 0)
      if (n.id !== 'root') map.set(n.id, total)
      return total
    }
    const val = n.value ?? 0
    map.set(n.id, val)
    return val
  }
  traverse(node)
  return map
}

interface Props {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

/**
 * Conteneur territoire (story 16-6, T5) : construction de l'arbre store-couplée
 * (`construireSunburstTaxo`, partagé avec la Vue tableau depuis `backlog-vue-tableau-6`) + miroir comparaison, et délégation du rendu
 * à `SunburstTaxonomiquePresentation`. Geste neutre (`ordre`/`famille`) → `applyFilterEvent`
 * via `chartSelectionToFilterEvent`. `activeOrdre`/`activeFamille` dérivés des filtres.
 */
export default function SunburstTaxonomique({ codeZone, comparisonCode, currentTerritoireLabel, comparisonTerritoireLabel }: Props) {
  const chartRamp = useChartRamp()
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const [data, setData] = useState<SunburstNode | null>(null)

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune) return
    setData(construireSunburstTaxo(commune, speciesData, filters, chartRamp))
  }, [communeData, speciesData, codeZone, filters, chartRamp])

  const comparisonNodeValues = useMemo<Map<string, number>>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compComm = communeData.get(comparisonCode)
    if (!compComm) return new Map()
    const tree = construireSunburstTaxo(compComm, speciesData, filters, chartRamp)
    if (!tree) return new Map()
    return buildNodeValueMap(tree)
  }, [comparisonCode, communeData, speciesData, filters, chartRamp])

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  const handleSelect = (sel: ChartSelection) => {
    const event = chartSelectionToFilterEvent(sel, 'SunburstTaxonomique')
    if (event) applyFilterEvent(event)
  }

  return (
    <SunburstTaxonomiquePresentation
      data={data}
      onSelect={handleSelect}
      activeOrdre={filters.selectedOrdre}
      activeFamille={filters.selectedFamille}
      comparisonNodeValues={hasComparison ? comparisonNodeValues : undefined}
      currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
      comparisonTerritoireLabel={hasComparison ? comparisonTerritoireLabel : undefined}
    />
  )
}
