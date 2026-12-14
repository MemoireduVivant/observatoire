// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import NoDataAnimation from '@/components/NoDataAnimation'
import { useChartRamp } from '../../hooks/useChartRamp'
import { useIsComparisonMode } from '../../contexts/ComparisonScaleContext'
import { useMirrorHover } from '../../hooks/useMirrorHover'
import { makeMirrorLineLayer } from '@/lib/mirrorLayers'
import { tooltipPalette } from '../../utils/colors'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import AccumulationCurvePresentation from './presentation/AccumulationCurvePresentation'
import type { ChartSelection } from './presentation/types'
import { construireAccumulation, type AccumulationConstruite } from '@/lib/charts/construire/accumulation'

type LineData = AccumulationConstruite

interface AccumulationCurveProps {
  codeZone: string
}

export default function AccumulationCurve({ codeZone }: AccumulationCurveProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const [lineData, setLineData] = useState<LineData[] | null>(null)

  const rampColor = chartRamp[1] || chartRamp[0]

  useEffect(() => {
    if (!communeData || !speciesData) {
      setLineData([])
      return
    }
    const commune = communeData.get(codeZone)
    if (!commune) {
      setLineData([])
      return
    }

    // `selectedAnnee` est un surlignage. Le constructeur est celui de la Vue tableau (story
    // backlog-vue-tableau-5, D5-1) : la table lit ces points.
    const courbe = construireAccumulation(commune.observations, speciesData, filters)
    setLineData(courbe ? [courbe] : [])
  }, [communeData, speciesData, codeZone, filters])

  // Geste neutre émis par la présentation → FilterEvent territoire (le conteneur traduit).
  const handleSelect = useCallback((sel: ChartSelection) => {
    const year = Number(sel.value)
    if (!year) return
    applyFilterEvent({ filterKey: 'selectedAnnee', value: year, source: 'AccumulationCurve' })
  }, [applyFilterEvent])

  // Miroir comparaison : valeur cumulée à l'année cible (construit DANS le conteneur — le miroir
  // est un état cross-chart territoire ; la présentation ne fait que rendre le layer fourni).
  const resolveCumulValue = useCallback((year: number) => {
    if (!lineData || lineData.length === 0) return null
    return lineData[0].data.find(d => d.x === year)?.y ?? null
  }, [lineData])

  const isComparison = useIsComparisonMode()
  const { mirrorKey: mirrorYear, mirrorValue, onLocalEnter, onLocalMove, onLocalLeave } =
    useMirrorHover<number>({
      chartType: 'line',
      dataKey: 'year',
      enabled: isComparison && mode === 'dashboard',
      resolveValue: resolveCumulValue,
    })

  const mirrorPalette = useMemo(() => tooltipPalette(rampColor), [rampColor])

  const mirrorLayer = useMemo(() => {
    if (mirrorYear === null || mirrorValue === null) return undefined
    return makeMirrorLineLayer({
      matchKey: (x) => Number(x),
      targetKey: mirrorYear,
      value: mirrorValue,
      color: rampColor,
      palette: mirrorPalette,
      label: String(mirrorYear),
      unit: mirrorValue > 1 ? 'espèces cumulées' : 'espèce cumulée',
    })
  }, [mirrorYear, mirrorValue, rampColor, mirrorPalette])

  if (lineData === null) return null
  if (lineData.length === 0) {
    return <NoDataAnimation message="Aucune donnée d'accumulation disponible" portee="territoire" />
  }

  return (
    <AccumulationCurvePresentation
      data={lineData[0].data}
      serieId={lineData[0].id}
      yLegend="Espèces cumulées"
      cumulUnit="espèces cumulées"
      deltaLabel={(n) => `+${n} nouvelle${n > 1 ? 's' : ''} cette année`}
      activeSelection={{ dim: 'annee', value: filters.selectedAnnee }}
      onSelect={handleSelect}
      scaleKey="AccumulationCurve"
      mirrorLayer={mirrorLayer}
      onPointMouseEnter={onLocalEnter}
      onPointMouseMove={onLocalMove}
      onPointMouseLeave={onLocalLeave}
    />
  )
}
