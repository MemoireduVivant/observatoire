// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import GroupBubble from '../GroupBubble'

/**
 * Story S5 (ADR-18Cx-01 D3/D4) — verrou conteneur GroupBubble.
 *
 * Prouve qu'au TERMINAL (filtre propre `selectedFamille` posé), le conteneur EXCLUT ce
 * filtre propre de la dérivation data ⇒ conserve la fratrie « toutes les familles sous
 * l'ordre retenu » (≥ 2, jamais 1 bulle) + alimente `activeGroupe` (1 nœud non-grisé = le
 * sélectionné, frères grisés). Le mock `filterObservations` APPLIQUE réellement
 * `selectedFamille` : sans l'exclusion S5, le dataset s'effondrerait à 1 bulle.
 */

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

const EMPTY_FILTERS = {
  selectedMois: null,
  anneeDebut: null, anneeFin: null,
  selectedGroupe: null, selectedGroup2: null,
  selectedRegne: null, selectedPhylum: null,
  selectedClasse: null, selectedOrdre: null,
  selectedFamille: null,
  selectedAnnee: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
}

// 2 familles (Corvidae, Turdidae) partageant le même ordre (Passeriformes) et group2/groupe.
const mkObs = (cdRef: string, count: number) => ({ 'Cd Ref': cdRef, 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': count })
const mockCommuneData = new Map([
  ['Z1', { nom: 'Zone1', observations: [mkObs('1', 5), mkObs('2', 8)], phenologie: [] }],
])
const mockSpeciesData = new Map<string, any>([
  ['1', { cdRef: '1', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Passeriformes', famille: 'Corvidae' }],
  ['2', { cdRef: '2', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Passeriformes', famille: 'Turdidae' }],
])

let storeState: any = { communeData: mockCommuneData, speciesData: mockSpeciesData, filters: EMPTY_FILTERS }
vi.mock('../../../store/useAppStore', () => ({ useAppStore: vi.fn(() => storeState) }))

vi.mock('../../../hooks/useChartInteractions', () => ({
  useChartInteractions: () => ({ handleChartClick: vi.fn(), handleChartHover: vi.fn(), isFiltered: () => false, isHovered: () => false }),
}))
vi.mock('../../../hooks/useDrillBack', () => ({ useDrillBack: () => {} }))

// Mock qui APPLIQUE réellement `selectedFamille` (le seul filtre que S5 doit exclure au terminal).
vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (obs: any[], speciesData: Map<string, any>, filters: any) => {
    if (!filters?.selectedFamille) return obs
    return obs.filter(o => speciesData.get(o['Cd Ref'])?.famille === filters.selectedFamille)
  },
}))

// Capture les props passées à la présentation (pure, non rendue).
let captured: any = null
vi.mock('../presentation/GroupBubblePresentation', () => ({
  default: (props: any) => { captured = props; return <div data-testid="bubble-pres" /> },
}))

async function renderAndFlush() {
  render(<GroupBubble codeZone="Z1" />)
  await new Promise(r => setTimeout(r, 0))
}

describe('GroupBubble — drill terminal (S5)', () => {
  beforeEach(() => { captured = null })

  it('TERMINAL (selectedFamille posé) : conserve la fratrie (≥2 bulles, pas 1) + active le grisage', async () => {
    storeState = {
      communeData: mockCommuneData,
      speciesData: mockSpeciesData,
      filters: {
        ...EMPTY_FILTERS,
        selectedGroupe: 'Oiseaux',
        selectedGroup2: 'Passereaux',
        selectedOrdre: 'Passeriformes',
        selectedFamille: 'Corvidae',
      },
    }
    await renderAndFlush()

    const ids = captured.bubbles.map((b: { id: string }) => b.id)
    // Fratrie conservée : les 2 familles sous l'ordre retenu, PAS un singleton effondré.
    expect(captured.bubbles.length).toBe(2)
    expect(ids).toContain('Corvidae')
    expect(ids).toContain('Turdidae')
    // Grisage effectif : le nœud sélectionné est passé en `activeGroupe` (D4 : seul non-grisé).
    expect(captured.activeGroupe).toBe('Corvidae')
    expect(captured.colorKey).toBe('famille')
  })

  it('PLANCHER (aucun filtre) : aucun nœud grisé (activeGroupe nul) — non-régression', async () => {
    storeState = { communeData: mockCommuneData, speciesData: mockSpeciesData, filters: EMPTY_FILTERS }
    await renderAndFlush()
    // Aucun filtre propre du niveau affiché ⇒ pas de grisage (parité régression-zéro).
    expect(captured.activeGroupe).toBeNull()
    expect(captured.bubbles.length).toBeGreaterThanOrEqual(1)
  })
})
