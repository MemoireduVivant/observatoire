// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock ResizeObserver (requis par Nivo)
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

// Mock NoDataAnimation
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

// Capture données et onClick transmis à ResponsivePie
type PieClickHandler = (datum: { id: string | number; label: string | number; value: number; color: string }) => void
let capturedOnClick: PieClickHandler | null = null
let capturedData: Array<{ id: string }> | null = null

vi.mock('@nivo/pie', () => ({
  ResponsivePie: ({
    data,
    onClick,
  }: {
    data: Array<{ id: string }>
    onClick?: PieClickHandler
  }) => {
    capturedOnClick = onClick ?? null
    capturedData = data
    return (
      <div data-testid="responsive-pie">
        {data.map(d => d.id).join(',')}
      </div>
    )
  },
}))

// Mock du store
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
      { 'Cd Ref': '4001', 'Nb Obs': 500, 'An Obs': 2024, 'Mois Obs': 4 },
      { 'Cd Ref': '4002', 'Nb Obs': 300, 'An Obs': 2024, 'Mois Obs': 7 },
      { 'Cd Ref': '4003', 'Nb Obs': 5,   'An Obs': 2023, 'Mois Obs': 2 }, // < 2% → 'Autres'
    ],
    phenologie: [],
  }],
])

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001', groupe: 'Oiseaux',      group2: 'Passereaux',    ordre: 'Passeriformes', famille: 'Fringillidae', listeRouge: null }],
  ['4002', { cdRef: '4002', groupe: 'Insectes',     group2: 'Coléoptères',   ordre: 'Coleoptera',    famille: 'Carabidae',    listeRouge: null }],
  ['4003', { cdRef: '4003', groupe: 'Gastéropodes', group2: 'Limaces',       ordre: 'Stylommatophora', famille: 'Limacidae',  listeRouge: null }], // 5/805 ≈ 0.6% < 2%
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

// filterObservations passe-à-travers par défaut
vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: vi.fn((_obs: unknown[], _sp: unknown, _f: unknown) => _obs),
}))

// Import après les mocks
import PieGroupes from '../PieGroupes'
import { useAppStore } from '../../../store/useAppStore'
import { filterObservations } from '../../../utils/filterUtils'

beforeEach(() => {
  vi.mocked(useAppStore).mockReturnValue(defaultStoreState as ReturnType<typeof useAppStore>)
  vi.mocked(filterObservations).mockImplementation((_obs: unknown[], _sp: unknown, _f: unknown) => _obs as ReturnType<typeof filterObservations>)
  mockApplyFilterEvent.mockClear()
  capturedOnClick = null
  capturedData = null
})

describe('PieGroupes', () => {
  it('affiche le chart avec données valides', async () => {
    render(<PieGroupes codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-pie')).toBeInTheDocument()
    })
  })

  it('fusionne Gastéropodes (< 2%) dans Autres et garde Oiseaux et Insectes', async () => {
    render(<PieGroupes codeZone="80021" />)
    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })
    const ids = capturedData!.map(d => d.id)
    expect(ids).toContain('Oiseaux')
    expect(ids).toContain('Insectes')
    expect(ids).toContain('Autres')
    expect(ids).not.toContain('Gastéropodes')
  })

  it('trie les groupes par valeur décroissante (Oiseaux avant Insectes)', async () => {
    render(<PieGroupes codeZone="80021" />)
    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })
    const mainGroups = capturedData!.filter(d => d.id !== 'Autres')
    expect(mainGroups[0].id).toBe('Oiseaux')   // 500 > 300
    expect(mainGroups[1].id).toBe('Insectes')
  })

  it('affiche NoDataAnimation quand communeData est null', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: null,
    } as ReturnType<typeof useAppStore>)

    render(<PieGroupes codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  it('affiche NoDataAnimation quand codeZone est inconnu', async () => {
    render(<PieGroupes codeZone="INCONNU" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  it('affiche NoDataAnimation quand les observations sont vides', async () => {
    vi.mocked(filterObservations).mockReturnValueOnce([] as ReturnType<typeof filterObservations>)

    render(<PieGroupes codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  it('affiche NoDataAnimation quand total vaut zéro', async () => {
    const zeroData = new Map([
      ['80021', {
        nom: 'Abbeville',
        observations: [
          { 'Cd Ref': '9999', 'Nb Obs': 0, 'An Obs': 2024, 'Mois Obs': 1 },
        ],
        phenologie: [],
      }],
    ])
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: zeroData,
    } as ReturnType<typeof useAppStore>)

    render(<PieGroupes codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  it('appelle applyFilterEvent avec selectedGroupe quand on clique sur une tranche réelle', async () => {
    render(<PieGroupes codeZone="80021" />)
    await waitFor(() => {
      expect(capturedOnClick).not.toBeNull()
    })

    capturedOnClick!({ id: 'Oiseaux', label: 'Oiseaux', value: 500, color: '#2d5016' })

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedGroupe',
      value: 'Oiseaux',
      source: 'PieGroupes',
    })
  })

  it('ne déclenche PAS applyFilterEvent quand on clique sur "Autres"', async () => {
    render(<PieGroupes codeZone="80021" />)
    await waitFor(() => {
      expect(capturedOnClick).not.toBeNull()
    })

    capturedOnClick!({ id: 'Autres', label: 'Autres', value: 5, color: '#aaaaaa' })

    expect(mockApplyFilterEvent).not.toHaveBeenCalled()
  })

  it('réinitialise pieData à null quand on passe à un codeZone inconnu (stale data inter-zones)', async () => {
    const { rerender } = render(<PieGroupes codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-pie')).toBeInTheDocument()
    })

    rerender(<PieGroupes codeZone="INCONNU" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  it('seuil 2% : Gastéropodes (5/805 ≈ 0.6%) est fusionné dans Autres', async () => {
    render(<PieGroupes codeZone="80021" />)
    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })
    const autresEntry = capturedData!.find(d => d.id === 'Autres')
    expect(autresEntry).toBeDefined()
    // La valeur de 'Autres' doit contenir au moins les 5 obs de Gastéropodes
    expect((autresEntry as { value: number }).value).toBeGreaterThanOrEqual(5)
  })

  describe('drill-down taxonomique', () => {
    // Données avec plusieurs espèces dans le même groupe pour tester le drill-down
    const drillDownCommuneData = new Map([
      ['80021', {
        nom: 'Abbeville',
        observations: [
          { 'Cd Ref': '5001', 'Nb Obs': 400, 'An Obs': 2024, 'Mois Obs': 4 },
          { 'Cd Ref': '5002', 'Nb Obs': 300, 'An Obs': 2024, 'Mois Obs': 5 },
          { 'Cd Ref': '5003', 'Nb Obs': 200, 'An Obs': 2024, 'Mois Obs': 6 },
        ],
        phenologie: [],
      }],
    ])

    const drillDownSpeciesData = new Map([
      ['5001', { cdRef: '5001', groupe: 'Oiseaux', group2: 'Passereaux',  ordre: 'Passeriformes', famille: 'Fringillidae', listeRouge: null }],
      ['5002', { cdRef: '5002', groupe: 'Oiseaux', group2: 'Rapaces',    ordre: 'Accipitriformes', famille: 'Accipitridae', listeRouge: null }],
      ['5003', { cdRef: '5003', groupe: 'Oiseaux', group2: 'Limicoles',  ordre: 'Charadriiformes', famille: 'Scolopacidae', listeRouge: null }],
    ])

    it('drill-down vers group2 quand selectedGroupe est actif', async () => {
      // filterObservations passe tout — le filtre selectedGroupe réduit déjà au groupe sélectionné
      vi.mocked(useAppStore).mockReturnValue({
        ...defaultStoreState,
        communeData: drillDownCommuneData,
        speciesData: drillDownSpeciesData,
        filters: makeFilters({ selectedGroupe: 'Oiseaux' }),
      } as ReturnType<typeof useAppStore>)

      render(<PieGroupes codeZone="80021" />)
      await waitFor(() => {
        expect(capturedData).not.toBeNull()
      })

      const ids = capturedData!.map(d => d.id)
      // Doit afficher les sous-groupes, pas les groupes
      expect(ids).toContain('Passereaux')
      expect(ids).toContain('Rapaces')
      expect(ids).toContain('Limicoles')
      expect(ids).not.toContain('Oiseaux')
    })

    it('clic sur sous-groupe fire selectedGroup2 (pas selectedGroupe)', async () => {
      vi.mocked(useAppStore).mockReturnValue({
        ...defaultStoreState,
        communeData: drillDownCommuneData,
        speciesData: drillDownSpeciesData,
        filters: makeFilters({ selectedGroupe: 'Oiseaux' }),
      } as ReturnType<typeof useAppStore>)

      render(<PieGroupes codeZone="80021" />)
      await waitFor(() => {
        expect(capturedOnClick).not.toBeNull()
      })

      capturedOnClick!({ id: 'Passereaux', label: 'Passereaux', value: 400, color: '#2d5016' })

      expect(mockApplyFilterEvent).toHaveBeenCalledWith({
        filterKey: 'selectedGroup2',
        value: 'Passereaux',
        source: 'PieGroupes',
      })
    })

    it('drill-down vers ordre quand selectedGroup2 est actif', async () => {
      const ordreSpecies = new Map([
        ['6001', { cdRef: '6001', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Passeriformes', famille: 'Fringillidae', listeRouge: null }],
        ['6002', { cdRef: '6002', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Passeriformes', famille: 'Paridae', listeRouge: null }],
        ['6003', { cdRef: '6003', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Strigiformes',  famille: 'Strigidae', listeRouge: null }],
      ])
      const ordreCommunes = new Map([
        ['80021', {
          nom: 'Abbeville',
          observations: [
            { 'Cd Ref': '6001', 'Nb Obs': 300, 'An Obs': 2024, 'Mois Obs': 4 },
            { 'Cd Ref': '6002', 'Nb Obs': 200, 'An Obs': 2024, 'Mois Obs': 5 },
            { 'Cd Ref': '6003', 'Nb Obs': 100, 'An Obs': 2024, 'Mois Obs': 6 },
          ],
          phenologie: [],
        }],
      ])

      vi.mocked(useAppStore).mockReturnValue({
        ...defaultStoreState,
        communeData: ordreCommunes,
        speciesData: ordreSpecies,
        filters: makeFilters({ selectedGroupe: 'Oiseaux', selectedGroup2: 'Passereaux' }),
      } as ReturnType<typeof useAppStore>)

      render(<PieGroupes codeZone="80021" />)
      await waitFor(() => {
        expect(capturedData).not.toBeNull()
      })

      const ids = capturedData!.map(d => d.id)
      expect(ids).toContain('Passeriformes')
      expect(ids).toContain('Strigiformes')
    })

    it('clic au niveau ordre fire selectedOrdre', async () => {
      const ordreSpecies = new Map([
        ['6001', { cdRef: '6001', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Passeriformes', famille: 'Fringillidae', listeRouge: null }],
        ['6002', { cdRef: '6002', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Strigiformes',  famille: 'Strigidae', listeRouge: null }],
      ])
      const ordreCommunes = new Map([
        ['80021', {
          nom: 'Abbeville',
          observations: [
            { 'Cd Ref': '6001', 'Nb Obs': 300, 'An Obs': 2024, 'Mois Obs': 4 },
            { 'Cd Ref': '6002', 'Nb Obs': 200, 'An Obs': 2024, 'Mois Obs': 5 },
          ],
          phenologie: [],
        }],
      ])

      vi.mocked(useAppStore).mockReturnValue({
        ...defaultStoreState,
        communeData: ordreCommunes,
        speciesData: ordreSpecies,
        filters: makeFilters({ selectedGroupe: 'Oiseaux', selectedGroup2: 'Passereaux' }),
      } as ReturnType<typeof useAppStore>)

      render(<PieGroupes codeZone="80021" />)
      await waitFor(() => {
        expect(capturedOnClick).not.toBeNull()
      })

      capturedOnClick!({ id: 'Passeriformes', label: 'Passeriformes', value: 300, color: '#2d5016' })

      expect(mockApplyFilterEvent).toHaveBeenCalledWith({
        filterKey: 'selectedOrdre',
        value: 'Passeriformes',
        source: 'PieGroupes',
      })
    })
  })
})
