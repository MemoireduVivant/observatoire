// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import GroupsEvolutionStream from '../GroupsEvolutionStream'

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

const mkObs = (cdRef: string, year: number) => ({ 'Cd Ref': cdRef, 'An Obs': year, 'Mois Obs': 3, 'Nb Obs': 1 })

const mockCommuneData = new Map([
  ['80021', { nom: 'Abbeville', observations: [
    mkObs('4001', 2021), mkObs('4001', 2022), mkObs('4002', 2022),
  ], phenologie: [] }],
  ['80016', { nom: 'Amiens', observations: [
    mkObs('4001', 2021), mkObs('4001', 2022), mkObs('4002', 2022), mkObs('4002', 2023),
  ], phenologie: [] }],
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

vi.mock('../../../hooks/useChartInteractions', () => ({
  useChartInteractions: () => ({ handleChartClick: vi.fn(), isFiltered: () => false }),
}))

vi.mock('../../../hooks/useDrillBack', () => ({
  useDrillBack: () => undefined,
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type Layer = { id: string | number; color: string; data: { value: number }[] }
type TooltipFn = (args: { layer: Layer }) => React.ReactElement
let capturedTooltip: TooltipFn | null = null

vi.mock('@nivo/stream', () => ({
  ResponsiveStream: ({ tooltip }: { tooltip: TooltipFn }) => {
    capturedTooltip = tooltip
    return <div data-testid="stream" />
  },
}))

const layerArg = () => ({
  layer: { id: 'Oiseaux', color: '#2d5016', data: [{ value: 1 }, { value: 1 }] },
})

describe('GroupsEvolutionStream — tooltip miroir comparaison', () => {
  it('rend le tooltip layer en mode dashboard sans branche comparison', async () => {
    capturedTooltip = null
    render(<GroupsEvolutionStream codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('stream')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!(layerArg()))
    expect(out.container.textContent).toContain('Oiseaux')
    expect(out.container.textContent).not.toContain('Amiens')
  })

  it('rend le tooltip layer avec branche comparison quand comparisonCode présent', async () => {
    capturedTooltip = null
    render(
      <GroupsEvolutionStream
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('stream')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!(layerArg()))
    expect(out.container.textContent).toContain('Oiseaux')
    expect(out.container.textContent).toContain('Abbeville')
    expect(out.container.textContent).toContain('Amiens')
  })
})
