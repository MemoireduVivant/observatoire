// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { filterObservations } from '../../utils/filterUtils'
import { filtresFratrie } from '@/lib/taxonomicDrilldown'
import { HIERARCHIE_TERRITOIRE, valeurTaxo } from '@/lib/drill/niveauTaxonomique'
import { construireHeatmapGroupeMois } from '@/lib/charts/construire/heatmapGroupeMois'
import { useDrillBack } from '../../hooks/useDrillBack'
import HeatmapMoisGroupePresentation from './presentation/HeatmapMoisGroupePresentation'
import type { HeatmapRow } from './presentation/HeatmapMoisGroupePresentation'
import { chartSelectionToFilterEvent } from './presentation/translators'
import { useDiffusionAffichage } from '@/contexts/DiffusionAffichageContext'
import { hachuresDiffusionVisible } from '@/lib/diffusionAffichageCore'
import type { ChartSelection, ChartSelectionDim } from './presentation/types'
import { MOIS_LONGS } from '@/lib/moisLibelles'

const MOIS_LABELS = MOIS_LONGS

interface HeatmapState {
  rows: HeatmapRow[]
  levelIdx: number
}

interface Props {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  onDrillChange?: (parentLabel: string | null, onBack: (() => void) | null) => void
}

/**
 * Conteneur territoire (story 16-6, T5) : dérivation store-couplée (matrice mois × groupe
 * + drill multi-niveaux + miroir comparaison) et délégation du rendu à
 * `HeatmapMoisGroupePresentation`. Geste neutre (dimension = niveau de drill courant) →
 * `applyFilterEvent` via `chartSelectionToFilterEvent`. `selectedMois` pilote l'overlay.
 */
export default function HeatmapMoisGroupe({
  codeZone,
  comparisonCode,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
  onDrillChange,
}: Props) {
  useDrillBack(onDrillChange)
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const [heatState, setHeatState] = useState<HeatmapState>({ rows: [], levelIdx: 0 })

  // Story backlog-sensibilite-11 (AC9) : signal `hachures` coupé ⇒ aucune cellule tramée, ni légende.
  const hachures = hachuresDiffusionVisible(useDiffusionAffichage())
  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) {
      setHeatState({ rows: [], levelIdx: 0 })
      return
    }
    const commune = communeData.get(codeZone)
    if (!commune) {
      setHeatState({ rows: [], levelIdx: 0 })
      return
    }

    // Départ « heatmap » (famille → 3, écart conservé, Q-VT2 du cadrage), auto-descente, et
    // fratrie au terminal (S5, ADR-18Cx-01 D3) EN PLUS de l'exclusion de `selectedMois` : toutes les
    // lignes familles sous l'ordre (posé, ou dérivé du catalogue quand la famille est posée seule) au
    // lieu d'une ligne. Le voile de grisage (prop `selectedGroupe`) devient effectif sur les frères
    // (D4). Le constructeur est celui de la Vue tableau (story backlog-vue-tableau-5, D5-1).
    const { rows, indice: levelIdx } = construireHeatmapGroupeMois(commune.observations, speciesData, filters, { hachures })
    setHeatState({ rows, levelIdx })
  }, [communeData, speciesData, codeZone, filters, hachures])

  // AC7 — comparisonCellValues : Map<'groupe|moisLabel', rawY> côté territoire comparé.
  const comparisonCellValues = useMemo<Map<string, number>>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compComm = communeData.get(comparisonCode)
    if (!compComm) return new Map()
    // S5 : même exclusion qu'au dataset principal (terminal ⇒ exclure le filtre propre) pour
    // que le miroir couvre la fratrie élargie et non un singleton.
    const filtersWithoutMois = { ...filtresFratrie(filters, speciesData), selectedMois: null }
    const filtered = filterObservations(compComm.observations, speciesData, filtersWithoutMois)
    const field = HIERARCHIE_TERRITOIRE[heatState.levelIdx].champ
    const map = new Map<string, number>()
    filtered.forEach(obs => {
      const mois = obs['Mois Obs']
      if (mois === undefined || mois < 1 || mois > 12) return
      const species = speciesData.get(obs['Cd Ref'])
      if (!species) return
      const groupe = valeurTaxo(species, field)
      const moisLabel = MOIS_LABELS[mois - 1]
      const key = `${groupe}|${moisLabel}`
      map.set(key, (map.get(key) || 0) + obs['Nb Obs'])
    })
    return map
  }, [comparisonCode, communeData, speciesData, filters, heatState.levelIdx])

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  const currentLevel = HIERARCHIE_TERRITOIRE[heatState.levelIdx]
  const canDrillDown = heatState.levelIdx < HIERARCHIE_TERRITOIRE.length - 1

  // S5 (AC3) : grisage P6 du voile `makeGroupeDimLayer` — valeur du filtre propre AU NIVEAU
  // AFFICHÉ (miroir de `activeGroupe` côté GroupBubble). Nul aux niveaux non-terminaux (filtre
  // propre non posé) ⇒ voile inerte, rendu territoire byte-identique (parité régression-zéro).
  const selectedGroupe = filters[currentLevel.cleFiltre] as string | string[] | null

  const handleSelect = (sel: ChartSelection) => {
    const event = chartSelectionToFilterEvent(sel, 'HeatmapMoisGroupe')
    if (event) applyFilterEvent(event)
  }

  return (
    <HeatmapMoisGroupePresentation
      rows={heatState.rows}
      onSelect={handleSelect}
      drillDim={currentLevel.champ as ChartSelectionDim}
      drillLevelLabel={currentLevel.motAction}
      canDrillDown={canDrillDown}
      selectedMois={filters.selectedMois}
      selectedGroupe={selectedGroupe}
      comparisonCellValues={hasComparison ? comparisonCellValues : undefined}
      currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
      comparisonTerritoireLabel={hasComparison ? comparisonTerritoireLabel : undefined}
    />
  )
}
