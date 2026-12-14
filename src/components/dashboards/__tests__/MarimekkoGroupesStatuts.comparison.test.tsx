// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import MarimekkoGroupesStatuts from '../MarimekkoGroupesStatuts'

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

const mkObs = (cdRef: string) => ({ 'Cd Ref': cdRef, 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': 1 })

const mockCommuneData = new Map([
  ['80021', { nom: 'Abbeville', observations: [mkObs('4001'), mkObs('4002')], phenologie: [] }],
  ['80016', { nom: 'Amiens', observations: [mkObs('4001'), mkObs('4002'), mkObs('4003')], phenologie: [] }],
])

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001', groupe: 'Oiseaux', group2: 'Passereaux', ordre: '', famille: '', listeRouge: { 'Code Statut': 'VU' } }],
  ['4002', { cdRef: '4002', groupe: 'Insectes', group2: '', ordre: '', famille: '', listeRouge: { 'Code Statut': 'LC' } }],
  ['4003', { cdRef: '4003', groupe: 'Oiseaux', group2: 'Passereaux', ordre: '', famille: '', listeRouge: { 'Code Statut': 'EN' } }],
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

vi.mock('../NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type Bar = { color: string; id: string | number; datum: { id: string; value: number; data: Record<string, number> } }
type TooltipFn = (args: { bar: Bar }) => React.ReactElement
let capturedTooltip: TooltipFn | null = null

vi.mock('@nivo/marimekko', () => ({
  ResponsiveMarimekko: ({ tooltip }: { tooltip: TooltipFn }) => {
    capturedTooltip = tooltip
    return <div data-testid="marimekko" />
  },
}))

const arg = (groupe: string, lr: string) => ({
  bar: {
    color: '#2d5016',
    id: lr,
    datum: { id: groupe, value: 2, data: { CR: 0, EN: 0, VU: 1, NT: 0, LC: 1, DD: 0, NA: 0, 'Non évalué': 0 } as Record<string, number> },
  },
})

describe('MarimekkoGroupesStatuts — tooltip miroir comparaison', () => {
  it('rend le tooltip en mode dashboard sans branche comparison', async () => {
    capturedTooltip = null
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('marimekko')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!(arg('Oiseaux', 'VU')))
    expect(out.container.textContent).toContain('Oiseaux')
    expect(out.container.textContent).not.toContain('Amiens')
  })

  it('rend le tooltip avec branche comparison quand comparisonCode présent', async () => {
    capturedTooltip = null
    render(
      <MarimekkoGroupesStatuts
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('marimekko')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!(arg('Oiseaux', 'VU')))
    expect(out.container.textContent).toContain('Oiseaux')
    expect(out.container.textContent).toContain('Abbeville')
    expect(out.container.textContent).toContain('Amiens')
  })
})
