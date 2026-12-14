// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import SankeyGroupesStatuts from '../SankeyGroupesStatuts'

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
  ['4001', { cdRef: '4001', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Passériformes', famille: 'Turdidae', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', listeRouge: { 'Code Statut': 'VU' } }],
  ['4002', { cdRef: '4002', groupe: 'Insectes', group2: 'Coléoptères', ordre: 'Coléoptères', famille: 'Carabidae', classe: 'Insecta', phylum: 'Arthropoda', regne: 'Animalia', listeRouge: undefined }],
])

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: defaultFilters,
  applyFilterEvent: vi.fn(),
  removeFilter: vi.fn(),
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
vi.mock('../../NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type SkNode = { id: string; color: string; value: number }
type SkLink = { source: SkNode; target: SkNode; value: number }
type NodeTooltipFn = (args: { node: SkNode }) => React.ReactElement
type LinkTooltipFn = (args: { link: SkLink }) => React.ReactElement
let capturedNodeTooltip: NodeTooltipFn | null = null
let capturedLinkTooltip: LinkTooltipFn | null = null

vi.mock('@nivo/sankey', () => ({
  ResponsiveSankey: ({ nodeTooltip, linkTooltip }: { nodeTooltip: NodeTooltipFn; linkTooltip: LinkTooltipFn }) => {
    capturedNodeTooltip = nodeTooltip
    capturedLinkTooltip = linkTooltip
    return <div data-testid="sankey" />
  },
}))

describe('SankeyGroupesStatuts — tooltip miroir comparaison', () => {
  beforeEach(() => {
    capturedNodeTooltip = null
    capturedLinkTooltip = null
  })

  it('rend les tooltips en mode dashboard sans branche comparison', async () => {
    render(<SankeyGroupesStatuts codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('sankey')).toBeDefined())
    expect(capturedNodeTooltip).not.toBeNull()
    expect(capturedLinkTooltip).not.toBeNull()
    const nodeRender = render(capturedNodeTooltip!({ node: { id: 'Oiseaux', color: '#2d5016', value: 1 } }))
    expect(nodeRender.container.textContent).toContain('Oiseaux')
    expect(nodeRender.container.textContent).not.toContain('Amiens')
  })

  it('rend les tooltips avec branche comparison quand comparisonCode présent', async () => {
    render(
      <SankeyGroupesStatuts
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('sankey')).toBeDefined())
    expect(capturedNodeTooltip).not.toBeNull()
    expect(capturedLinkTooltip).not.toBeNull()
    const nodeRender = render(capturedNodeTooltip!({ node: { id: 'Oiseaux', color: '#2d5016', value: 1 } }))
    expect(nodeRender.container.textContent).toContain('Oiseaux')
    expect(nodeRender.container.textContent).toContain('Abbeville')
    expect(nodeRender.container.textContent).toContain('Amiens')
    const linkRender = render(capturedLinkTooltip!({
      link: { source: { id: 'Oiseaux', color: '#2d5016', value: 1 }, target: { id: 'VU', color: '#cc0000', value: 1 }, value: 1 }
    }))
    expect(linkRender.container.textContent).toContain('Oiseaux')
    expect(linkRender.container.textContent).toContain('VU')
    expect(linkRender.container.textContent).toContain('Abbeville')
    expect(linkRender.container.textContent).toContain('Amiens')
  })

  // P7 (code review 2026-05-03) — verrou anti-régression : la branche comparison doit
  // afficher la VALEUR numérique du territoire comparé (et pas juste le label).
  // Sans cet assert, une `comparisonMaps.nodeMap` mal construite (toutes valeurs null →
  // « Non observé » partout) passerait silencieusement les tests précédents.
  it('affiche la valeur numérique correcte du territoire comparé (1 espèce Oiseau côté Amiens)', async () => {
    render(
      <SankeyGroupesStatuts
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('sankey')).toBeDefined())
    expect(capturedNodeTooltip).not.toBeNull()
    // Tooltip Oiseaux : Abbeville = 1 espèce (4001), Amiens = 1 espèce (4001).
    // Les deux territoires partagent l'unique Oiseau → on attend `1 espèce` au moins 2 fois (courant + miroir)
    // et surtout PAS « Non observé » pour Amiens (qui prouverait que la map est vide).
    const nodeRender = render(capturedNodeTooltip!({ node: { id: 'Oiseaux', color: '#2d5016', value: 1 } }))
    expect(nodeRender.container.textContent).not.toContain('Non observé')
    // Vérifie que la valeur numérique du miroir est bien rendue à côté du label Amiens
    expect(nodeRender.container.textContent).toMatch(/1[\s ]espèces?.*Amiens/s)
  })
})
