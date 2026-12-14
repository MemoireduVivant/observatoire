// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import WaffleStatutsConservation from '../WaffleStatutsConservation'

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
  excludeIncompleteYear: false,
}

const mkObs = (cdRef: string, count: number) => ({ 'Cd Ref': cdRef, 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': count })

const mockCommuneData = new Map([
  ['80021', { nom: 'Abbeville', observations: [mkObs('4001', 5), mkObs('4002', 2)], phenologie: [] }],
  ['80016', { nom: 'Amiens', observations: [mkObs('4001', 10), mkObs('4002', 7)], phenologie: [] }],
])

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001', listeRouge: { 'Label Statut': 'Vulnérable' } }],
  ['4002', { cdRef: '4002', listeRouge: { 'Label Statut': 'Préoccupation mineure' } }],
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

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type Datum = { id: string; value: number; color: string }
type TooltipFn = (args: { data: Datum }) => React.ReactElement
let capturedTooltip: TooltipFn | null = null

vi.mock('@nivo/waffle', () => ({
  ResponsiveWaffle: ({ tooltip }: { tooltip: TooltipFn }) => {
    capturedTooltip = tooltip
    return <div data-testid="waffle" />
  },
}))

describe('WaffleStatutsConservation — tooltip miroir comparaison', () => {
  it('rend le tooltip en mode dashboard sans branche comparison', async () => {
    capturedTooltip = null
    render(<WaffleStatutsConservation codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('waffle')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!({ data: { id: 'Vulnérable', value: 1, color: '#2d5016' } }))
    expect(out.container.textContent).toContain('Vulnérable')
    expect(out.container.textContent).not.toContain('Amiens')
  })

  it('rend le tooltip avec branche comparison quand comparisonCode présent', async () => {
    capturedTooltip = null
    render(
      <WaffleStatutsConservation
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('waffle')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!({ data: { id: 'Vulnérable', value: 1, color: '#2d5016' } }))
    expect(out.container.textContent).toContain('Vulnérable')
    expect(out.container.textContent).toContain('Abbeville')
    expect(out.container.textContent).toContain('Amiens')
  })
})
