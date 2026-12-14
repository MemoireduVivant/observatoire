// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import ChordGroupesStatuts from '../ChordGroupesStatuts'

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
  ['4001', { cdRef: '4001', groupe: 'Oiseaux', group2: 'Passereaux', listeRouge: { 'Code Statut': 'VU' } }],
  ['4002', { cdRef: '4002', groupe: 'Insectes', group2: 'Coléoptères', listeRouge: undefined }],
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

type Arc = { id: string; color: string; value: number }
type Ribbon = { source: Arc; target: Arc }
type ArcTooltipFn = (args: { arc: Arc }) => React.ReactElement
type RibbonTooltipFn = (args: { ribbon: Ribbon }) => React.ReactElement
let capturedArcTooltip: ArcTooltipFn | null = null
let capturedRibbonTooltip: RibbonTooltipFn | null = null

vi.mock('@nivo/chord', () => ({
  ResponsiveChord: ({ arcTooltip, ribbonTooltip }: { arcTooltip: ArcTooltipFn; ribbonTooltip: RibbonTooltipFn }) => {
    capturedArcTooltip = arcTooltip
    capturedRibbonTooltip = ribbonTooltip
    return <div data-testid="chord" />
  },
}))

describe('ChordGroupesStatuts — tooltip miroir comparaison', () => {
  beforeEach(() => {
    capturedArcTooltip = null
    capturedRibbonTooltip = null
  })

  it('rend les tooltips en mode dashboard sans branche comparison', async () => {
    render(<ChordGroupesStatuts codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('chord')).toBeDefined())
    expect(capturedArcTooltip).not.toBeNull()
    expect(capturedRibbonTooltip).not.toBeNull()
    const arcRender = render(capturedArcTooltip!({ arc: { id: 'Oiseaux', color: '#2d5016', value: 1 } }))
    expect(arcRender.container.textContent).toContain('Oiseaux')
    expect(arcRender.container.textContent).not.toContain('Amiens')
  })

  it('rend les tooltips avec branche comparison quand comparisonCode présent', async () => {
    render(
      <ChordGroupesStatuts
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('chord')).toBeDefined())
    expect(capturedArcTooltip).not.toBeNull()
    expect(capturedRibbonTooltip).not.toBeNull()
    const arcRender = render(capturedArcTooltip!({ arc: { id: 'Oiseaux', color: '#2d5016', value: 1 } }))
    expect(arcRender.container.textContent).toContain('Oiseaux')
    expect(arcRender.container.textContent).toContain('Abbeville')
    expect(arcRender.container.textContent).toContain('Amiens')
    const ribbonRender = render(capturedRibbonTooltip!({
      ribbon: {
        source: { id: 'Oiseaux', color: '#2d5016', value: 1 },
        target: { id: 'VU', color: '#cc0000', value: 1 },
      },
    }))
    expect(ribbonRender.container.textContent).toContain('Oiseaux')
    expect(ribbonRender.container.textContent).toContain('VU')
    expect(ribbonRender.container.textContent).toContain('Abbeville')
    expect(ribbonRender.container.textContent).toContain('Amiens')
  })
})
