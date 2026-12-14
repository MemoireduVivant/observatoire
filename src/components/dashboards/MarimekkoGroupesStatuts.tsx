// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useCallback, useMemo } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useDrillBack } from '../../hooks/useDrillBack'
import MarimekkoGroupesStatutsPresentation from './presentation/MarimekkoGroupesStatutsPresentation'
import {
  categoriesMarimekko, cellulesMarimekko, construireMarimekko, niveauMarimekko,
} from '@/lib/charts/construire/marimekko'

// Les catégories vivent avec le constructeur de la Vue tableau (story backlog-vue-tableau-7).
export { categoriesMarimekko }

interface MarimekkoGroupesStatutsProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  onDrillChange?: (parentLabel: string | null, onBack: (() => void) | null) => void
}

/**
 * Conteneur territoire : dérivation store-couplée (colonnes par valeur du niveau, cellules par
 * catégorie LR, miroir comparaison) et délégation du rendu à `MarimekkoGroupesStatutsPresentation`
 * (story `backlog-vue-tableau-7`, D7-3). Le geste neutre pose le filtre du niveau PUIS la Liste
 * rouge, dans cet ordre (`applyFilterEvent`, `docs/store-reference.md`).
 */
export default function MarimekkoGroupesStatuts({
  codeZone,
  comparisonCode,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
  onDrillChange,
}: MarimekkoGroupesStatutsProps) {
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()

  useDrillBack(onDrillChange)

  // Départ « bulle », sans auto-descente ni fratrie : le Marimekko retire seulement son filtre propre.
  const currentLevel = niveauMarimekko(filters)

  // Le constructeur est celui de la Vue tableau (story backlog-vue-tableau-7, D7-1).
  const marimekkoData = useMemo(() => {
    const commune = codeZone ? communeData?.get(codeZone) : undefined
    if (!commune || !speciesData) return null
    return construireMarimekko(commune.observations, speciesData, filters)?.entries ?? null
  }, [communeData, speciesData, codeZone, filters])

  // AC6 — comparisonCellValues : Map<'groupe|lr', count_espèces> côté territoire comparé.
  const comparisonCellValues = useMemo<Map<string, number>>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compComm = communeData.get(comparisonCode)
    if (!compComm) return new Map()
    return cellulesMarimekko(compComm.observations, speciesData, filters)
  }, [comparisonCode, communeData, speciesData, filters])

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  const handleSelect = useCallback((groupe: string, statut: string) => {
    applyFilterEvent({ filterKey: currentLevel.cleFiltre, value: groupe, source: 'MarimekkoGroupesStatuts' })
    applyFilterEvent({ filterKey: 'selectedRedListCategory', value: statut, source: 'MarimekkoGroupesStatuts' })
  }, [applyFilterEvent, currentLevel.cleFiltre])

  return (
    <MarimekkoGroupesStatutsPresentation
      data={marimekkoData}
      motAction={currentLevel.motAction}
      activeGroupe={filters[currentLevel.cleFiltre] as string | string[] | null | undefined}
      activeLR={filters.selectedRedListCategory}
      onSelect={handleSelect}
      comparisonCellValues={hasComparison ? comparisonCellValues : undefined}
      currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
      comparisonTerritoireLabel={hasComparison ? comparisonTerritoireLabel : undefined}
    />
  )
}
