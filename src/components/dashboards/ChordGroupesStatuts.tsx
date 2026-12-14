// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import type { FilterState } from '../../types'
import ChordGroupesStatutsPresentation from './presentation/ChordGroupesStatutsPresentation'
import type { ChordComparisonMaps } from './presentation/ChordGroupesStatutsPresentation'
import type { ChartSelection, ChartSelectionDim } from './presentation/types'
import {
  arcLrChord, construireChordStatuts, especesParValeurEtLR, filtresChord, niveauChord,
} from '@/lib/charts/construire/chordStatuts'
import { filterObservations } from '../../utils/filterUtils'

// La matrice et `arcLrChord` vivent dans le constructeur de la Vue tableau (story
// backlog-vue-tableau-7, D7-1) ; réexporté pour ses tests historiques.
export { arcLrChord }

interface Props {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

interface ChordData {
  matrix: number[][]
  keys: string[]
}

/**
 * Conteneur TERRITOIRE (story 18-52, T1) : dérivation store-couplée de la matrice « Groupes × Statuts LR »
 * (top-10 `group2_inpn` × 6 catégories LR, valeurs = nb d'espèces distinctes) + miroir comparaison, puis
 * délégation du rendu à `ChordGroupesStatutsPresentation` (pure). Mappe les filtres territoire propres en
 * surlignage (`selectedGroupe/selectedGroup2 → activeGroupe`, `selectedRedListCategory → activeLR`) et le
 * geste neutre `onSelect` en `applyFilterEvent` (arc LR / arc groupe / ruban = les deux).
 */
export default function ChordGroupesStatuts({ codeZone, comparisonCode, currentTerritoireLabel, comparisonTerritoireLabel }: Props) {
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const [chordData, setChordData] = useState<ChordData | null>(null)

  // Highlight-filter : niveau taxonomique et filtre propre
  const useGroup2 = !!filters.selectedGroupe
  const groupeFilterKey = (useGroup2 ? 'selectedGroup2' : 'selectedGroupe') as keyof FilterState
  const groupeSelectDim: ChartSelectionDim = useGroup2 ? 'group2' : 'groupe'
  const colorKey = filters.selectedGroupe ? 'group2' : 'groupe'

  // Maps Arc/Ribbon pour le territoire comparé (lookup O(1) dans les tooltips miroir)
  // P1 (code review 2026-05-03) : 2 maps séparées pour les arcs (groupes vs LR cat)
  // afin d'éviter une collision théorique si un groupe est nommé identiquement à une
  // catégorie LR (`'CR'`, `'EN'`, `'VU'`, `'NT'`, `'LC'`, `'Non évalué'`).
  const comparisonMaps = useMemo<ChordComparisonMaps>(() => {
    if (!comparisonCode || !communeData || !speciesData) return { arcMapGroupes: new Map(), arcMapLR: new Map(), ribbonMap: new Map() }
    const compCommune = communeData.get(comparisonCode)
    if (!compCommune) return { arcMapGroupes: new Map(), arcMapLR: new Map(), ribbonMap: new Map() }
    const dessinees = filterObservations(compCommune.observations, speciesData, filtresChord(filters))
    const croisements = especesParValeurEtLR(dessinees, speciesData, niveauChord(filters))
    const arcMapGroupes = new Map<string, number>()
    const arcMapLR = new Map<string, number>()
    const ribbonMap = new Map<string, number>()
    croisements.forEach((lrMap, groupe) => {
      let groupeTotal = 0
      lrMap.forEach((n, cat) => {
        groupeTotal += n
        ribbonMap.set(`${groupe}|${cat}`, n)
        arcMapLR.set(cat, (arcMapLR.get(cat) ?? 0) + n)
      })
      arcMapGroupes.set(groupe, groupeTotal)
    })
    return { arcMapGroupes, arcMapLR, ribbonMap }
  }, [comparisonCode, communeData, speciesData, filters])

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune) return

    // Le groupe, le sous-groupe et la LR posés surlignent ; top 10 par observations. Le
    // constructeur est celui de la Vue tableau (story backlog-vue-tableau-7, D7-1).
    const c = construireChordStatuts(commune.observations, speciesData, filters)
    setChordData(c ? { matrix: c.matrix, keys: c.keys } : null)
  }, [communeData, speciesData, codeZone, filters])

  const handleSelect = (sel: ChartSelection) => {
    if (sel.dim === 'redListCategory') {
      applyFilterEvent({ filterKey: 'selectedRedListCategory', value: String(sel.value), source: 'ChordGroupesStatuts' })
    } else {
      applyFilterEvent({ filterKey: groupeFilterKey, value: String(sel.value), source: 'ChordGroupesStatuts' })
    }
  }

  return (
    <ChordGroupesStatutsPresentation
      matrix={chordData?.matrix ?? null}
      keys={chordData?.keys ?? []}
      colorKey={colorKey}
      groupeSelectDim={groupeSelectDim}
      onSelect={handleSelect}
      activeGroupe={filters[groupeFilterKey] as string | string[] | null}
      activeLR={filters.selectedRedListCategory}
      comparisonMaps={comparisonMaps}
      currentTerritoireLabel={currentTerritoireLabel}
      comparisonTerritoireLabel={comparisonTerritoireLabel}
    />
  )
}
