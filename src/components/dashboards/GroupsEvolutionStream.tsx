// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useChartInteractions } from '../../hooks/useChartInteractions'
import { filterObservations } from '../../utils/filterUtils'
import { useDrillBack } from '../../hooks/useDrillBack'
import { HIERARCHIE_TERRITOIRE, niveauDeDepart, valeurTaxo } from '@/lib/drill/niveauTaxonomique'
import { construireEvolutionGroupes } from '@/lib/charts/construire/anneesParNiveau'
import GroupsEvolutionStreamPresentation from './presentation/GroupsEvolutionStreamPresentation'
import type { StreamDatum } from './presentation/GroupsEvolutionStreamPresentation'
import type { ChartSelection } from './presentation/types'
import type { FilterState } from '../../types'

interface GroupsEvolutionStreamProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  onDrillChange?: (parentLabel: string | null, onBack: (() => void) | null) => void
}

/**
 * Conteneur TERRITOIRE (story 18-53, T1) : dérivation store-couplée (agrégation `nb_obs` par
 * `(année × groupe au niveau de drill courant)` + miroir comparaison) et délégation du rendu à
 * `GroupsEvolutionStreamPresentation` (pure). Gestes neutres → `handleChartClick` (légende) /
 * `applyFilterEvent('selectedAnnee')` (graphique). `selectedAnnee` est un SURLIGNAGE (toutes les
 * années restent visibles, parité historique) → mappé en `highlightedYears`. Pas de grisage en
 * territoire (`activeGroupe` non passé) — régression-zéro vs l'historique (jamais de série voilée).
 * Badge « filtré » du tooltip préservé via `isSeriesFiltered` (`isFiltered('stream', taxoField, k)`),
 * découplé du grisage (régression-zéro : le badge existait avant l'extraction).
 */
export default function GroupsEvolutionStream({
  codeZone,
  comparisonCode,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
  onDrillChange,
}: GroupsEvolutionStreamProps) {
  useDrillBack(onDrillChange)
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const { handleChartClick, isFiltered } = useChartInteractions()
  const [data, setData] = useState<StreamDatum[]>([])
  const [keys, setKeys] = useState<string[]>([])
  const [years, setYears] = useState<number[]>([])

  // Un cran sous le filtre le plus profond ; ni auto-descente ni fratrie.
  const taxoField = useMemo(() => HIERARCHIE_TERRITOIRE[niveauDeDepart(filters, 'drill')].champ, [filters])

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune) return

    // selectedAnnee est un highlight uniquement — toutes les années restent visibles. Le
    // constructeur est celui de la Vue tableau (story backlog-vue-tableau-5, D5-1).
    const { data: streamData, keys: groupsArray } = construireEvolutionGroupes(commune.observations, speciesData, filters)
    setData(streamData)
    setKeys(groupsArray)
    setYears(streamData.map(d => Number(d.year)))
  }, [communeData, speciesData, codeZone, filters])

  // AC4 — comparisonSeriesValues : Map<groupe, Map<année, nb_obs>>.
  // Le layer tooltip (par série) affiche la somme totale ; le miroir reflète la même somme
  // côté territoire comparé. Le stackTooltip (par année avec breakdown) reste inchangé —
  // pattern 1 valeur ⇄ 1 valeur ne supporte pas la liste multi-séries.
  const comparisonSeriesValues = useMemo<Map<string, Map<number, number>>>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compComm = communeData.get(comparisonCode)
    if (!compComm) return new Map()
    const filtersForData: FilterState = { ...filters, selectedAnnee: null }
    const map = new Map<string, Map<number, number>>()
    filterObservations(compComm.observations, speciesData, filtersForData).forEach(obs => {
      const species = speciesData.get(obs['Cd Ref'])
      if (!species) return
      const groupValue = valeurTaxo(species, taxoField)
      const year = obs['An Obs']
      if (!map.has(groupValue)) map.set(groupValue, new Map())
      const ym = map.get(groupValue)!
      ym.set(year, (ym.get(year) || 0) + obs['Nb Obs'])
    })
    return map
  }, [comparisonCode, communeData, speciesData, filters, taxoField])

  const highlightedYears = useMemo<number[]>(() => {
    if (filters.selectedAnnee == null) return []
    return Array.isArray(filters.selectedAnnee) ? filters.selectedAnnee : [filters.selectedAnnee]
  }, [filters.selectedAnnee])

  const handleSelectYear = (sel: ChartSelection) => {
    applyFilterEvent({ filterKey: 'selectedAnnee', value: sel.value as number, source: 'GroupsEvolutionStream' })
  }
  const handleSelectGroupe = (sel: ChartSelection) => {
    handleChartClick({ chartType: 'stream', dataKey: taxoField, value: String(sel.value), action: 'click' })
  }

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  return (
    <GroupsEvolutionStreamPresentation
      data={data}
      keys={keys}
      years={years}
      colorKey={taxoField}
      highlightedYears={highlightedYears}
      onSelectGroupe={handleSelectGroupe}
      onSelectYear={handleSelectYear}
      isSeriesFiltered={(k) => isFiltered('stream', taxoField, k)}
      comparisonSeriesValues={hasComparison ? comparisonSeriesValues : undefined}
      currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
      comparisonTerritoireLabel={hasComparison ? comparisonTerritoireLabel : undefined}
    />
  )
}
