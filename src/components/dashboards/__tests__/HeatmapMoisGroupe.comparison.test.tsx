// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import HeatmapMoisGroupe from '../HeatmapMoisGroupe'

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
  ['80021', { nom: 'Abbeville', observations: [
    mkObs('4001', 3, 5), mkObs('4002', 6, 2),
  ], phenologie: [] }],
  ['80016', { nom: 'Amiens', observations: [
    mkObs('4001', 3, 12), mkObs('4002', 6, 8),
  ], phenologie: [] }],
])

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001', groupe: 'Oiseaux', group2: '', ordre: '', famille: '' }],
  ['4002', { cdRef: '4002', groupe: 'Insectes', group2: '', ordre: '', famille: '' }],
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

vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (obs: unknown[]) => obs,
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type Cell = { color: string; serieId: string; data: { x: string; y: number; rawY: number } }
type TooltipFn = (args: { cell: Cell }) => React.ReactElement
let capturedTooltip: TooltipFn | null = null

vi.mock('@nivo/heatmap', () => ({
  ResponsiveHeatMap: ({ tooltip }: { tooltip: TooltipFn }) => {
    capturedTooltip = tooltip
    return <div data-testid="heatmap" />
  },
}))

const cellArg = () => ({
  cell: { color: '#2d5016', serieId: 'Oiseaux', data: { x: 'Mars', y: 1.79, rawY: 5 } },
})

describe('HeatmapMoisGroupe — tooltip miroir comparaison', () => {
  it('rend le tooltip en mode dashboard sans branche comparison', async () => {
    capturedTooltip = null
    render(<HeatmapMoisGroupe codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('heatmap')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!(cellArg()))
    expect(out.container.textContent).toContain('Oiseaux')
    expect(out.container.textContent).not.toContain('Amiens')
  })

  it('rend le tooltip avec branche comparison quand comparisonCode présent', async () => {
    capturedTooltip = null
    render(
      <HeatmapMoisGroupe
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('heatmap')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!(cellArg()))
    expect(out.container.textContent).toContain('Oiseaux')
    expect(out.container.textContent).toContain('Abbeville')
    expect(out.container.textContent).toContain('Amiens')
  })
})
