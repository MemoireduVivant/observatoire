// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import MarimekkoGroupesStatuts from '../MarimekkoGroupesStatuts'

// Mock ResizeObserver (requis par Nivo)
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

// Mocks store
const mockApplyFilterEvent = vi.fn()
const mockRemoveFilter = vi.fn()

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
      { 'Cd Ref': '4003', 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': 1 },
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
    listeRouge: { 'Code Statut': 'LC', 'Label Statut': 'LC' },
  }],
  ['4003', {
    cdRef: '4003',
    groupe: 'Insectes',
    group2: 'Diptères',
    ordre: 'Diptères',
    famille: 'Culicidae',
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
  removeFilter: mockRemoveFilter,
}

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => defaultStoreState),
}))

vi.mock('../../../hooks/useDrillBack', () => ({
  useDrillBack: vi.fn(),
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

// Capture le onClick et les données passées à ResponsiveMarimekko
type MarimekkoClickHandler = (datum: unknown) => void
let capturedOnClick: MarimekkoClickHandler | null = null
let capturedData: unknown[] | null = null

vi.mock('@nivo/marimekko', () => ({
  ResponsiveMarimekko: ({
    data,
    onClick,
  }: {
    data: unknown[]
    onClick?: MarimekkoClickHandler
  }) => {
    capturedOnClick = onClick ?? null
    capturedData = data
    return (
      <div data-testid="responsive-marimekko">
        {data.length} groupes
      </div>
    )
  },
}))

// Helper pour simuler un datum de clic Marimekko (BarDatum)
function makeBarDatum(groupeId: string, lrCategory: string, value = 2) {
  return {
    id: lrCategory,          // dimension id = LR category
    key: `${groupeId}.${lrCategory}`,
    value,
    formattedValue: String(value),
    color: '#74c476',
    borderColor: '#000',
    borderWidth: 1,
    x: 0, y: 0, width: 50, height: 50,
    fill: undefined,
    dimension: { id: lrCategory, value: lrCategory },
    datum: {
      index: 0,
      id: groupeId,          // bar id = groupe
      value: 5,              // total thickness
      data: { id: groupeId, thickness: 5, CR: 0, EN: 0, VU: 2, NT: 0, LC: 2, DD: 0, NA: 0, 'Non évalué': 1 },
      x: 0, y: 0, width: 100, height: 500,
      dimensions: [],
    },
  }
}

import { useAppStore } from '../../../store/useAppStore'
import { useDrillBack } from '../../../hooks/useDrillBack'

describe('MarimekkoGroupesStatuts', () => {
  beforeEach(() => {
    mockApplyFilterEvent.mockReset()
    mockRemoveFilter.mockReset()
    capturedOnClick = null
    capturedData = null
    vi.mocked(useAppStore).mockReturnValue(defaultStoreState as ReturnType<typeof useAppStore>)
    vi.mocked(useDrillBack).mockReset()
  })

  it('affiche ResponsiveMarimekko avec les groupes quand les données sont valides', async () => {
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })
    // 2 groupes : Oiseaux et Insectes
    expect(screen.getByTestId('responsive-marimekko').textContent).toContain('2 groupes')
  })

  it('affiche NoDataAnimation quand communeData est null', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: null,
    } as ReturnType<typeof useAppStore>)
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeDefined()
    })
    expect(screen.getByTestId('no-data').textContent).toContain('Aucune donnée disponible')
  })

  it('affiche NoDataAnimation quand le codeZone ne correspond à aucune commune', async () => {
    render(<MarimekkoGroupesStatuts codeZone="INCONNU" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeDefined()
    })
  })

  it('calcule thickness correct : Insectes = 2 espèces (4002 LC + 4003 Non évalué)', async () => {
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })
    const data = capturedData as Array<{ id: string; thickness: number }>
    const insectes = data.find(d => d.id === 'Insectes')
    expect(insectes?.thickness).toBe(2)
  })

  it('calcule thickness correct : Oiseaux = 1 espèce (4001 VU)', async () => {
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })
    const data = capturedData as Array<{ id: string; thickness: number }>
    const oiseaux = data.find(d => d.id === 'Oiseaux')
    expect(oiseaux?.thickness).toBe(1)
  })

  it('catégorie LR fallback : espèce sans listeRouge → "Non évalué"', async () => {
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })
    const data = capturedData as Array<{ id: string; 'Non évalué': number }>
    const insectes = data.find(d => d.id === 'Insectes')
    expect(insectes?.['Non évalué']).toBe(1)
  })

  it('tri décroissant par thickness : Insectes (2) avant Oiseaux (1)', async () => {
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })
    const data = capturedData as Array<{ id: string; thickness: number }>
    expect(data[0].id).toBe('Insectes')
    expect(data[1].id).toBe('Oiseaux')
  })

  it('click sur segment appelle applyFilterEvent avec selectedGroupe (niveau groupe1)', async () => {
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })

    expect(capturedOnClick).not.toBeNull()
    capturedOnClick!(makeBarDatum('Oiseaux', 'VU'))

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedGroupe',
      value: 'Oiseaux',
      source: 'MarimekkoGroupesStatuts',
    })
  })

  it('click sur segment appelle applyFilterEvent avec selectedRedListCategory', async () => {
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })

    capturedOnClick!(makeBarDatum('Oiseaux', 'VU'))

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedRedListCategory',
      value: 'VU',
      source: 'MarimekkoGroupesStatuts',
    })
  })

  it('click sur segment appelle applyFilterEvent deux fois (groupe + LR)', async () => {
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })

    capturedOnClick!(makeBarDatum('Insectes', 'LC'))
    expect(mockApplyFilterEvent).toHaveBeenCalledTimes(2)
  })

  it('avec filtre mois actif, utilise la phénologie (branche selectedMonthNumbers)', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      filters: makeFilters({ selectedMois: [3] }),
    } as ReturnType<typeof useAppStore>)

    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      // La phénologie contient 4001 et 4002 en mois 3
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })
    // 2 espèces → 2 groupes distincts
    expect(screen.getByTestId('responsive-marimekko').textContent).toContain('2 groupes')
  })

  it('sans filtre mois, utilise les observations', async () => {
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })
    // 3 observations (4001, 4002, 4003) → 2 groupes
    expect(screen.getByTestId('responsive-marimekko').textContent).toContain('2 groupes')
  })

  it('filtre anneeDebut exclut les observations antérieures', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      filters: makeFilters({ anneeDebut: 2024 }),
    } as ReturnType<typeof useAppStore>)

    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      // toutes les observations sont en 2023 < 2024 → aucune espèce → no-data
      expect(screen.getByTestId('no-data')).toBeDefined()
    })
  })

  it('filtre anneeFin exclut les observations postérieures', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      filters: makeFilters({ anneeFin: 2022 }),
    } as ReturnType<typeof useAppStore>)

    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      // toutes les observations sont en 2023 > 2022 → aucune espèce → no-data
      expect(screen.getByTestId('no-data')).toBeDefined()
    })
  })

  it('filtre anneeDebut+anneeFin inclusif conserve les observations dans la plage', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      filters: makeFilters({ anneeDebut: 2023, anneeFin: 2023 }),
    } as ReturnType<typeof useAppStore>)

    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })
    // 2023 dans [2023, 2023] → 3 observations, 2 groupes
    expect(screen.getByTestId('responsive-marimekko').textContent).toContain('2 groupes')
  })

  // === Drill-down ===

  it('avec selectedGroupe actif, click applique selectedGroup2 (niveau group2)', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      filters: makeFilters({ selectedGroupe: 'Insectes' }),
    } as ReturnType<typeof useAppStore>)

    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })

    capturedOnClick!(makeBarDatum('Coléoptères', 'LC'))

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedGroup2',
      value: 'Coléoptères',
      source: 'MarimekkoGroupesStatuts',
    })
  })

  it('avec selectedGroup2 actif, click applique selectedOrdre (niveau ordre)', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      filters: makeFilters({ selectedGroupe: 'Insectes', selectedGroup2: 'Coléoptères' }),
    } as ReturnType<typeof useAppStore>)

    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })

    capturedOnClick!(makeBarDatum('Coléoptères', 'LC'))

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedOrdre',
      value: 'Coléoptères',
      source: 'MarimekkoGroupesStatuts',
    })
  })

  it('avec selectedOrdre actif, click applique selectedFamille (niveau famille)', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      filters: makeFilters({ selectedGroupe: 'Insectes', selectedGroup2: 'Coléoptères', selectedOrdre: 'Coléoptères' }),
    } as ReturnType<typeof useAppStore>)

    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })

    capturedOnClick!(makeBarDatum('Carabidae', 'LC'))

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedFamille',
      value: 'Carabidae',
      source: 'MarimekkoGroupesStatuts',
    })
  })

  it('useDrillBack est appelé avec onDrillChange', async () => {
    const onDrillChange = vi.fn()
    render(<MarimekkoGroupesStatuts codeZone="80021" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })
    expect(useDrillBack).toHaveBeenCalledWith(onDrillChange)
  })

  it('avec selectedGroupe actif, les données sont groupées par group2 (et non par groupe)', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      filters: makeFilters({ selectedGroupe: 'Insectes' }),
    } as ReturnType<typeof useAppStore>)

    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-marimekko')).toBeDefined()
    })

    // Groupement par group2 : Passereaux (4001), Coléoptères (4002), Diptères (4003)
    const data = capturedData as Array<{ id: string; thickness: number }>
    const ids = data.map(d => d.id)
    expect(ids).toContain('Coléoptères')
    expect(ids).toContain('Diptères')
    expect(ids).toContain('Passereaux')
    // Les labels groupe1 ne doivent PAS apparaître comme ids
    expect(ids).not.toContain('Insectes')
    expect(ids).not.toContain('Oiseaux')
  })
})

// Story backlog-lr-badge-disparues-infobulle (AC6, AC7) : une disparue a son segment, sous son
// code ; la légende ne la nomme que si le territoire en porte.
describe('MarimekkoGroupesStatuts : disparues', () => {
  beforeEach(() => {
    capturedData = null
  })

  it('AC6 : une espèce RE compte dans le segment RE, jamais dans « Non évalué »', async () => {
    const speciesRE = new Map(mockSpeciesData)
    speciesRE.set('4001', { ...mockSpeciesData.get('4001')!, listeRouge: { 'Code Statut': 'RE', 'Label Statut': 'Disparue au niveau régional' } })
    vi.mocked(useAppStore).mockReturnValue({ ...defaultStoreState, speciesData: speciesRE } as ReturnType<typeof useAppStore>)
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => expect(capturedData).not.toBeNull())
    const oiseaux = (capturedData as Array<Record<string, number | string>>).find(e => e.id === 'Oiseaux')!
    expect(oiseaux.RE).toBe(1)
    expect(oiseaux['Non évalué']).toBe(0)
    expect(screen.getByText('RE')).toBeInTheDocument()
  })

  it('AC7 (AC négatif) : sans disparue, la légende ne gagne aucune entrée', async () => {
    vi.mocked(useAppStore).mockReturnValue(defaultStoreState as ReturnType<typeof useAppStore>)
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => expect(capturedData).not.toBeNull())
    for (const code of ['EX', 'EW', 'RE', 'CR*']) expect(screen.queryByText(code)).not.toBeInTheDocument()
    expect(screen.getByText('CR')).toBeInTheDocument()
  })
})
