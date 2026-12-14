// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import GroupBubble from '../GroupBubble'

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
  ['4001', { cdRef: '4001', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Passériformes', famille: 'Turdidae', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia' }],
  ['4002', { cdRef: '4002', groupe: 'Insectes', group2: 'Coléoptères', ordre: 'Coléoptères', famille: 'Carabidae', classe: 'Insecta', phylum: 'Arthropoda', regne: 'Animalia' }],
])

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: defaultFilters,
}

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => defaultStoreState),
}))

vi.mock('../../../hooks/useChartInteractions', () => ({
  useChartInteractions: () => ({
    handleChartClick: vi.fn(),
    handleChartHover: vi.fn(),
    isFiltered: () => false,
    isHovered: () => false,
  }),
}))

vi.mock('../../../hooks/useChartRamp', () => ({
  useChartRamp: () => ['#2d5016', '#4a7c59'],
}))

vi.mock('../../../hooks/useStableColors', () => ({
  useStableColors: () => ['#2d5016', '#4a7c59'],
}))

vi.mock('../../../hooks/useDrillBack', () => ({
  useDrillBack: () => {},
}))

vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (obs: unknown[]) => obs,
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type TooltipFn = (args: { id: string; value: number; color: string }) => React.ReactElement
let capturedTooltip: TooltipFn | null = null

vi.mock('@nivo/circle-packing', () => ({
  ResponsiveCirclePacking: ({ tooltip }: { tooltip: TooltipFn }) => {
    capturedTooltip = tooltip
    return <div data-testid="circle-packing" />
  },
}))

describe('GroupBubble — tooltip miroir comparaison', () => {
  beforeEach(() => {
    capturedTooltip = null
  })

  it('rend le chart en mode dashboard sans branche comparison', async () => {
    render(<GroupBubble codeZone="80021" />)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(screen.getByTestId('circle-packing')).toBeDefined()
    expect(capturedTooltip).not.toBeNull()
    const tooltipResult = capturedTooltip!({ id: 'Oiseaux', value: 5, color: '#2d5016' })
    const { container } = render(tooltipResult)
    expect(container.textContent).toContain('Oiseaux')
    expect(container.textContent).not.toContain('Amiens')
  })

  it('rend tooltip avec branche comparison quand comparisonCode présent', async () => {
    render(
      <GroupBubble
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(screen.getByTestId('circle-packing')).toBeDefined()
    expect(capturedTooltip).not.toBeNull()
    const tooltipResult = capturedTooltip!({ id: 'Oiseaux', value: 5, color: '#2d5016' })
    const { container } = render(tooltipResult)
    expect(container.textContent).toContain('Oiseaux')
    expect(container.textContent).toContain('Abbeville')
    expect(container.textContent).toContain('Amiens')
  })
})
