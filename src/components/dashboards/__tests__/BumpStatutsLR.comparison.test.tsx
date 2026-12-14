// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import BumpStatutsLR from '../BumpStatutsLR'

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
    mkObs('4001', 2021), mkObs('4001', 2022),
    mkObs('4002', 2021), mkObs('4002', 2022),
  ], phenologie: [] }],
  ['80016', { nom: 'Amiens', observations: [
    mkObs('4001', 2021), mkObs('4001', 2022),
    mkObs('4002', 2021), mkObs('4002', 2022),
    mkObs('4003', 2021), mkObs('4003', 2022),
  ], phenologie: [] }],
])

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001', listeRouge: { 'Code Statut': 'VU', 'Label Statut': 'Vulnérable' } }],
  ['4002', { cdRef: '4002', listeRouge: { 'Code Statut': 'LC', 'Label Statut': 'Préoccupation mineure' } }],
  ['4003', { cdRef: '4003', listeRouge: { 'Code Statut': 'EN', 'Label Statut': 'En danger' } }],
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

vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (obs: unknown[]) => obs,
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type Point = { seriesId: string | number; seriesColor: string; data: { x: number; y: number } }
type TooltipFn = (args: { point: Point }) => React.ReactElement
let capturedTooltip: TooltipFn | null = null

vi.mock('@nivo/line', () => ({
  ResponsiveLine: ({ tooltip }: { tooltip: TooltipFn }) => {
    capturedTooltip = tooltip
    return <div data-testid="line" />
  },
  isPoint: () => true,
}))

describe('BumpStatutsLR — tooltip miroir comparaison', () => {
  it('rend le tooltip en mode dashboard sans branche comparison', async () => {
    capturedTooltip = null
    render(<BumpStatutsLR codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('line')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!({ point: { seriesId: 'VU', seriesColor: '#cc0000', data: { x: 2022, y: 1 } } }))
    expect(out.container.textContent).toContain('VU')
    expect(out.container.textContent).not.toContain('Amiens')
  })

  it('rend le tooltip avec branche comparison quand comparisonCode présent', async () => {
    capturedTooltip = null
    render(
      <BumpStatutsLR
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('line')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!({ point: { seriesId: 'VU', seriesColor: '#cc0000', data: { x: 2022, y: 1 } } }))
    expect(out.container.textContent).toContain('VU')
    expect(out.container.textContent).toContain('Abbeville')
    expect(out.container.textContent).toContain('Amiens')
  })

  it('affiche l\'année sans séparateur de milliers FR (P2 — String(year))', async () => {
    capturedTooltip = null
    render(<BumpStatutsLR codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('line')).toBeDefined())
    const out = render(capturedTooltip!({ point: { seriesId: 'VU', seriesColor: '#cc0000', data: { x: 2022, y: 1 } } }))
    // Année doit apparaître brute "2022", pas "2 022" (espace narrow U+202F inséré par toLocaleString fr-FR)
    expect(out.container.textContent).toContain('2022')
    expect(out.container.textContent).not.toMatch(/2[\s  ]022/)
  })
})
