// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import RadarComparaison from '../RadarComparaison'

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
}

const mkObs = (cdRef: string, count: number) => ({ 'Cd Ref': cdRef, 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': count })

const mockCommuneData = new Map([
  ['80021', { nom: 'Abbeville', observations: [mkObs('4001', 5), mkObs('4002', 2)], phenologie: [] }],
  ['80016', { nom: 'Amiens', observations: [mkObs('4001', 10), mkObs('4002', 7)], phenologie: [] }],
])

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001', famille: 'Turdidae', listeRouge: { 'Label Statut': 'VU' } }],
  ['4002', { cdRef: '4002', famille: 'Carabidae', listeRouge: undefined }],
])

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: defaultFilters,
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

type RadarSliceTooltipFn = (args: { index: string | number; data: { id: string; color: string }[] }) => React.ReactElement
let capturedSliceTooltip: RadarSliceTooltipFn | null = null

vi.mock('@nivo/radar', () => ({
  ResponsiveRadar: ({ sliceTooltip }: { sliceTooltip: RadarSliceTooltipFn }) => {
    capturedSliceTooltip = sliceTooltip
    return <div data-testid="radar" />
  },
}))

describe('RadarComparaison — tooltip miroir comparaison', () => {
  beforeEach(() => {
    capturedSliceTooltip = null
  })

  it('rend le chart en mode dashboard sans branche comparison', async () => {
    render(<RadarComparaison codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('radar')).toBeDefined())
    expect(capturedSliceTooltip).not.toBeNull()
    const { container } = render(capturedSliceTooltip!({ index: 'nb_esp', data: [{ id: '80021', color: '#2d5016' }] }))
    expect(container.textContent).toContain('Richesse')
    expect(container.textContent).not.toContain('Amiens')
  })

  it('rend tooltip avec branche comparison quand comparisonCode présent', async () => {
    render(
      <RadarComparaison
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('radar')).toBeDefined())
    expect(capturedSliceTooltip).not.toBeNull()
    const { container } = render(capturedSliceTooltip!({ index: 'nb_esp', data: [{ id: '80021', color: '#2d5016' }] }))
    expect(container.textContent).toContain('Richesse')
    expect(container.textContent).toContain('Abbeville')
    expect(container.textContent).toContain('Amiens')
  })
})
