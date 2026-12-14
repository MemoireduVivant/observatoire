// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import ParallelCoordinatesFamilles from '../ParallelCoordinatesFamilles'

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
  ['4001', { cdRef: '4001', groupe: 'Oiseaux', famille: 'Turdidae', statuts: [] }],
  ['4002', { cdRef: '4002', groupe: 'Insectes', famille: 'Carabidae', statuts: [] }],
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

type ParallelDatum = Record<string, unknown> & { _raw: { famille: string; nb_esp: number; nb_obs: number; nb_statuts_reg: number; nb_mois_actifs: number; nb_annees: number } }
type TooltipFn = (args: { datum: { id: string; data: ParallelDatum; color: string } }) => React.ReactElement
let capturedTooltip: TooltipFn | null = null

vi.mock('@nivo/parallel-coordinates', () => ({
  ResponsiveParallelCoordinates: ({ tooltip }: { tooltip: TooltipFn }) => {
    capturedTooltip = tooltip
    return <div data-testid="parallel-coords" />
  },
}))

describe('ParallelCoordinatesFamilles — tooltip miroir comparaison', () => {
  beforeEach(() => {
    capturedTooltip = null
  })

  const mkDatum = () => ({
    id: 'Turdidae',
    data: {
      id: 'Turdidae',
      famille: 'Turdidae',
      nb_esp: 0.5,
      nb_obs: 0.5,
      nb_statuts: 0,
      nb_mois: 0.5,
      nb_annees: 0.5,
      _raw: { famille: 'Turdidae', nb_esp: 1, nb_obs: 5, nb_statuts_reg: 0, nb_mois_actifs: 1, nb_annees: 1 },
    } as ParallelDatum,
    color: '#2d5016',
  })

  it('rend le chart en mode dashboard sans branche comparison', async () => {
    render(<ParallelCoordinatesFamilles codeZone="80021" />)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(screen.getByTestId('parallel-coords')).toBeDefined()
    expect(capturedTooltip).not.toBeNull()
    const { container } = render(capturedTooltip!({ datum: mkDatum() }))
    expect(container.textContent).toContain('Turdidae')
    expect(container.textContent).not.toContain('Amiens')
  })

  it('rend tooltip avec branche comparison quand comparisonCode présent', async () => {
    render(
      <ParallelCoordinatesFamilles
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(screen.getByTestId('parallel-coords')).toBeDefined()
    expect(capturedTooltip).not.toBeNull()
    const { container } = render(capturedTooltip!({ datum: mkDatum() }))
    expect(container.textContent).toContain('Turdidae')
    expect(container.textContent).toContain('Abbeville')
    expect(container.textContent).toContain('Amiens')
  })
})
