// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import TreemapTaxonomique from '../TreemapTaxonomique'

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
  ['4001', { cdRef: '4001', groupe: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passériformes', famille: 'Turdidae' }],
  ['4002', { cdRef: '4002', groupe: 'Insectes', regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coléoptères', famille: 'Carabidae' }],
])

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: defaultFilters,
  applyFilterEvent: vi.fn(),
  isViewLocked: false,
}

/**
 * ⚠️ Le mock DOIT honorer le sélecteur. `useDrillLock` lit `useAppStore(s => s.isViewLocked)` :
 * un mock qui ignore le sélecteur lui rend l'objet d'état COMPLET — truthy — et la treemap se
 * croit en vue figée dans toute cette suite. Elle resterait verte (ces tests ne cliquent jamais,
 * ils n'inspectent que le tooltip), donc l'erreur serait MUETTE jusqu'au premier test de geste
 * ajouté ici.
 */
vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn((sel?: (s: typeof defaultStoreState) => unknown) =>
    typeof sel === 'function' ? sel(defaultStoreState) : defaultStoreState
  ),
}))

vi.mock('../../../hooks/useChartRamp', () => ({
  useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'],
}))

vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (obs: unknown[]) => obs,
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type Node = { id: string; value: number; color: string; formattedValue: string; data: { _level: string } }
type TooltipFn = (args: { node: Node }) => React.ReactElement
let capturedTooltip: TooltipFn | null = null

vi.mock('@nivo/treemap', () => ({
  ResponsiveTreeMap: ({ tooltip }: { tooltip: TooltipFn }) => {
    capturedTooltip = tooltip
    return <div data-testid="treemap" />
  },
}))

describe('TreemapTaxonomique — tooltip miroir comparaison', () => {
  beforeEach(() => {
    capturedTooltip = null
  })

  it('rend le chart en mode dashboard sans branche comparison', async () => {
    render(<TreemapTaxonomique codeZone="80021" />)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(screen.getByTestId('treemap')).toBeDefined()
    expect(capturedTooltip).not.toBeNull()
    const node: Node = { id: 'Animalia', value: 7, color: '#2d5016', formattedValue: '7', data: { _level: 'regne' } }
    const { container } = render(capturedTooltip!({ node }))
    // Série `backlog-noms-fr` (story 4) : « Animaux » en titre, « Animalia » en surtitre.
    expect(container.textContent).toContain('Animaux')
    expect(container.textContent).toContain('Animalia')
    expect(container.textContent).not.toContain('Amiens')
  })

  it('rend tooltip avec branche comparison quand comparisonCode présent', async () => {
    render(
      <TreemapTaxonomique
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(screen.getByTestId('treemap')).toBeDefined()
    expect(capturedTooltip).not.toBeNull()
    const node: Node = { id: 'Animalia', value: 7, color: '#2d5016', formattedValue: '7', data: { _level: 'regne' } }
    const { container } = render(capturedTooltip!({ node }))
    expect(container.textContent).toContain('Animalia')
    expect(container.textContent).toContain('Abbeville')
    expect(container.textContent).toContain('Amiens')
  })
})
