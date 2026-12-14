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

// Capture des props transmises à ResponsiveLine
type EffortPoint = { x: number; y: number; rawValue: number }
type LineSerieData = { id: string; data: EffortPoint[] }
let capturedData: LineSerieData[] | null = null
let capturedProps: Record<string, unknown> | null = null

vi.mock('@nivo/line', () => ({
  ResponsiveLine: (props: { data: LineSerieData[]; [k: string]: unknown }) => {
    capturedData = props.data
    capturedProps = props
    return (
      <div data-testid="responsive-line">
        {props.data.map(s => s.id).join(',')}
      </div>
    )
  },
}))

// Mock du store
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
  selectedAnnee: null,
  ...overrides,
})

// Observations : 3 espèces sur 3 années, volumes différents
const mockObservations = [
  // 2010 : sp-A (5 obs) + sp-B (3 obs) = 8 obs, 2 espèces
  { 'Cd Ref': 'sp-A', 'Nb Obs': 5, 'An Obs': 2010, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-B', 'Nb Obs': 3, 'An Obs': 2010, 'Mois Obs': 5 },
  // 2015 : sp-A (2 obs) = 2 obs, 1 espèce
  { 'Cd Ref': 'sp-A', 'Nb Obs': 2, 'An Obs': 2015, 'Mois Obs': 6 },
  // 2020 : sp-A (10 obs) + sp-C (1 obs) = 11 obs, 2 espèces
  { 'Cd Ref': 'sp-A', 'Nb Obs': 10, 'An Obs': 2020, 'Mois Obs': 7 },
  { 'Cd Ref': 'sp-C', 'Nb Obs': 1, 'An Obs': 2020, 'Mois Obs': 7 },
]

const mockCommuneData = new Map([
  ['80021', {
    nom: 'Amiens',
    observations: mockObservations,
    phenologie: [],
    totalObs: 21,
    totalEsp: 3,
  }],
])

const mockSpeciesData = new Map([
  ['sp-A', {
    cdRef: 'sp-A', nomValide: 'Espèce A', nomComplet: '', nomVern: '',
    groupe: 'Oiseaux', group2: 'Passereaux',
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves',
    ordre: 'Passeriformes', famille: 'Turdidae',
    statuts: [], observations: [], listeRouge: undefined,
  }],
  ['sp-B', {
    cdRef: 'sp-B', nomValide: 'Espèce B', nomComplet: '', nomVern: '',
    groupe: 'Oiseaux', group2: 'Passereaux',
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves',
    ordre: 'Passeriformes', famille: 'Muscicapidae',
    statuts: [], observations: [], listeRouge: undefined,
  }],
  ['sp-C', {
    cdRef: 'sp-C', nomValide: 'Espèce C', nomComplet: '', nomVern: '',
    groupe: 'Insectes', group2: 'Coléoptères',
    regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta',
    ordre: 'Coleoptera', famille: 'Carabidae',
    statuts: [], observations: [], listeRouge: undefined,
  }],
])

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: makeFilters(),
}

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => defaultStoreState),
}))

// filterObservations passe-à-travers par défaut
vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: vi.fn((_obs: unknown[], _sp: unknown, _f: unknown) => _obs),
}))

// Import après les mocks
import EffortRichesseLine from '../EffortRichesseLine'
import { buildEffortRichesseData } from '../EffortRichesseLine'
import { useAppStore } from '../../../store/useAppStore'
import { filterObservations } from '../../../utils/filterUtils'

beforeEach(() => {
  vi.mocked(useAppStore).mockReturnValue(defaultStoreState as ReturnType<typeof useAppStore>)
  vi.mocked(filterObservations).mockImplementation(
    (_obs: unknown[], _sp: unknown, _f: unknown) => _obs as ReturnType<typeof filterObservations>
  )
  capturedData = null
  capturedProps = null
})

describe('buildEffortRichesseData', () => {
  const filters = makeFilters()

  // Test 1 — Normalisation correcte
  it('normalise les valeurs en % du maximum respectif', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      mockObservations as ReturnType<typeof filterObservations>
    )
    const result = buildEffortRichesseData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    // Max obs = 11 (2020), max espèces = 2 (2010 et 2020)
    // 2010 : obs=8, y = round(8/11*100) = 73 ; espèces=2, y=100
    // 2015 : obs=2, y = round(2/11*100) = 18 ; espèces=1, y=50
    // 2020 : obs=11, y=100 ; espèces=2, y=100
    const especesSerie = result.find(s => s.id === 'Espèces')!
    const obsSerie = result.find(s => s.id === 'Observations')!

    expect(obsSerie.data.find(d => d.x === 2020)!.y).toBe(100)
    expect(obsSerie.data.find(d => d.x === 2010)!.y).toBe(73) // round(8/11*100)
    expect(obsSerie.data.find(d => d.x === 2015)!.y).toBe(18) // round(2/11*100)

    expect(especesSerie.data.find(d => d.x === 2010)!.y).toBe(100)
    expect(especesSerie.data.find(d => d.x === 2015)!.y).toBe(50)
    expect(especesSerie.data.find(d => d.x === 2020)!.y).toBe(100)
  })

  // Test 2 — Deux séries retournées avec les bons ids
  it('retourne deux séries : Espèces et Observations', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      mockObservations as ReturnType<typeof filterObservations>
    )
    const result = buildEffortRichesseData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    expect(result).toHaveLength(2)
    expect(result[0].id).toBe('Espèces')
    expect(result[1].id).toBe('Observations')
  })

  // Test 3 — rawValue stocké et correct pour les deux séries
  it('stocke rawValue (valeurs brutes) dans chaque point', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      mockObservations as ReturnType<typeof filterObservations>
    )
    const result = buildEffortRichesseData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    const obsSerie = result.find(s => s.id === 'Observations')!
    const especesSerie = result.find(s => s.id === 'Espèces')!

    // 2010 : 8 obs, 2 espèces
    expect(obsSerie.data.find(d => d.x === 2010)!.rawValue).toBe(8)
    expect(especesSerie.data.find(d => d.x === 2010)!.rawValue).toBe(2)

    // 2020 : 11 obs, 2 espèces
    expect(obsSerie.data.find(d => d.x === 2020)!.rawValue).toBe(11)
    expect(especesSerie.data.find(d => d.x === 2020)!.rawValue).toBe(2)
  })

  // Test 4 — Filtres respectés
  it('ne compte que les observations filtrées', () => {
    const filteredObs = mockObservations.filter(o => o['Cd Ref'] === 'sp-A')
    vi.mocked(filterObservations).mockReturnValueOnce(
      filteredObs as ReturnType<typeof filterObservations>
    )
    const result = buildEffortRichesseData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    const especesSerie = result.find(s => s.id === 'Espèces')!
    // sp-A uniquement → 1 espèce par année
    especesSerie.data.forEach(d => {
      expect(d.rawValue).toBe(1)
    })
  })

  // Test 5 — No-data quand observations vides
  it('retourne [] quand les observations sont vides', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      [] as ReturnType<typeof filterObservations>
    )
    const result = buildEffortRichesseData(
      [] as any, mockSpeciesData, filters as any
    )
    expect(result).toEqual([])
  })

  // Test 8 — Ordre chronologique
  it('produit les points dans l\'ordre chronologique croissant', () => {
    const unordered = [
      { 'Cd Ref': 'sp-C', 'Nb Obs': 1, 'An Obs': 2020, 'Mois Obs': 7 },
      { 'Cd Ref': 'sp-A', 'Nb Obs': 5, 'An Obs': 2010, 'Mois Obs': 3 },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(
      unordered as ReturnType<typeof filterObservations>
    )
    const result = buildEffortRichesseData(
      unordered as any, mockSpeciesData, filters as any
    )
    const years = result[0].data.map(d => d.x)
    expect(years).toEqual([...years].sort((a, b) => a - b))
  })

  // Test 9 — cd_ref distincts : même cd_ref compté une seule fois par année
  it('compte chaque cd_ref une seule fois par année', () => {
    const dupObs = [
      { 'Cd Ref': 'sp-A', 'Nb Obs': 5, 'An Obs': 2010, 'Mois Obs': 3 },
      { 'Cd Ref': 'sp-A', 'Nb Obs': 3, 'An Obs': 2010, 'Mois Obs': 6 },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(
      dupObs as ReturnType<typeof filterObservations>
    )
    const result = buildEffortRichesseData(
      dupObs as any, mockSpeciesData, filters as any
    )
    const especesSerie = result.find(s => s.id === 'Espèces')!
    // sp-A en 2010 : 1 espèce, pas 2
    expect(especesSerie.data[0].rawValue).toBe(1)
    // mais les obs sont cumulées : 5+3=8
    const obsSerie = result.find(s => s.id === 'Observations')!
    expect(obsSerie.data[0].rawValue).toBe(8)
  })
})

describe('EffortRichesseLine (composant)', () => {
  // AC 1 — Le composant utilise ResponsiveLine
  it('affiche ResponsiveLine avec des données valides', async () => {
    render(<EffortRichesseLine codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-line')).toBeInTheDocument()
    })
  })

  // AC 3 — Deux séries distinctes
  it('transmet deux séries (Espèces et Observations) à ResponsiveLine', async () => {
    render(<EffortRichesseLine codeZone="80021" />)
    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })
    expect(capturedData).toHaveLength(2)
    expect(capturedData![0].id).toBe('Espèces')
    expect(capturedData![1].id).toBe('Observations')
  })

  // AC 4 — useMesh + onClick pour le highlight-filter
  it('configure useMesh et onClick pour le highlight-filter année', async () => {
    render(<EffortRichesseLine codeZone="80021" />)
    await waitFor(() => {
      expect(capturedProps).not.toBeNull()
    })
    expect(capturedProps!.useMesh).toBe(true)
    expect(capturedProps!.onClick).toBeDefined()
  })

  // AC 5 — yScale max: 100
  it('fixe yScale max à 100 (données normalisées)', async () => {
    render(<EffortRichesseLine codeZone="80021" />)
    await waitFor(() => {
      expect(capturedProps).not.toBeNull()
    })
    const yScale = capturedProps!.yScale as { max: number }
    expect(yScale.max).toBe(100)
  })

  // AC 6 — Réagit aux filtres
  it('appelle filterObservations avec les observations et les filtres du store', async () => {
    render(<EffortRichesseLine codeZone="80021" />)
    await waitFor(() => {
      expect(vi.mocked(filterObservations)).toHaveBeenCalled()
    })
    expect(vi.mocked(filterObservations)).toHaveBeenCalledWith(
      mockObservations,
      mockSpeciesData,
      defaultStoreState.filters
    )
  })

  // AC 7 — Pas de filtre croisé
  it('ne déclenche pas applyFilterEvent (pas de filtre croisé)', async () => {
    const mockApplyFilter = vi.fn()
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      applyFilterEvent: mockApplyFilter,
    } as ReturnType<typeof useAppStore>)

    render(<EffortRichesseLine codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-line')).toBeInTheDocument()
    })
    expect(mockApplyFilter).not.toHaveBeenCalled()
  })

  // AC 8 — No-data : communeData null
  it('affiche NoDataAnimation quand communeData est null', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: null,
    } as ReturnType<typeof useAppStore>)

    render(<EffortRichesseLine codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
    expect(screen.getByText('Aucune donnée disponible pour cette comparaison')).toBeInTheDocument()
  })

  // AC 8 — No-data : codeZone inconnu
  it('affiche NoDataAnimation quand codeZone est inconnu', async () => {
    render(<EffortRichesseLine codeZone="INCONNU" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  // AC 8 — No-data : observations filtrées vides
  it('affiche NoDataAnimation quand les observations filtrées sont vides', async () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      [] as ReturnType<typeof filterObservations>
    )

    render(<EffortRichesseLine codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  // AC 8 — No-data : speciesData null
  it('affiche NoDataAnimation quand speciesData est null', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      speciesData: null,
    } as ReturnType<typeof useAppStore>)

    render(<EffortRichesseLine codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  // AC 3 — curve monotoneX
  it('utilise curve="monotoneX" pour des courbes fluides', async () => {
    render(<EffortRichesseLine codeZone="80021" />)
    await waitFor(() => {
      expect(capturedProps).not.toBeNull()
    })
    expect(capturedProps!.curve).toBe('monotoneX')
  })
})
