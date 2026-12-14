// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useChartInteractions } from '../../hooks/useChartInteractions'
import { filterObservations } from '../../utils/filterUtils'
import { HIERARCHIE_TERRITOIRE, valeurTaxo } from '@/lib/drill/niveauTaxonomique'
import { construireGroupes } from '@/lib/charts/construire/groupes'
import { filtresFratrie } from '@/lib/taxonomicDrilldown'
import { useDrillBack } from '../../hooks/useDrillBack'
import GroupBubblePresentation from './presentation/GroupBubblePresentation'
import type { GroupBubbleDatum } from './presentation/GroupBubblePresentation'
import type { ChartSelection, ChartSelectionDim } from './presentation/types'

interface GroupBubbleProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  onDrillChange?: (parentLabel: string | null, onBack: (() => void) | null) => void
}

/** `dataKey` d'interaction territoire pour un champ taxo (le niveau racine `groupe` ⇒ `'group'`). */
function dataKeyFor(field: string): string {
  return field === 'groupe' ? 'group' : field
}

/**
 * Conteneur TERRITOIRE (story 18-47, T1) : dérivation store-couplée (auto-drill `group1→group2→
 * ordre→famille` + bulles plates du niveau courant + miroir comparaison) et délégation du rendu à
 * `GroupBubblePresentation` (pure). Geste neutre → `handleChartClick`/`handleChartHover`.
 * `activeGroupe` dérivé des filtres au niveau d'affichage courant (grisage P6 — inerte en territoire
 * tant qu'aucun filtre de groupe au niveau affiché n'est posé, parité régression-zéro).
 */
export default function GroupBubble({ codeZone, comparisonCode, currentTerritoireLabel, comparisonTerritoireLabel, onDrillChange }: GroupBubbleProps) {
  const { communeData, speciesData, filters } = useAppStore()
  const { handleChartClick, handleChartHover } = useChartInteractions()
  const [children, setChildren] = useState<GroupBubbleDatum[]>([])
  const [taxonomicLevel, setTaxonomicLevel] = useState(HIERARCHIE_TERRITOIRE[0])

  useDrillBack(onDrillChange)

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune) { setChildren([]); return }

    // Départ « bulle », auto-descente tant qu'il n'y a qu'une bulle, et fratrie au terminal
    // (S5, ADR-18Cx-01 D3) : au filtre propre posé (ex. `selectedFamille`), toutes les familles
    // sous l'ordre (posé, ou dérivé du catalogue quand la famille est posée seule) au lieu d'une
    // seule bulle. Le grisage `activeGroupe` devient alors effectif (D4). Le constructeur est
    // celui de la Vue tableau (story backlog-vue-tableau-4, D4-1) : la table lit ces bulles.
    const { niveau, bulles } = construireGroupes(commune.observations, speciesData, filters)
    setTaxonomicLevel(niveau)
    setChildren(bulles)
  }, [communeData, speciesData, codeZone, filters])

  // Valeurs agrégées du territoire comparé pour le miroir tooltip — clé = label du groupe au niveau d'affichage courant
  const comparisonValueMap = useMemo<Map<string, number>>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compCommune = communeData.get(comparisonCode)
    if (!compCommune) return new Map()
    const stats = new Map<string, number>()
    // S5 : aligner le miroir sur le dataset élargi au terminal (même exclusion du filtre
    // propre) pour que la clé de lookup couvre la fratrie et non un singleton (tooltip miroir
    // non vide sur les frères grisés).
    const dataFilters = filtresFratrie(filters, speciesData)
    const filtered = filterObservations(compCommune.observations, speciesData, dataFilters)
    filtered.forEach(obs => {
      const species = speciesData.get(obs['Cd Ref'])
      if (!species) return
      const key = valeurTaxo(species, taxonomicLevel.champ)
      stats.set(key, (stats.get(key) || 0) + obs['Nb Obs'])
    })
    return stats
  }, [comparisonCode, communeData, speciesData, filters, taxonomicLevel.champ])

  // Surlignage P6 : valeur sélectionnée AU NIVEAU D'AFFICHAGE courant (grisage des bulles hors-sélection).
  const activeGroupe = filters[taxonomicLevel.cleFiltre] as string | null

  const handleSelect = (sel: ChartSelection) => {
    handleChartClick({ chartType: 'bubble', dataKey: dataKeyFor(taxonomicLevel.champ), value: String(sel.value), action: 'click' })
  }
  const handleHover = (sel: ChartSelection | null) => {
    if (!sel) { handleChartHover(null); return }
    handleChartHover({ chartType: 'bubble', dataKey: dataKeyFor(taxonomicLevel.champ), value: String(sel.value), action: 'hover' })
  }

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  return (
    <GroupBubblePresentation
      bubbles={children}
      colorKey={taxonomicLevel.champ}
      levelLabel={taxonomicLevel.motAction}
      selectDim={taxonomicLevel.champ as ChartSelectionDim}
      onSelect={handleSelect}
      onHover={handleHover}
      activeGroupe={activeGroupe}
      comparisonValueMap={hasComparison ? comparisonValueMap : undefined}
      currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
      comparisonTerritoireLabel={hasComparison ? comparisonTerritoireLabel : undefined}
    />
  )
}
