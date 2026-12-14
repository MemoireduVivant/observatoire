// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useChartInteractions } from '../../hooks/useChartInteractions'
import { useMirrorHover } from '../../hooks/useMirrorHover'
import { useChartRamp } from '../../hooks/useChartRamp'
import { tooltipPalette } from '../../utils/colors'
import { useIsComparisonMode } from '../../contexts/ComparisonScaleContext'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { makeMirrorLineLayer } from '@/lib/mirrorLayers'
import { construirePhenologie } from '@/lib/charts/construire/phenologie'
import PhenoLinePresentation from './presentation/PhenoLinePresentation'
import type { PhenoLineSerie } from './presentation/PhenoLinePresentation'
import { chartSelectionToInteraction } from './presentation/translators'
import type { ChartSelection } from './presentation/types'
import { moisNonLocalises as calculerMoisNonLocalises } from '@/lib/sensibilite/dilution'
import { useDiffusionAffichage } from '@/contexts/DiffusionAffichageContext'
import { hachuresDiffusionVisible } from '@/lib/diffusionAffichageCore'
import { AUCUN_NON_LOCALISE } from './hachuresNonLocalise'
import { MOIS_LONGS } from '@/lib/moisLibelles'

interface PhenoLineProps {
  codeZone: string
}

const MONTH_NAMES: readonly string[] = MOIS_LONGS

/**
 * Conteneur territoire (story 16-5, T3) : dérivation store-couplée + miroir comparaison
 * (`useMirrorHover` + `makeMirrorLineLayer`), délègue le rendu à `PhenoLinePresentation`.
 * Geste neutre retraduit via l'indirection `useChartInteractions` (préservée) ;
 * `activeSelection` dérive de `filters.selectedMois`.
 */
export default function PhenoLine({ codeZone }: PhenoLineProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const { communeData, speciesData, filters } = useAppStore()
  const { handleChartClick } = useChartInteractions()
  const [data, setData] = useState<PhenoLineSerie[]>([])
  const [moisNonLocalises, setMoisNonLocalises] = useState<ReadonlySet<number>>(() => new Set())
  // Story backlog-sensibilite-11 (AC9) : signal `hachures` coupé ⇒ ni trame ni légende.
  const hachures = hachuresDiffusionVisible(useDiffusionAffichage())

  const rampColor = chartRamp[1] || chartRamp[0]

  const resolveMonthValue = useCallback((monthIndex: number) => {
    if (data.length === 0) return null
    const monthName = MONTH_NAMES[monthIndex - 1]
    return data[0].data.find(d => d.x === monthName)?.y ?? null
  }, [data])

  const isComparison = useIsComparisonMode()
  const { mirrorKey: mirrorMonthIndex, mirrorValue, onLocalEnter, onLocalMove, onLocalLeave } =
    useMirrorHover<number>({
      chartType: 'line',
      dataKey: 'month',
      enabled: isComparison && mode === 'dashboard',
      resolveValue: resolveMonthValue,
    })

  const pal = useMemo(() => tooltipPalette(rampColor), [rampColor])

  const mirrorLayer = useMemo(() => {
    if (mirrorMonthIndex === null || mirrorValue === null) return null
    return makeMirrorLineLayer({
      matchKey: (x) => MONTH_NAMES.indexOf(x as string) + 1,
      targetKey: mirrorMonthIndex,
      value: mirrorValue,
      color: rampColor,
      palette: pal,
      label: MONTH_NAMES[mirrorMonthIndex - 1],
      unit: 'observations',
    })
  }, [mirrorMonthIndex, mirrorValue, rampColor, pal])

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune) return

    // Tous les filtres SAUF selectedMois (surlignage). Le constructeur est celui de la Vue tableau
    // (story backlog-vue-tableau-5, D5-1) : la table lit ces points.
    const { data: lineData, observationsDessinees } = construirePhenologie(commune.observations, speciesData, filters)
    setData(lineData)
    // Story backlog-sensibilite-7 (AC5) : sur les MÊMES lignes filtrées que la courbe.
    setMoisNonLocalises(calculerMoisNonLocalises(observationsDessinees))
  }, [communeData, speciesData, codeZone, filters])

  const activeSelection = useMemo(
    () => ({ dim: 'mois' as const, value: filters.selectedMois }),
    [filters.selectedMois],
  )

  const handleSelect = (sel: ChartSelection) => {
    const interaction = chartSelectionToInteraction(sel)
    if (interaction) handleChartClick(interaction)
  }

  return (
    <PhenoLinePresentation
      data={data}
      onSelect={handleSelect}
      activeSelection={activeSelection}
      mirrorLayer={mirrorLayer}
      onPointMouseEnter={onLocalEnter}
      onPointMouseMove={onLocalMove}
      onPointMouseLeave={onLocalLeave}
      moisNonLocalises={hachures ? moisNonLocalises : AUCUN_NON_LOCALISE}
    />
  )
}
