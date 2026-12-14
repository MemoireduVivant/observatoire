// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import HeatmapMoisGroupe from '../HeatmapMoisGroupe'

/**
 * Story S5 (ADR-18Cx-01 D3/D4) — verrou conteneur HeatmapMoisGroupe.
 *
 * Prouve qu'au TERMINAL le conteneur (1) EXCLUT le filtre propre ⇒ conserve toutes les
 * lignes familles sous l'ordre retenu (≥ 2, pas 1 ligne) et (2) PASSE désormais le prop
 * `selectedGroupe` (absent côté territoire avant S5) ⇒ le voile de grisage devient effectif.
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

const mkObs = (cdRef: string, count: number) => ({ 'Cd Ref': cdRef, 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': count })
const mockCommuneData = new Map([
  ['Z1', { nom: 'Zone1', observations: [mkObs('1', 5), mkObs('2', 8)], phenologie: [] }],
])
const mockSpeciesData = new Map<string, any>([
  ['1', { cdRef: '1', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Passeriformes', famille: 'Corvidae' }],
  ['2', { cdRef: '2', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Passeriformes', famille: 'Turdidae' }],
])

let storeState: any = { communeData: mockCommuneData, speciesData: mockSpeciesData, filters: EMPTY_FILTERS, applyFilterEvent: vi.fn() }
vi.mock('../../../store/useAppStore', () => ({ useAppStore: vi.fn(() => storeState) }))
vi.mock('../../../hooks/useDrillBack', () => ({ useDrillBack: () => {} }))

vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (obs: any[], speciesData: Map<string, any>, filters: any) => {
    if (!filters?.selectedFamille) return obs
    return obs.filter(o => speciesData.get(o['Cd Ref'])?.famille === filters.selectedFamille)
  },
}))

vi.mock('../presentation/translators', () => ({ chartSelectionToFilterEvent: () => null }))

let captured: any = null
vi.mock('../presentation/HeatmapMoisGroupePresentation', () => ({
  default: (props: any) => { captured = props; return <div data-testid="heatmap-pres" /> },
}))

async function renderAndFlush() {
  render(<HeatmapMoisGroupe codeZone="Z1" />)
  await new Promise(r => setTimeout(r, 0))
}

describe('HeatmapMoisGroupe — drill terminal (S5)', () => {
  beforeEach(() => { captured = null })

  it('TERMINAL : conserve les lignes familles (≥2) + passe selectedGroupe au grisage', async () => {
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
      applyFilterEvent: vi.fn(),
    }
    await renderAndFlush()

    const ids = captured.rows.map((r: { id: string }) => r.id)
    expect(captured.rows.length).toBe(2)
    expect(ids).toContain('Corvidae')
    expect(ids).toContain('Turdidae')
    // Prop de grisage AJOUTÉ côté territoire par S5 : valeur = famille sélectionnée.
    expect(captured.selectedGroupe).toBe('Corvidae')
  })

  it('PLANCHER : selectedGroupe nul (voile inerte) — non-régression', async () => {
    storeState = { communeData: mockCommuneData, speciesData: mockSpeciesData, filters: EMPTY_FILTERS, applyFilterEvent: vi.fn() }
    await renderAndFlush()
    expect(captured.selectedGroupe).toBeNull()
  })
})
