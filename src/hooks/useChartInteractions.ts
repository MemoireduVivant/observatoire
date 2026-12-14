// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook unifié de filtrage croisé (cross-filter) entre composants Nivo.
 *
 * Convertit un `ChartInteraction` ({ chartType, dataKey, value }) émis par un dashboard
 * en `FilterEvent` typé puis le dispatche via `applyFilterEvent` du store Zustand
 * (toggle intelligent : ajoute si absent, retire si présent — multi-sélection naturelle).
 *
 * Mapping `(chartType × dataKey) → filterKey` exhaustif côté `handleChartClick` /
 * `isFiltered` : tout nouveau type de graphique nécessite l'ajout d'un `case` dans
 * les deux fonctions. Voir docs/store-reference.md (« `applyFilterEvent` pour les filtres
 * multi-sélection dans les handlers de clic graphique »).
 */

import { useCallback } from 'react'
import { useAppStore } from '../store/useAppStore'
import { isValueInFilter } from '../utils/filterHelpers'
import type { ChartInteraction, FilterEvent } from '../types'

/**
 * Hook d'interactions chart : sélecteurs Zustand fins pour ne s'abonner qu'aux pans
 * de l'état réellement consommés (filters, callbacks, hoverState). `isHovered` consomme
 * `hoverState` de manière réactive (AC5 strict story 7-25) : tout consommateur de hoverState
 * passe par `useMirrorHover` (sélecteur fin avec sentinelle `EMPTY_HOVER`) ou par ce hook.
 *
 * @returns
 *   - `handleChartClick(interaction)` — dispatche `applyFilterEvent` selon `chartType`/`dataKey`
 *   - `handleChartHover(interaction | null)` — pose/efface `hoverState` (mirror cross-charts)
 *   - `isFiltered(chartType, dataKey, value)` — true si la valeur est dans le filtre courant
 *   - `isHovered(chartType, dataKey, value)` — réactif sur `hoverState`
 *   - `filters` — snapshot des filtres pour usage direct dans le consommateur
 */
export function useChartInteractions() {
  const setHoverState = useAppStore(s => s.setHoverState)
  const clearHoverState = useAppStore(s => s.clearHoverState)
  const applyFilterEvent = useAppStore(s => s.applyFilterEvent)
  const filters = useAppStore(s => s.filters)
  const hoverState = useAppStore(s => s.hoverState)
  
  // Gestionnaire de clic sur les graphiques
  const handleChartClick = useCallback((interaction: ChartInteraction) => {
    const { chartType, dataKey, value } = interaction
    
    let filterEvent: FilterEvent | null = null
    
    // Mapping des clics vers les filtres appropriés
    switch (chartType) {
      case 'bubble':
        if (dataKey === 'group') {
          filterEvent = {
            filterKey: 'selectedGroupe',
            value: value as string,
            source: 'GroupBubble'
          }
        } else if (dataKey === 'group2') {
          filterEvent = {
            filterKey: 'selectedGroup2',
            value: value as string,
            source: 'GroupBubble'
          }
        } else if (dataKey === 'ordre') {
          filterEvent = {
            filterKey: 'selectedOrdre',
            value: value as string,
            source: 'GroupBubble'
          }
        } else if (dataKey === 'famille') {
          filterEvent = {
            filterKey: 'selectedFamille',
            value: value as string,
            source: 'GroupBubble'
          }
        }
        break
        
      case 'line':
        if (dataKey === 'month') {
          filterEvent = {
            filterKey: 'selectedMois',
            value: value as number,
            source: 'PhenoLine'
          }
        }
        break
        
      case 'bar':
        if (dataKey === 'status') {
          filterEvent = {
            filterKey: 'selectedRedListCategory',
            value: value as string,
            source: 'RedListBar'
          }
        } else if (dataKey === 'group') {
          filterEvent = {
            filterKey: 'selectedGroupe',
            value: value as string,
            source: 'ObservationsAnnuellesBar'
          }
        } else if (dataKey === 'group2') {
          filterEvent = {
            filterKey: 'selectedGroup2',
            value: value as string,
            source: 'ObservationsAnnuellesBar'
          }
        } else if (dataKey === 'ordre') {
          filterEvent = {
            filterKey: 'selectedOrdre',
            value: value as string,
            source: 'ObservationsAnnuellesBar'
          }
        } else if (dataKey === 'famille') {
          filterEvent = {
            filterKey: 'selectedFamille',
            value: value as string,
            source: 'ObservationsAnnuellesBar'
          }
        }
        break
        
      case 'treemap':
        if (dataKey === 'status') {
          filterEvent = {
            filterKey: 'selectedStatutReglementaire',
            value: value as string,
            source: 'StatusTreemap'
          }
        } else if (dataKey === 'ordre') {
          filterEvent = {
            filterKey: 'selectedOrdre',
            value: value as string,
            source: 'StatusTreemap'
          }
        } else if (dataKey === 'famille') {
          filterEvent = {
            filterKey: 'selectedFamille',
            value: value as string,
            source: 'StatusTreemap'
          }
        }
        break

      case 'chord':
        if (dataKey === 'group') {
          filterEvent = {
            filterKey: 'selectedGroupe',
            value: value as string,
            source: 'ChordGroupesStatuts'
          }
        } else if (dataKey === 'group2') {
          filterEvent = {
            filterKey: 'selectedGroup2',
            value: value as string,
            source: 'ChordGroupesStatuts'
          }
        } else if (dataKey === 'status') {
          filterEvent = {
            filterKey: 'selectedRedListCategory',
            value: value as string,
            source: 'ChordGroupesStatuts'
          }
        }
        break

      case 'stream':
        if (dataKey === 'groupe') {
          filterEvent = { filterKey: 'selectedGroupe', value: value as string, source: 'GroupsEvolutionStream' }
        } else if (dataKey === 'group2') {
          filterEvent = { filterKey: 'selectedGroup2', value: value as string, source: 'GroupsEvolutionStream' }
        } else if (dataKey === 'ordre') {
          filterEvent = { filterKey: 'selectedOrdre', value: value as string, source: 'GroupsEvolutionStream' }
        } else if (dataKey === 'famille') {
          filterEvent = { filterKey: 'selectedFamille', value: value as string, source: 'GroupsEvolutionStream' }
        }
        break
    }
    
    if (filterEvent) {
      applyFilterEvent(filterEvent)
    }
  }, [applyFilterEvent])
  
  // Gestionnaire de hover sur les graphiques
  const handleChartHover = useCallback((interaction: ChartInteraction | null) => {
    if (interaction) {
      setHoverState({
        chartType: interaction.chartType,
        dataKey: interaction.dataKey,
        value: interaction.value
      })
    } else {
      clearHoverState()
    }
  }, [setHoverState, clearHoverState])
  
  // Vérifier si un élément est filtré/sélectionné
  const isFiltered = useCallback((chartType: string, dataKey: string, value: string | number) => {
    switch (`${chartType}-${dataKey}`) {
      case 'bubble-group':
        return isValueInFilter(filters.selectedGroupe, value)
      case 'bubble-group2':
        return isValueInFilter(filters.selectedGroup2, value)
      case 'bubble-ordre':
        return isValueInFilter(filters.selectedOrdre, value)
      case 'bubble-famille':
        return isValueInFilter(filters.selectedFamille, value)
      case 'line-month':
        return isValueInFilter(filters.selectedMois, value as number)
      case 'bar-status':
        return isValueInFilter(filters.selectedRedListCategory, value as string)
      case 'bar-group':
        return isValueInFilter(filters.selectedGroupe, value)
      case 'bar-group2':
        return isValueInFilter(filters.selectedGroup2, value)
      case 'bar-ordre':
        return isValueInFilter(filters.selectedOrdre, value)
      case 'bar-famille':
        return isValueInFilter(filters.selectedFamille, value)
      case 'treemap-status':
        return isValueInFilter(filters.selectedStatutReglementaire, value as string)
      case 'treemap-ordre':
        return isValueInFilter(filters.selectedOrdre, value)
      case 'treemap-famille':
        return isValueInFilter(filters.selectedFamille, value)
      case 'chord-group':
        return isValueInFilter(filters.selectedGroupe, value)
      case 'chord-group2':
        return isValueInFilter(filters.selectedGroup2, value)
      case 'chord-status':
        return isValueInFilter(filters.selectedRedListCategory, value as string)
      case 'stream-groupe':
        return isValueInFilter(filters.selectedGroupe, value)
      case 'stream-group2':
        return isValueInFilter(filters.selectedGroup2, value)
      case 'stream-ordre':
        return isValueInFilter(filters.selectedOrdre, value)
      case 'stream-famille':
        return isValueInFilter(filters.selectedFamille, value)
      default:
        return false
    }
  }, [filters])
  
  // Vérifier si un élément est en hover (réactif sur hoverState)
  const isHovered = useCallback((chartType: string, dataKey: string, value: string | number) => {
    return hoverState.chartType === chartType &&
           hoverState.dataKey === dataKey &&
           hoverState.value === value
  }, [hoverState])

  return {
    handleChartClick,
    handleChartHover,
    isFiltered,
    isHovered,
    filters,
  }
}
