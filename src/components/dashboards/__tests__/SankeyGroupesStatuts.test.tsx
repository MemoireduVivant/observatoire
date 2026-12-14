// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import SankeyGroupesStatuts, { noeudLrSankey } from '../SankeyGroupesStatuts'

// Mock ResizeObserver (requis par Nivo)
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

// Mocks store
const mockApplyFilterEvent = vi.fn()

const makeFilters = (overrides: Record<string, unknown> = {}) => ({
  selectedMois: null,
  anneeDebut: null,
  anneeFin: null,
  selectedGroupe: null,
  selectedGroup2: null,
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  ...overrides,
})

const mockCommuneData = new Map([
  ['80021', {
    nom: 'Abbeville',
    observations: [
      { 'Cd Ref': '4001', 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': 5 },
      { 'Cd Ref': '4002', 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': 2 },
    ],
    phenologie: [
      { 'CD REF (pheno!mois!insee)': '4001', 'Mois Obs': 3, 'Nb Obs': 5 },
      { 'CD REF (pheno!mois!insee)': '4002', 'Mois Obs': 3, 'Nb Obs': 2 },
    ],
  }],
])

const mockSpeciesData = new Map([
  ['4001', {
    cdRef: '4001',
    groupe: 'Oiseaux',
    group2: 'Passereaux',
    ordre: 'Passériformes',
    famille: 'Turdidae',
    classe: 'Aves',
    phylum: 'Chordata',
    regne: 'Animalia',
    listeRouge: { 'Code Statut': 'VU', 'Label Statut': 'VU' },
  }],
  ['4002', {
    cdRef: '4002',
    groupe: 'Insectes',
    group2: 'Coléoptères',
    ordre: 'Coléoptères',
    famille: 'Carabidae',
    classe: 'Insecta',
    phylum: 'Arthropoda',
    regne: 'Animalia',
    listeRouge: null,
  }],
])

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: makeFilters(),
  applyFilterEvent: mockApplyFilterEvent,
}

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => defaultStoreState),
}))

vi.mock('../../../hooks/useChartRamp', () => ({
  useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f', '#8fbc8f'],
}))

vi.mock('../../../hooks/useStableColors', () => ({
  useStableColors: (_items: string[]) => ['#2d5016', '#4a7c59', '#cd853f'],
}))

vi.mock('../../../utils/filterUtils', () => ({
  matchesSpeciesFilters: () => true,
  filterObservations: (obs: Array<Record<string, unknown>>, _sp: unknown, filters: Record<string, unknown>) => {
    return obs.filter(o => {
      if (filters.anneeDebut && (o['An Obs'] as number) < (filters.anneeDebut as number)) return false
      if (filters.anneeFin && (o['An Obs'] as number) > (filters.anneeFin as number)) return false
      if (filters.selectedMois) {
        const mois = Array.isArray(filters.selectedMois) ? filters.selectedMois : [filters.selectedMois]
        if (mois.length > 0 && !mois.includes(o['Mois Obs'])) return false
      }
      return true
    })
  },
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

// Capture le onClick et les données passées à ResponsiveSankey
type SankeyClickHandler = (datum: unknown) => void
let capturedOnClick: SankeyClickHandler | null = null
let capturedData: { nodes: { id: string }[]; links: unknown[] } | null = null

vi.mock('@nivo/sankey', () => ({
  ResponsiveSankey: ({
    data,
    onClick,
  }: {
    data: { nodes: { id: string }[]; links: unknown[] }
    onClick?: SankeyClickHandler
  }) => {
    capturedOnClick = onClick ?? null
    capturedData = data
    return (
      <div data-testid="responsive-sankey">
        {data.nodes.length} nœuds / {data.links.length} liens
      </div>
    )
  },
}))

// Helpers pour simuler les datum Nivo
function makeNodeDatum(id: string, color = '#2d5016') {
  return {
    id,
    color,
    value: 2,
    label: id,
    formattedValue: '2',
    depth: 0,
    index: 0,
    layer: 0,
    x0: 0, x1: 10, y0: 0, y1: 50,
    x: 5, y: 25, width: 10, height: 50,
    // Propriété caractéristique d'un nœud (distingue des liens)
    sourceLinks: [],
    targetLinks: [],
  }
}

function makeLinkDatum(sourceId: string, targetId: string, value = 2) {
  return {
    value,
    index: 0,
    pos0: 0, pos1: 0, thickness: 10,
    color: '#2d5016',
    formattedValue: String(value),
    source: makeNodeDatum(sourceId),
    target: makeNodeDatum(targetId),
  }
}

// Import du mock store pour le mettre à jour
import { useAppStore } from '../../../store/useAppStore'

describe('SankeyGroupesStatuts', () => {
  beforeEach(() => {
    mockApplyFilterEvent.mockReset()
    capturedOnClick = null
    capturedData = null
    vi.mocked(useAppStore).mockReturnValue(defaultStoreState as ReturnType<typeof useAppStore>)
  })

  it('affiche ResponsiveSankey avec nœuds et liens quand les données sont valides', async () => {
    render(<SankeyGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-sankey')).toBeDefined()
    })
    // 3 nœuds : Oiseaux, Insectes (groupes), VU, Non évalué (statuts présents)
    // Oiseaux→VU, Insectes→Non évalué
    const text = screen.getByTestId('responsive-sankey').textContent
    expect(text).toContain('nœuds')
    expect(text).toContain('liens')
  })

  it('affiche NoDataAnimation quand communeData est null', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: null,
    } as ReturnType<typeof useAppStore>)
    render(<SankeyGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeDefined()
    })
    expect(screen.getByTestId('no-data').textContent).toContain('Aucune donnée de statut')
  })

  it('affiche NoDataAnimation quand le codeZone ne correspond à aucune commune', async () => {
    render(<SankeyGroupesStatuts codeZone="INCONNU" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeDefined()
    })
  })

  it('affiche le bouton toggle "Non évalué"', async () => {
    render(<SankeyGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-sankey')).toBeDefined()
    })
    expect(screen.getByText(/Masquer.*Non évalué/)).toBeDefined()
  })

  it('le toggle masque les liens "Non évalué" et les retire des nœuds', async () => {
    render(<SankeyGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-sankey')).toBeDefined()
    })

    // Avant toggle : les liens incluent Non évalué
    const linksAvant = capturedData?.links as Array<{ target: string }> | undefined
    const hasNonEvalue = linksAvant?.some(l => l.target === 'Non évalué') ?? false
    expect(hasNonEvalue).toBe(true)

    // Clic sur le bouton toggle
    const toggleBtn = screen.getByText(/Masquer.*Non évalué/)
    fireEvent.click(toggleBtn)

    await waitFor(() => {
      const linksApres = capturedData?.links as Array<{ target: string }> | undefined
      const stillHasNonEvalue = linksApres?.some(l => l.target === 'Non évalué') ?? true
      expect(stillHasNonEvalue).toBe(false)
    })

    // Bouton doit afficher "Afficher"
    expect(screen.getByText(/Afficher.*Non évalué/)).toBeDefined()
  })

  it('click sur un nœud groupe appelle applyFilterEvent avec selectedGroupe', async () => {
    render(<SankeyGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-sankey')).toBeDefined()
    })

    expect(capturedOnClick).not.toBeNull()
    capturedOnClick!(makeNodeDatum('Oiseaux'))

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedGroupe',
      value: 'Oiseaux',
      source: 'SankeyGroupesStatuts',
    })
    expect(mockApplyFilterEvent).toHaveBeenCalledTimes(1)
  })

  it('click sur un nœud LR appelle applyFilterEvent avec selectedRedListCategory', async () => {
    render(<SankeyGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-sankey')).toBeDefined()
    })

    capturedOnClick!(makeNodeDatum('VU'))

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedRedListCategory',
      value: 'VU',
      source: 'SankeyGroupesStatuts',
    })
    expect(mockApplyFilterEvent).toHaveBeenCalledTimes(1)
  })

  it('click sur un lien appelle applyFilterEvent deux fois (groupe + LR)', async () => {
    render(<SankeyGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-sankey')).toBeDefined()
    })

    capturedOnClick!(makeLinkDatum('Oiseaux', 'VU'))

    expect(mockApplyFilterEvent).toHaveBeenCalledTimes(2)
    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedGroupe',
      value: 'Oiseaux',
      source: 'SankeyGroupesStatuts',
    })
    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedRedListCategory',
      value: 'VU',
      source: 'SankeyGroupesStatuts',
    })
  })

  it('avec filtre mois actif, utilise la phenologie (mois correspondant)', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      filters: makeFilters({ selectedMois: [3] }),
    } as ReturnType<typeof useAppStore>)

    render(<SankeyGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      // La phénologie contient les deux espèces en mois 3 → des données attendues
      expect(screen.getByTestId('responsive-sankey')).toBeDefined()
    })
  })

  it('sans filtre mois, utilise les observations', async () => {
    render(<SankeyGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-sankey')).toBeDefined()
    })
    // Les observations contiennent 2 espèces → au moins 2 liens attendus
    const linksCount = (capturedData?.links as unknown[])?.length ?? 0
    expect(linksCount).toBeGreaterThanOrEqual(1)
  })

  it('toggle OFF avec toutes espèces Non évalué : message affiché et bouton toggle toujours visible', async () => {
    // Territoire où toutes les espèces sont "Non évalué"
    const allNonEvalueData = new Map([
      ['80021', {
        nom: 'Abbeville',
        observations: [
          { 'Cd Ref': '5001', 'An Obs': 2023, 'Nb Obs': 3 },
        ],
        phenologie: [],
      }],
    ])
    const allNonEvalueSpecies = new Map([
      ['5001', {
        cdRef: '5001',
        groupe: 'Oiseaux',
        group2: 'Passereaux',
        ordre: 'Passériformes',
        famille: 'Turdidae',
        classe: 'Aves',
        phylum: 'Chordata',
        regne: 'Animalia',
        listeRouge: null, // → "Non évalué"
      }],
    ])
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: allNonEvalueData,
      speciesData: allNonEvalueSpecies,
    } as ReturnType<typeof useAppStore>)

    render(<SankeyGroupesStatuts codeZone="80021" />)

    // Chart visible avec "Non évalué" affiché
    await waitFor(() => {
      expect(screen.getByTestId('responsive-sankey')).toBeDefined()
    })

    // Toggle OFF → toutes les données masquées
    const toggleBtn = screen.getByText(/Masquer.*Non évalué/)
    fireEvent.click(toggleBtn)

    await waitFor(() => {
      // Le bouton toggle est TOUJOURS présent (état non terminal)
      expect(screen.getByText(/Afficher.*Non évalué/)).toBeDefined()
      // Un message d'information s'affiche à la place du chart
      expect(screen.getByText(/Toutes les espèces sont dans la catégorie/)).toBeDefined()
    })

    // Re-toggle ON → chart de retour
    fireEvent.click(screen.getByText(/Afficher.*Non évalué/))
    await waitFor(() => {
      expect(screen.getByTestId('responsive-sankey')).toBeDefined()
    })
  })

  // Story backlog-lr-badge-disparues-infobulle (AC6) : une disparue a son nœud, sous son code.
  // Avant, la liste figée `CR … NA` la rangeait en « Non évalué », et « Masquer "Non évalué" »
  // faisait disparaître la Pie-grièche grise du graphique.
  it('AC6 : une espèce RE a son nœud RE, jamais « Non évalué », et survit au masquage', async () => {
    const speciesRE = new Map(mockSpeciesData)
    speciesRE.set('4001', { ...mockSpeciesData.get('4001')!, listeRouge: { 'Code Statut': 'RE', 'Label Statut': 'Disparue au niveau régional' } })
    vi.mocked(useAppStore).mockReturnValue({ ...defaultStoreState, speciesData: speciesRE } as ReturnType<typeof useAppStore>)
    render(<SankeyGroupesStatuts codeZone="80021" />)
    await waitFor(() => expect(capturedData).not.toBeNull())
    const ids = capturedData!.nodes.map(n => n.id)
    expect(ids).toContain('RE')
    fireEvent.click(document.querySelector('[data-sankey-non-evalue-toggle]')!)
    await waitFor(() => expect(capturedData!.nodes.map(n => n.id)).not.toContain('Non évalué'))
    expect(capturedData!.nodes.map(n => n.id)).toContain('RE')
  })
})

describe('noeudLrSankey', () => {
  it.each(['EX', 'EW', 'RE', 'CR*', 'CR', 'NA'])('garde le code %s', (code) => {
    expect(noeudLrSankey(code)).toBe(code)
  })
  it.each(['', 'NE', 'ZZ', 'Non évalué'])('range %j en « Non évalué »', (code) => {
    expect(noeudLrSankey(code)).toBe('Non évalué')
  })
})

describe('SankeyGroupesStatuts : le retour nomme le niveau où il ramène', () => {
  const libelleRetour = (overrides: Record<string, unknown>) => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      filters: makeFilters(overrides),
      removeFilter: vi.fn(),
    } as unknown as ReturnType<typeof useAppStore>)
    const onDrillChange = vi.fn()
    render(<SankeyGroupesStatuts codeZone="80021" onDrillChange={onDrillChange} />)
    return onDrillChange.mock.calls.at(-1)?.[0]
  }

  it('règne puis embranchement : « Animaux », pas « Chordata »', () => {
    expect(libelleRetour({ selectedRegne: 'Animalia', selectedPhylum: 'Chordata' })).toBe('Animaux')
  })

  it('règne seul, group2 posé hors chaîne : le group2, qui reste filtré après le clic', () => {
    expect(libelleRetour({ selectedRegne: 'Animalia', selectedGroup2: 'Oiseaux' })).toBe('Oiseaux')
  })

  it('règne seul : la racine, « Tous les groupes »', () => {
    expect(libelleRetour({ selectedRegne: 'Animalia' })).toBe('Tous les groupes')
  })

  it('aucun filtre de rang : aucune pilule', () => {
    expect(libelleRetour({})).toBeNull()
  })
})
