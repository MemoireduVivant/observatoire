// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useMirrorHover } from '../../hooks/useMirrorHover'
import { tooltipPalette } from '../../utils/colors'
import { useChartRamp } from '../../hooks/useChartRamp'
import { useDrillBack } from '../../hooks/useDrillBack'
import { useIsComparisonMode } from '../../contexts/ComparisonScaleContext'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { HIERARCHIE_TERRITOIRE, niveauDeDepart } from '@/lib/drill/niveauTaxonomique'
import { construireObsAnnuelles } from '@/lib/charts/construire/anneesParNiveau'
import { makeMirrorBarLayer } from '@/lib/mirrorLayers'
import ObservationsAnnuellesBarPresentation from './presentation/ObservationsAnnuellesBarPresentation'
import type { ObservationsAnnuellesBarDatum } from './presentation/ObservationsAnnuellesBarPresentation'
import { chartSelectionToFilterEvent } from './presentation/translators'
import type { ChartSelection } from './presentation/types'

interface ObservationsAnnuellesBarProps {
  codeZone: string
  onDrillChange?: (parentLabel: string | null, onBack: (() => void) | null) => void
}

/**
 * Conteneur territoire (story 16-5, T3) : dérivation store-couplée (somme d'observations
 * par année×groupe, drilldown taxo, miroir comparaison) et délégation du rendu à
 * `ObservationsAnnuellesBarPresentation`. Clic barre (année) ET clic légende (groupe
 * taxo) → `applyFilterEvent` source `ObservationsAnnuellesBar` (identique à l'existant).
 */
export default function ObservationsAnnuellesBar({ codeZone, onDrillChange }: ObservationsAnnuellesBarProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  useDrillBack(onDrillChange)
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const [data, setData] = useState<ObservationsAnnuellesBarDatum[]>([])
  const [groupKeys, setGroupKeys] = useState<string[]>([])

  // Un cran sous le filtre le plus profond ; ni auto-descente ni fratrie.
  const taxoField = useMemo(() => HIERARCHIE_TERRITOIRE[niveauDeDepart(filters, 'drill')].champ, [filters])

  useEffect(() => {
    if (!communeData || !speciesData) return

    const commune = communeData.get(codeZone)
    if (!commune) {
      setData([])
      setGroupKeys([])
      return
    }

    // `selectedAnnee` est un surlignage : toutes les années restent dessinées. Le constructeur est
    // celui de la Vue tableau (story backlog-vue-tableau-5, D5-1) : la table lit ces segments.
    const { data: barres, keys } = construireObsAnnuelles(commune.observations, speciesData, filters)
    setGroupKeys(keys)
    setData(barres)
  }, [communeData, speciesData, codeZone, filters])

  // Miroir comparaison : total empilé d'observations pour l'année survolée
  const resolveYearObsTotal = useCallback((year: number) => {
    if (!data.length) return null
    const row = data.find(d => d.year === String(year))
    if (!row) return null
    return groupKeys.reduce((sum, g) => sum + ((row[g] as number) || 0), 0)
  }, [data, groupKeys])

  const isComparison = useIsComparisonMode()
  const { mirrorKey: mirrorYear, mirrorValue, onLocalEnter, onLocalLeave } =
    useMirrorHover<number>({
      chartType: 'bar',
      dataKey: 'year-obs',
      enabled: isComparison && mode === 'dashboard',
      resolveValue: resolveYearObsTotal,
    })

  const mirrorPalette = useMemo(() => tooltipPalette(chartRamp[1] || chartRamp[0]), [chartRamp])

  const mirrorLayer = useMemo(() => {
    if (mirrorYear === null || mirrorValue === null) return null
    return makeMirrorBarLayer({
      matchKey: (b) => Number(b.data.indexValue),
      targetKey: mirrorYear,
      value: mirrorValue,
      color: chartRamp[1] || chartRamp[0],
      palette: mirrorPalette,
      label: String(mirrorYear),
      unit: 'observations',
    })
  }, [mirrorYear, mirrorValue, mirrorPalette, chartRamp])

  const activeSelection = useMemo(
    () => ({ dim: 'annee' as const, value: filters.selectedAnnee }),
    [filters.selectedAnnee],
  )

  // Clic barre (année) ET légende (groupe taxo) → applyFilterEvent source identique.
  const handleSelect = (sel: ChartSelection) => {
    const event = chartSelectionToFilterEvent(sel, 'ObservationsAnnuellesBar')
    if (event) applyFilterEvent(event)
  }

  return (
    <ObservationsAnnuellesBarPresentation
      data={data}
      keys={groupKeys}
      colorField={taxoField}
      onSelect={handleSelect}
      legendDim={taxoField}
      activeSelection={activeSelection}
      scaleKey="ObservationsAnnuellesBar"
      mirrorLayer={mirrorLayer}
      onBarMouseEnter={(datum) => {
        const year = parseInt(String(datum.indexValue))
        if (Number.isFinite(year)) onLocalEnter(year)
      }}
      onBarMouseLeave={onLocalLeave}
    />
  )
}
