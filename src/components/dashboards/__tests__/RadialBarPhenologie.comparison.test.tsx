// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, waitFor, fireEvent } from '@testing-library/react'
import RadialBarPhenologie from '../RadialBarPhenologie'

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

const defaultFilters = {
  selectedMois: null,
  anneeDebut: null, anneeFin: null,
  selectedGroupe: null, selectedGroup2: null,
  selectedRegne: null, selectedPhylum: null,
  selectedClasse: null, selectedOrdre: null,
  selectedFamille: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedDate: null,
  selectedAnnee: null,
}

const mkObs = (cdRef: string, mois: number, count: number) => ({ 'Cd Ref': cdRef, 'An Obs': 2023, 'Mois Obs': mois, 'Nb Obs': count })

const mockCommuneData = new Map([
  ['80021', { nom: 'Abbeville', observations: [mkObs('4001', 3, 5), mkObs('4002', 6, 2)], phenologie: [] }],
  ['80016', { nom: 'Amiens', observations: [mkObs('4001', 3, 12), mkObs('4002', 6, 8)], phenologie: [] }],
])

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001', groupe: 'Oiseaux' }],
  ['4002', { cdRef: '4002', groupe: 'Insectes' }],
])

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: defaultFilters,
  applyFilterEvent: vi.fn(),
}

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => defaultStoreState),
}))

vi.mock('../../../hooks/useChartRamp', () => ({
  useChartRamp: () => ['#2d5016', '#4a7c59'],
}))

vi.mock('../../../hooks/useStableColors', () => ({
  useStableColors: () => ['#2d5016', '#4a7c59'],
}))

vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (obs: unknown[]) => obs,
}))

vi.mock('../NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

// Mode simple = cadran fixe (SVG) : le tooltip est rendu au survol d'un mois, pas via la
// prop `tooltip` de Nivo. Mock conservé (utilisé seulement par le mode empilé).
vi.mock('@nivo/radial-bar', () => ({
  ResponsiveRadialBar: () => <div data-testid="radial-bar" />,
}))

const hoverMonth = async (container: HTMLElement, month: number) => {
  await waitFor(() => {
    expect(container.querySelector(`[data-role="track"][data-month="${month}"]`)).not.toBeNull()
  })
  fireEvent.mouseEnter(container.querySelector(`[data-role="track"][data-month="${month}"]`)!)
  return container.querySelector('.z-50')!
}

describe('RadialBarPhenologie — tooltip miroir comparaison', () => {
  it('rend le tooltip en mode dashboard sans branche comparison', async () => {
    const { container } = render(<RadialBarPhenologie codeZone="80021" />)
    const tip = await hoverMonth(container, 3) // Mars
    expect(tip.textContent).toContain('Observations')
    expect(tip.textContent).not.toContain('Amiens')
  })

  it('rend le tooltip avec branche comparison quand comparisonCode présent', async () => {
    const { container } = render(
      <RadialBarPhenologie
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    const tip = await hoverMonth(container, 3) // Mars
    expect(tip.textContent).toContain('Abbeville')
    expect(tip.textContent).toContain('Amiens')
  })
})
