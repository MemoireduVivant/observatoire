// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useState, useCallback } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { HIERARCHIE_TERRITOIRE } from '@/lib/drill/niveauTaxonomique'
import { construirePieGroupes } from '@/lib/charts/construire/pieGroupes'
import { useDrillBack } from '../../hooks/useDrillBack'
import PieGroupesPresentation from './presentation/PieGroupesPresentation'
import type { PieGroupesInput } from './presentation/PieGroupesPresentation'
import type { ChartSelection, ChartSelectionDim } from './presentation/types'

interface PieGroupesProps {
  codeZone: string
  onDrillChange?: (parentLabel: string | null, onBack: (() => void) | null) => void
}

/**
 * Conteneur TERRITOIRE (story 18-55, T1) : dérivation store-couplée (auto-drill `group1→group2→
 * ordre→famille` + secteurs plats du niveau courant) et délégation du rendu à
 * `PieGroupesPresentation` (pure — bucketing « Autres < 2 % », couleurs, tooltip, grisage,
 * marges). Geste neutre au clic → `applyFilterEvent` (via `taxonomicLevel.cleFiltre`).
 * `activeGroupe` dérivé des filtres au niveau d'affichage courant (grisage P6 — inerte en
 * territoire tant qu'aucun filtre de groupe au niveau affiché n'est posé, parité régression-zéro).
 */
export default function PieGroupes({ codeZone, onDrillChange }: PieGroupesProps) {
  const [levelData, setLevelData] = useState<PieGroupesInput[]>([])
  const [taxonomicLevel, setTaxonomicLevel] = useState(HIERARCHIE_TERRITOIRE[0])

  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  useDrillBack(onDrillChange)

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) {
      setLevelData([])
      return
    }
    const commune = communeData.get(codeZone)
    if (!commune) {
      setLevelData([])
      return
    }

    // Départ « bulle » et auto-descente, SANS fratrie (écart conservé, Q-VT2 du cadrage). Le
    // constructeur est celui de la Vue tableau (story backlog-vue-tableau-4, D4-1) ; le pliage
    // « Autres < 2 % » reste à la présentation, par `regroupementAutres.ts` (D4-3).
    const { niveau, secteurs } = construirePieGroupes(commune.observations, speciesData, filters)

    // Aucune observation filtrée : le niveau affiché reste celui d'avant (comportement historique).
    if (secteurs.length === 0) {
      setLevelData([])
      return
    }

    setTaxonomicLevel(niveau)
    setLevelData(secteurs.every((d) => d.value === 0) ? [] : secteurs)
  }, [communeData, speciesData, codeZone, filters])

  // Surlignage P6 : valeur sélectionnée AU NIVEAU D'AFFICHAGE courant (grisage des secteurs hors-sélection).
  const activeGroupe = filters[taxonomicLevel.cleFiltre] as string | null

  const handleSelect = useCallback((sel: ChartSelection) => {
    applyFilterEvent({ filterKey: taxonomicLevel.cleFiltre, value: String(sel.value), source: 'PieGroupes' })
  }, [applyFilterEvent, taxonomicLevel.cleFiltre])

  return (
    <PieGroupesPresentation
      data={levelData}
      colorKey={taxonomicLevel.champ}
      levelLabel={taxonomicLevel.motAction}
      selectDim={taxonomicLevel.champ as ChartSelectionDim}
      onSelect={handleSelect}
      activeGroupe={activeGroupe}
    />
  )
}
