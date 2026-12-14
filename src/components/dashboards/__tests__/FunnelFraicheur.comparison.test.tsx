// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import FunnelFraicheur from '../FunnelFraicheur'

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

const currentYear = new Date().getFullYear()
const mkObs = (cdRef: string, year: number) => ({ 'Cd Ref': cdRef, 'An Obs': year, 'Mois Obs': 3, 'Nb Obs': 1 })

const mockCommuneData = new Map([
  ['80021', { nom: 'Abbeville', observations: [
    mkObs('4001', currentYear - 20), mkObs('4002', currentYear - 8),
  ], phenologie: [] }],
  ['80016', { nom: 'Amiens', observations: [
    mkObs('4001', currentYear - 15), mkObs('4002', currentYear - 4), mkObs('4003', currentYear),
  ], phenologie: [] }],
])

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001' }],
  ['4002', { cdRef: '4002' }],
  ['4003', { cdRef: '4003' }],
])

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: defaultFilters,
  applyYearRangeEvent: vi.fn(),
}

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn((selector: (s: typeof defaultStoreState) => unknown) => selector(defaultStoreState)),
}))

vi.mock('../../../hooks/useChartRamp', () => ({
  useChartRamp: () => ['#2d5016', '#4a7c59'],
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

type Part = { data: { id: string; value: number; label: string }; color: string }
type TooltipFn = (args: { part: Part }) => React.ReactElement
let capturedTooltip: TooltipFn | null = null

vi.mock('@nivo/funnel', () => ({
  ResponsiveFunnel: ({ tooltip }: { tooltip: TooltipFn }) => {
    capturedTooltip = tooltip
    return <div data-testid="funnel" />
  },
}))

describe('FunnelFraicheur — tooltip miroir comparaison', () => {
  it('rend le tooltip en mode dashboard sans branche comparison', async () => {
    capturedTooltip = null
    render(<FunnelFraicheur codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('funnel')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!({ part: { color: '#2d5016', data: { id: '10a-1', value: 1, label: '10 dernières années (1)' } } }))
    expect(out.container.textContent).toContain('10 dernières années')
    expect(out.container.textContent).not.toContain('Amiens')
  })

  it('rend le tooltip avec branche comparison quand comparisonCode présent', async () => {
    capturedTooltip = null
    render(
      <FunnelFraicheur
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('funnel')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!({ part: { color: '#2d5016', data: { id: '10a-1', value: 1, label: '10 dernières années (1)' } } }))
    expect(out.container.textContent).toContain('10 dernières années')
    expect(out.container.textContent).toContain('Abbeville')
    expect(out.container.textContent).toContain('Amiens')
  })

  it('préfixe la rétention avec le label courant en mode comparaison (D2)', async () => {
    capturedTooltip = null
    render(
      <FunnelFraicheur
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('funnel')).toBeDefined())
    const out = render(capturedTooltip!({ part: { color: '#2d5016', data: { id: '10a-1', value: 1, label: '10 dernières années (1)' } } }))
    // Doit afficher "X % de rétention ← Abbeville" pour lever l'ambiguïté avec le compte miroir
    expect(out.container.textContent).toMatch(/% de rétention ← Abbeville/)
  })

  it('n\'ajoute PAS le préfixe rétention en mode dashboard sans comparison', async () => {
    capturedTooltip = null
    render(<FunnelFraicheur codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('funnel')).toBeDefined())
    const out = render(capturedTooltip!({ part: { color: '#2d5016', data: { id: '10a-1', value: 1, label: '10 dernières années (1)' } } }))
    // Pas de préfixe "← X" en mode simple
    expect(out.container.textContent).toMatch(/% de rétention/)
    expect(out.container.textContent).not.toMatch(/% de rétention ←/)
  })
})
