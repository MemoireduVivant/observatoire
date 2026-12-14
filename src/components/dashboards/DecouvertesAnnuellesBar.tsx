// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import NoDataAnimation from '@/components/NoDataAnimation'
import { useChartRamp } from '../../hooks/useChartRamp'
import { tooltipPalette } from '../../utils/colors'
import { useIsComparisonMode } from '../../contexts/ComparisonScaleContext'
import { useMirrorHover } from '../../hooks/useMirrorHover'
import { makeMirrorBarLayer } from '@/lib/mirrorLayers'
import { buildDecouvertesData, construireDecouvertes } from '@/lib/charts/construire/decouvertes'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import DecouvertesAnnuellesBarPresentation, {
  DECOUVERTES_SERIE_KEY,
} from './presentation/DecouvertesAnnuellesBarPresentation'
import type { DecouvertesAnnuellesBarDatum } from './presentation/DecouvertesAnnuellesBarPresentation'
import type { ChartSelection } from './presentation/types'

// Le calcul vit dans le constructeur pur (story backlog-vue-tableau-5, D5-1), que la Vue tableau
// lit aussi ; réexporté pour les tests existants.
export { buildDecouvertesData }

interface DecouvertesAnnuellesBarProps {
  codeZone: string
}

/**
 * Conteneur territoire (story 18-58, commit ①) : dérivation store-couplée (première année par
 * `cd_ref` via `buildDecouvertesData`, highlight `selectedAnnee`, miroir comparaison) et
 * délégation du rendu à `DecouvertesAnnuellesBarPresentation`. Clic barre (année) →
 * `applyFilterEvent` source `DecouvertesAnnuellesBar` (identique à l'existant). RÉGRESSION-ZÉRO.
 */
export default function DecouvertesAnnuellesBar({ codeZone }: DecouvertesAnnuellesBarProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const [barData, setBarData] = useState<DecouvertesAnnuellesBarDatum[] | null>(null)

  useEffect(() => {
    if (!communeData || !speciesData) {
      setBarData([])
      return
    }
    const commune = communeData.get(codeZone)
    if (!commune) {
      setBarData([])
      return
    }

    // Ignorer selectedAnnee : ce composant affiche toutes les années et highlight les sélectionnées
    setBarData(construireDecouvertes(commune.observations, speciesData, filters))
  }, [communeData, speciesData, codeZone, filters])

  const handleSelect = useCallback((sel: ChartSelection) => {
    const year = typeof sel.value === 'number' ? sel.value : parseInt(String(sel.value))
    if (year) {
      applyFilterEvent({ filterKey: 'selectedAnnee', value: year, source: 'DecouvertesAnnuellesBar' })
    }
  }, [applyFilterEvent])

  // Miroir comparaison : nouvelles espèces de l'année cible
  const resolveDecouvertesValue = useCallback((year: number) => {
    if (!barData || barData.length === 0) return null
    return (barData.find(d => d['année'] === String(year))?.[DECOUVERTES_SERIE_KEY] as number) ?? null
  }, [barData])

  const isComparison = useIsComparisonMode()
  const { mirrorKey: mirrorYear, mirrorValue, onLocalEnter, onLocalLeave } =
    useMirrorHover<number>({
      chartType: 'bar',
      dataKey: 'year-decouvertes',
      enabled: isComparison && mode === 'dashboard',
      resolveValue: resolveDecouvertesValue,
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
      unit: mirrorValue > 1 ? 'nouvelles espèces' : 'nouvelle espèce',
    })
  }, [mirrorYear, mirrorValue, mirrorPalette, chartRamp])

  const activeSelection = useMemo(
    () => ({ dim: 'annee' as const, value: filters.selectedAnnee }),
    [filters.selectedAnnee],
  )

  if (barData === null) return null
  if (barData.length === 0) {
    return <NoDataAnimation message="Aucune donnée de découverte disponible" portee="territoire" />
  }

  return (
    <DecouvertesAnnuellesBarPresentation
      points={barData}
      onSelect={handleSelect}
      activeSelection={activeSelection}
      scaleKey="DecouvertesAnnuellesBar"
      mirrorLayer={mirrorLayer}
      onBarMouseEnter={(datum) => {
        const year = parseInt(String(datum.indexValue))
        if (Number.isFinite(year)) onLocalEnter(year)
      }}
      onBarMouseLeave={onLocalLeave}
    />
  )
}
