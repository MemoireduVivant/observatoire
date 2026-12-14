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
  default: ({ message, portee }: { message: string; portee?: string }) => (
    <div data-testid="no-data" data-portee={portee ?? ''}>{message}</div>
  ),
}))

// Capture des props transmises à ResponsiveBar
let capturedData: any[] | null = null
let capturedProps: Record<string, unknown> | null = null

// backlog-mobile-6 — la présentation mesure par `ResponsiveWrapper` : taille fournie par le factice.
vi.mock('@nivo/core', async (orig) => ({
  ...(await orig<typeof import('@nivo/core')>()),
  ResponsiveWrapper: (await import('@/test/nivoTaille')).ResponsiveWrapperFactice,
}))
vi.mock('@nivo/bar', () => ({
  Bar: (props: { data: any[]; [k: string]: unknown }) => {
    capturedData = props.data
    capturedProps = props
    return (
      <div data-testid="responsive-bar">
        {props.data.map((d: any) => d.année).join(',')}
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
  selectedEspece: null,
  selectedAnnee: null,
  ...overrides,
})

const makeSpecies = (cdRef: string, nomVern: string, groupe: string, group2: string) => ({
  cdRef, nomValide: `${nomVern} (sci)`, nomComplet: '', nomVern,
  groupe, group2,
  regne: 'Animalia', phylum: 'Chordata', classe: 'Aves',
  ordre: 'Passeriformes', famille: 'Turdidae',
  statuts: [], observations: [], listeRouge: undefined,
})

const mockSpeciesData = new Map([
  ['sp-01', makeSpecies('sp-01', 'Moineau domestique', 'Oiseaux', 'Passereaux')],
  ['sp-02', makeSpecies('sp-02', 'Merle noir', 'Oiseaux', 'Passereaux')],
  ['sp-03', makeSpecies('sp-03', 'Pigeon ramier', 'Oiseaux', 'Pigeons')],
  ['sp-04', makeSpecies('sp-04', 'Lézard des murailles', 'Reptiles', 'Lézards')],
  ['sp-05', makeSpecies('sp-05', 'Grenouille verte', 'Amphibiens', 'Anoures')],
])

// Observations réparties sur plusieurs années
const mockObservations = [
  { 'Cd Ref': 'sp-01', 'Nb Obs': 10, 'An Obs': 2018, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-02', 'Nb Obs': 5,  'An Obs': 2018, 'Mois Obs': 5 },
  { 'Cd Ref': 'sp-03', 'Nb Obs': 8,  'An Obs': 2019, 'Mois Obs': 4 },
  { 'Cd Ref': 'sp-01', 'Nb Obs': 15, 'An Obs': 2020, 'Mois Obs': 3 }, // sp-01 déjà vu en 2018 → pas une découverte 2020
  { 'Cd Ref': 'sp-04', 'Nb Obs': 3,  'An Obs': 2020, 'Mois Obs': 6 },
  { 'Cd Ref': 'sp-05', 'Nb Obs': 2,  'An Obs': 2020, 'Mois Obs': 7 },
  { 'Cd Ref': 'sp-02', 'Nb Obs': 7,  'An Obs': 2021, 'Mois Obs': 3 }, // sp-02 déjà vu en 2018
]

const mockCommuneData = new Map([
  ['80021', {
    nom: 'Amiens',
    observations: mockObservations,
    phenologie: [],
    totalObs: 50,
    totalEsp: 5,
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
import DecouvertesAnnuellesBar from '../DecouvertesAnnuellesBar'
import { buildDecouvertesData } from '../DecouvertesAnnuellesBar'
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

describe('buildDecouvertesData', () => {
  const filters = makeFilters()

  // Test 1 — Découvertes correctes : espèce observée en 2018 et 2020 → comptée en 2018 uniquement
  it('compte une espèce uniquement l\'année de sa première observation', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      mockObservations as ReturnType<typeof filterObservations>
    )
    const result = buildDecouvertesData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    // sp-01 vue en 2018 et 2020 → première obs en 2018
    // sp-02 vue en 2018 et 2021 → première obs en 2018
    // Donc 2018 doit avoir 2 découvertes (sp-01 + sp-02)
    const y2018 = result.find(d => d.année === '2018')
    expect(y2018).toBeDefined()
    expect(y2018!['Nouvelles espèces']).toBe(2)
  })

  // Test 2 — Agrégation annuelle : 2 espèces avec première obs en 2020
  it('agrège correctement les espèces par année de première observation', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      mockObservations as ReturnType<typeof filterObservations>
    )
    const result = buildDecouvertesData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    // 2020 : sp-04 (première obs) + sp-05 (première obs) = 2
    const y2020 = result.find(d => d.année === '2020')
    expect(y2020).toBeDefined()
    expect(y2020!['Nouvelles espèces']).toBe(2)
  })

  // Test 3 — Tri chronologique
  it('retourne les données triées par année croissante', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      mockObservations as ReturnType<typeof filterObservations>
    )
    const result = buildDecouvertesData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    const years = result.map(d => d.année)
    expect(years).toEqual([...years].sort())
  })

  // Test 4 — cd_ref distincts : même cd_ref dans 3 obs d'années différentes → 1 seule découverte (année MIN)
  it('ne compte qu\'une seule découverte par cd_ref (année MIN)', () => {
    const multiObs = [
      { 'Cd Ref': 'sp-01', 'Nb Obs': 1, 'An Obs': 2020, 'Mois Obs': 3 },
      { 'Cd Ref': 'sp-01', 'Nb Obs': 2, 'An Obs': 2019, 'Mois Obs': 5 },
      { 'Cd Ref': 'sp-01', 'Nb Obs': 3, 'An Obs': 2021, 'Mois Obs': 7 },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(
      multiObs as ReturnType<typeof filterObservations>
    )
    const result = buildDecouvertesData(
      multiObs as any, mockSpeciesData, filters as any
    )
    expect(result).toHaveLength(1)
    expect(result[0].année).toBe('2019') // année MIN
    expect(result[0]['Nouvelles espèces']).toBe(1)
  })

  // Test 5 — Respect des filtres
  it('utilise filterObservations pour filtrer avant le calcul', () => {
    const filteredObs = mockObservations.filter(o => o['Cd Ref'] === 'sp-01')
    vi.mocked(filterObservations).mockReturnValueOnce(
      filteredObs as ReturnType<typeof filterObservations>
    )
    const result = buildDecouvertesData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    // sp-01 vu en 2018 et 2020, première obs = 2018 → 1 découverte en 2018
    expect(result).toHaveLength(1)
    expect(result[0].année).toBe('2018')
    expect(result[0]['Nouvelles espèces']).toBe(1)
  })

  // Test 6 — No-data quand observations vides → []
  it('retourne [] quand les observations sont vides', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      [] as ReturnType<typeof filterObservations>
    )
    const result = buildDecouvertesData([] as any, mockSpeciesData, filters as any)
    expect(result).toEqual([])
  })

  // Test 7 — Année en string
  it('retourne les années en string (pas number)', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      mockObservations as ReturnType<typeof filterObservations>
    )
    const result = buildDecouvertesData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    result.forEach(d => {
      expect(typeof d.année).toBe('string')
    })
  })

  // Test 8 — Multiples années
  it('retourne une entrée par année avec des découvertes', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      mockObservations as ReturnType<typeof filterObservations>
    )
    const result = buildDecouvertesData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    // 2018: sp-01, sp-02 ; 2019: sp-03 ; 2020: sp-04, sp-05 → 3 années (2021 n'a pas de nouvelle)
    expect(result.length).toBeGreaterThanOrEqual(3)
  })

  // Test 9 — 5 observations du même cd_ref sur 5 ans → 1 découverte l'année min
  it('5 observations du même cd_ref sur 5 ans → 1 seule découverte', () => {
    const fiveYears = [
      { 'Cd Ref': 'sp-01', 'Nb Obs': 1, 'An Obs': 2017, 'Mois Obs': 1 },
      { 'Cd Ref': 'sp-01', 'Nb Obs': 1, 'An Obs': 2018, 'Mois Obs': 1 },
      { 'Cd Ref': 'sp-01', 'Nb Obs': 1, 'An Obs': 2019, 'Mois Obs': 1 },
      { 'Cd Ref': 'sp-01', 'Nb Obs': 1, 'An Obs': 2020, 'Mois Obs': 1 },
      { 'Cd Ref': 'sp-01', 'Nb Obs': 1, 'An Obs': 2021, 'Mois Obs': 1 },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(
      fiveYears as ReturnType<typeof filterObservations>
    )
    const result = buildDecouvertesData(fiveYears as any, mockSpeciesData, filters as any)
    expect(result).toHaveLength(1)
    expect(result[0].année).toBe('2017')
    expect(result[0]['Nouvelles espèces']).toBe(1)
  })

  // Test 10 — Aucune observation filtrée → []
  it('retourne [] quand aucune observation ne passe le filtre', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      [] as ReturnType<typeof filterObservations>
    )
    const result = buildDecouvertesData(mockObservations as any, mockSpeciesData, filters as any)
    expect(result).toEqual([])
  })
})

describe('DecouvertesAnnuellesBar (composant)', () => {
  // Test 11 — Render no-data : communeData null
  it('affiche NoDataAnimation quand communeData est null', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: null,
    } as ReturnType<typeof useAppStore>)

    render(<DecouvertesAnnuellesBar codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
    expect(screen.getByText('Aucune donnée de découverte disponible')).toBeInTheDocument()
  })

  // Test 12 — Render no-data : commune manquante
  it('affiche NoDataAnimation quand le codeZone est inconnu', async () => {
    render(<DecouvertesAnnuellesBar codeZone="INCONNU" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  // Test 13 — Layout vertical : pas de layout="horizontal"
  it('ne définit pas layout="horizontal" (layout vertical par défaut)', async () => {
    render(<DecouvertesAnnuellesBar codeZone="80021" />)
    await waitFor(() => {
      expect(capturedProps).not.toBeNull()
    })
    expect(capturedProps!.layout).toBeUndefined()
  })

  // Test 14 — Highlight-filter : onClick défini pour toggle selectedAnnee
  it('définit onClick pour le highlight-filter année', async () => {
    render(<DecouvertesAnnuellesBar codeZone="80021" />)
    await waitFor(() => {
      expect(capturedProps).not.toBeNull()
    })
    expect(capturedProps!.onClick).toBeDefined()
  })

  // Test 15 — Keys correctes
  it('utilise keys=[\'Nouvelles espèces\']', async () => {
    render(<DecouvertesAnnuellesBar codeZone="80021" />)
    await waitFor(() => {
      expect(capturedProps).not.toBeNull()
    })
    expect(capturedProps!.keys).toEqual(['Nouvelles espèces'])
  })

  // Test 16 — IndexBy correct
  it('utilise indexBy="année"', async () => {
    render(<DecouvertesAnnuellesBar codeZone="80021" />)
    await waitFor(() => {
      expect(capturedProps).not.toBeNull()
    })
    expect(capturedProps!.indexBy).toBe('année')
  })
})
