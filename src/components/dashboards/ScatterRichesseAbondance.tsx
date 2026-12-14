// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useState, useMemo } from 'react'
import { useAppStore } from '../../store/useAppStore'
import ScatterRichesseAbondancePresentation from './presentation/ScatterRichesseAbondancePresentation'
import type { ScatterRichessePoint, ScatterRichesseComparison } from './presentation/ScatterRichesseAbondancePresentation'
import type { ChartSelection } from './presentation/types'
import { construireScatterFamilles } from '@/lib/charts/construire/scatterFamilles'

interface ScatterRichesseAbondanceProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

/**
 * Conteneur TERRITOIRE (story 18-49, T1) : dérivation store-couplée (points par famille + miroir
 * comparaison) et délégation du rendu à `ScatterRichesseAbondancePresentation` (pure). Geste neutre
 * → `applyFilterEvent` (`selectedFamille`). `activeFamille` dérivé des filtres (highlight-filter).
 *
 * `selectedFamille` est exclue des DONNÉES (filtersWithoutFamille, le point reste calculé) puis
 * grisée par la présentation via `activeFamille` — parité stricte territoire ↔ fiche.
 */
export default function ScatterRichesseAbondance({
  codeZone,
  comparisonCode,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: ScatterRichesseAbondanceProps) {
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const [points, setPoints] = useState<ScatterRichessePoint[]>([])

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune) { setPoints([]); return }

    // Constructeur partagé avec la Vue tableau (story backlog-vue-tableau-4, D4-1) ;
    // `selectedFamille` y est ignorée pour les données (highlight-filter).
    setPoints(construireScatterFamilles(commune.observations, speciesData, filters))
  }, [communeData, speciesData, codeZone, filters])

  // Map famille → nb_obs total du territoire comparé pour le miroir tooltip (lookup O(1))
  const comparisonValueMap = useMemo<Map<string, number>>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compCommune = communeData.get(comparisonCode)
    if (!compCommune) return new Map()
    return new Map(construireScatterFamilles(compCommune.observations, speciesData, filters).map((p) => [p.id, p.nbObs]))
  }, [comparisonCode, communeData, speciesData, filters])

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  const comparison = useMemo<ScatterRichesseComparison | undefined>(
    () => (hasComparison ? { valueMap: comparisonValueMap } : undefined),
    [hasComparison, comparisonValueMap],
  )

  const handleSelect = (sel: ChartSelection) => {
    if (sel.dim === 'famille') {
      applyFilterEvent({ filterKey: 'selectedFamille', value: sel.value, source: 'ScatterRichesseAbondance' })
    }
  }

  return (
    <ScatterRichesseAbondancePresentation
      points={points}
      onSelect={handleSelect}
      activeFamille={filters.selectedFamille}
      comparison={comparison}
      currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
      comparisonTerritoireLabel={hasComparison ? comparisonTerritoireLabel : undefined}
    />
  )
}
