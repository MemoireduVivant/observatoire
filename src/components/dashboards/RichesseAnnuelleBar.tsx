// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useChartInteractions } from '../../hooks/useChartInteractions'
import { useMirrorHover } from '../../hooks/useMirrorHover'
import { tooltipPalette } from '../../utils/colors'
import { useChartRamp } from '../../hooks/useChartRamp'
import { useDrillBack } from '../../hooks/useDrillBack'
import { useIsComparisonMode } from '../../contexts/ComparisonScaleContext'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { niveauDeDepart, HIERARCHIE_TERRITOIRE } from '@/lib/drill/niveauTaxonomique'
import { construireRichesseAnnuelle } from '@/lib/charts/construire/anneesParNiveau'
import { makeMirrorBarLayer } from '@/lib/mirrorLayers'
import RichesseAnnuelleBarPresentation from './presentation/RichesseAnnuelleBarPresentation'
import type { RichesseAnnuelleBarDatum } from './presentation/RichesseAnnuelleBarPresentation'
import type { ChartSelection } from './presentation/types'

interface RichesseAnnuelleBarProps {
  codeZone: string
  onDrillChange?: (parentLabel: string | null, onBack: (() => void) | null) => void
}

interface ChartState {
  data: RichesseAnnuelleBarDatum[]
  groupes: string[]
}

/**
 * Conteneur territoire (story 16-5, T3) : dérivation store-couplée (richesse =
 * `COUNT(DISTINCT cd_ref)` par année×groupe, drilldown taxo, miroir comparaison) et
 * délégation du rendu à `RichesseAnnuelleBarPresentation`. Clic barre → `applyFilterEvent`
 * (`selectedAnnee`, source `RichesseAnnuelleBar`) ; clic légende → indirection historique
 * `handleChartClick` (préservée à l'identique).
 */
export default function RichesseAnnuelleBar({ codeZone, onDrillChange }: RichesseAnnuelleBarProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  useDrillBack(onDrillChange)
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const { handleChartClick } = useChartInteractions()
  const [chartData, setChartData] = useState<ChartState | null>(null)

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune) {
      setChartData(null)
      return
    }

    // Espèces comptables distinctes par (année, valeur du niveau), départ « drill », sans
    // auto-descente. S5 (ADR-18Cx-01 D3) : au terminal (filtre propre du niveau affiché posé, ex.
    // `selectedFamille`), la fratrie EN PLUS de l'exclusion de `selectedAnnee` ⇒ toutes les séries
    // familles empilées sous l'ordre (posé ou dérivé du catalogue quand la famille est posée seule)
    // au lieu d'une série. Le grisage série (`legendActiveValue` = `filters[cleFiltre]`) met alors en
    // avant la série sélectionnée (D4) et grise ses sœurs. L'axe `activeSelection` (année) reste orthogonal.
    // Le constructeur est celui de la Vue tableau (story backlog-vue-tableau-5, D5-1).
    const { data, keys } = construireRichesseAnnuelle(commune.observations, speciesData, filters)
    setChartData(data.length === 0 ? null : { data, groupes: keys })
  }, [communeData, speciesData, codeZone, filters])

  // Miroir comparaison : total empilé d'espèces pour l'année survolée
  const resolveYearStackedValue = useCallback((year: number) => {
    if (!chartData) return null
    const row = chartData.data.find(d => d.year === String(year))
    if (!row) return null
    return chartData.groupes.reduce((sum, g) => sum + ((row[g] as number) || 0), 0)
  }, [chartData])

  const isComparison = useIsComparisonMode()
  const { mirrorKey: mirrorYear, mirrorValue, onLocalEnter, onLocalLeave } =
    useMirrorHover<number>({
      chartType: 'bar',
      dataKey: 'year-richesse',
      enabled: isComparison && mode === 'dashboard',
      resolveValue: resolveYearStackedValue,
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
      unit: mirrorValue > 1 ? 'espèces' : 'espèce',
    })
  }, [mirrorYear, mirrorValue, mirrorPalette, chartRamp])

  const drill = HIERARCHIE_TERRITOIRE[niveauDeDepart(filters, 'drill')]

  const activeSelection = useMemo(
    () => ({ dim: 'annee' as const, value: filters.selectedAnnee }),
    [filters.selectedAnnee],
  )

  const legendActiveValue = filters[drill.cleFiltre] as string | string[] | null

  // Clic barre → année (applyFilterEvent direct) ; clic légende → indirection historique.
  const handleSelect = (sel: ChartSelection) => {
    if (sel.dim === 'annee') {
      const year = typeof sel.value === 'number' ? sel.value : parseInt(String(sel.value))
      if (year) applyFilterEvent({ filterKey: 'selectedAnnee', value: year, source: 'RichesseAnnuelleBar' })
    } else {
      handleChartClick({
        chartType: 'bar',
        dataKey: sel.dim === 'groupe' ? 'group' : sel.dim,
        value: sel.value as string,
        action: 'click',
      })
    }
  }

  return (
    <RichesseAnnuelleBarPresentation
      data={chartData?.data ?? []}
      keys={chartData?.groupes ?? []}
      colorField={drill.champ}
      onSelect={handleSelect}
      legendDim={drill.champ}
      activeSelection={activeSelection}
      legendActiveValue={legendActiveValue}
      scaleKey="RichesseAnnuelleBar"
      mirrorLayer={mirrorLayer}
      onBarMouseEnter={(datum) => {
        const year = parseInt(String(datum.indexValue))
        if (Number.isFinite(year)) onLocalEnter(year)
      }}
      onBarMouseLeave={onLocalLeave}
    />
  )
}
