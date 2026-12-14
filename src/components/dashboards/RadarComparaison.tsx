// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import NoDataAnimation from '@/components/NoDataAnimation'
import { useChartRamp } from '../../hooks/useChartRamp'
import RadarComparaisonPresentation from './presentation/RadarComparaisonPresentation'
import type {
  RadarPresentationDatum,
  RadarRawValues,
} from './presentation/RadarComparaisonPresentation'
import { AXIS_LABELS, donneesRadar, valeursBrutesRadar, type ValeursRadar } from '@/lib/charts/construire/radar'

interface RadarComparaisonProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function RadarComparaison({ codeZone, comparisonCode, currentTerritoireLabel, comparisonTerritoireLabel }: RadarComparaisonProps) {
  const chartRamp = useChartRamp()
  const { communeData, speciesData, filters } = useAppStore()
  const [radarData, setRadarData] = useState<RadarPresentationDatum[] | null>(null)
  const [territoireKey, setTerritoireKey] = useState<string>('')
  const [rawValues, setRawValues] = useState<ValeursRadar | null>(null)

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune || commune.observations.length === 0) {
      setRadarData(null)
      setRawValues(null)
      return
    }

    // Tous les filtres ; valeurs brutes, puis normalisées pour le dessin. Le constructeur est
    // celui de la Vue tableau (story backlog-vue-tableau-7, D7-1).
    const raw = valeursBrutesRadar(commune.observations, speciesData, filters)
    if (!raw) {
      setRadarData(null)
      setRawValues(null)
      return
    }
    setRawValues(raw)
    setTerritoireKey(codeZone)
    // Une ligne par axe, une colonne par territoire — structure correcte pour Nivo ResponsiveRadar
    setRadarData(donneesRadar(raw, codeZone))
  }, [communeData, speciesData, codeZone, filters])

  // RawValues du territoire comparé pour le miroir tooltip
  const comparisonRawValues = useMemo<ValeursRadar | null>(() => {
    if (!comparisonCode || !communeData || !speciesData) return null
    const compCommune = communeData.get(comparisonCode)
    if (!compCommune) return null
    return valeursBrutesRadar(compCommune.observations, speciesData, filters)
  }, [comparisonCode, communeData, speciesData, filters])

  if (!radarData || !rawValues) return <NoDataAnimation message="Aucune donnée disponible" portee="territoire" />

  // Mono-série territoire : 1 polygone, 1 couleur, valeurs brutes affichées, pas de légende.
  // La comparaison vit dans le TOOLTIP (`comparison`), jamais en 2ᵉ polygone (display-only).
  const rawValuesByKey: Record<string, RadarRawValues> = { [territoireKey]: rawValues }

  return (
    <RadarComparaisonPresentation
      data={radarData}
      keys={[territoireKey]}
      axisLabels={AXIS_LABELS}
      colors={[chartRamp[0]]}
      rawValuesByKey={rawValuesByKey}
      showRawValueLabels
      enableLegend={false}
      comparison={comparisonCode ? { rawValues: comparisonRawValues } : undefined}
      currentTerritoireLabel={currentTerritoireLabel}
      comparisonTerritoireLabel={comparisonTerritoireLabel}
    />
  )
}
