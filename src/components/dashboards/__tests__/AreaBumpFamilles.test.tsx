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

// Capture onClick / data / colors transmis à ResponsiveAreaBump
type AreaBumpSerieCapture = { id: string; data: Array<{ x: number; y: number }> }

let capturedOnClick: ((data: { id: string }) => void) | null = null
let capturedData: AreaBumpSerieCapture[] | null = null
let capturedColors: string[] | ((datum: unknown) => string) | null = null

vi.mock('@nivo/bump', () => ({
  ResponsiveAreaBump: ({
    onClick,
    data,
    colors,
  }: {
    onClick?: (data: { id: string }) => void
    data?: AreaBumpSerieCapture[]
    colors?: string[] | ((datum: unknown) => string)
  }) => {
    capturedOnClick = onClick ?? null
    capturedData = data ?? null
    capturedColors = colors ?? null
    return <div data-testid="responsive-area-bump" />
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

// Observations couvrant 3 années distinctes (déclenche le rendu du chart)
const mockObservations3Years = [
  { 'Cd Ref': '4001', 'Nb Obs': 10, 'An Obs': 2021, 'Mois Obs': 5 },
  { 'Cd Ref': '4001', 'Nb Obs': 15, 'An Obs': 2022, 'Mois Obs': 6 },
  { 'Cd Ref': '4002', 'Nb Obs': 8,  'An Obs': 2023, 'Mois Obs': 7 },
]

// Observations couvrant 1 seule année (déclenche insufficientData)
const mockObservations1Year = [
  { 'Cd Ref': '4001', 'Nb Obs': 10, 'An Obs': 2023, 'Mois Obs': 5 },
]

// Observations couvrant 2 années distinctes (borne supérieure de la condition insufficientData)
const mockObservations2Years = [
  { 'Cd Ref': '4001', 'Nb Obs': 10, 'An Obs': 2022, 'Mois Obs': 5 },
  { 'Cd Ref': '4001', 'Nb Obs': 15, 'An Obs': 2023, 'Mois Obs': 6 },
]

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001', famille: 'Anatidae',     groupe: 'Oiseaux', group2: 'Oiseaux', ordre: 'Ansériformes',   listeRouge: null }],
  ['4002', { cdRef: '4002', famille: 'Accipitridae', groupe: 'Oiseaux', group2: 'Oiseaux', ordre: 'Accipitriformes', listeRouge: null }],
])

const mockCommuneData3Years = new Map([
  ['80021', {
    nom: 'Abbeville',
    observations: mockObservations3Years,
    phenologie: [],
  }],
])

const mockCommuneData1Year = new Map([
  ['80021', {
    nom: 'Abbeville',
    observations: mockObservations1Year,
    phenologie: [],
  }],
])

const mockCommuneData2Years = new Map([
  ['80021', {
    nom: 'Abbeville',
    observations: mockObservations2Years,
    phenologie: [],
  }],
])

const defaultStoreState = {
  communeData: mockCommuneData3Years,
  speciesData: mockSpeciesData,
  filters: makeFilters(),
  applyFilterEvent: mockApplyFilterEvent,
}

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => defaultStoreState),
}))

vi.mock('../../../hooks/useChartRamp', () => ({
  useChartRamp: () => ['#2d5016', '#4a7c2f'],
}))

// Couleurs déterministes par index — permet d'assert que le highlight-filter
// remplace bien les couleurs "non-sélectionnées" par GRAY_COLOR (#d1d5db).
// Signature complète (names, field, ramp) pour coller au contrat réel du hook
// et permettre d'asserter le field ('famille') via `vi.mocked(useStableColors)`.
vi.mock('../../../hooks/useStableColors', () => ({
  useStableColors: vi.fn((names: string[], _field?: string, _ramp?: unknown) =>
    names.map((_, i) => `#c${String(i).padStart(3, '0')}`)
  ),
}))

vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: vi.fn((_obs: unknown[], _sp: unknown, _f: unknown) => _obs),
}))

// Imports après les mocks
import AreaBumpFamilles from '../AreaBumpFamilles'
import { useAppStore } from '../../../store/useAppStore'
import { filterObservations } from '../../../utils/filterUtils'
import { useStableColors } from '../../../hooks/useStableColors'

beforeEach(() => {
  vi.mocked(useAppStore).mockReturnValue(defaultStoreState as ReturnType<typeof useAppStore>)
  vi.mocked(filterObservations).mockImplementation((_obs: unknown[], _sp: unknown, _f: unknown) => _obs as ReturnType<typeof filterObservations>)
  vi.mocked(filterObservations).mockClear()
  vi.mocked(useStableColors).mockClear()
  mockApplyFilterEvent.mockClear()
  capturedOnClick = null
  capturedData = null
  capturedColors = null
})

describe('AreaBumpFamilles', () => {
  it('AC2 — affiche ResponsiveAreaBump avec des données couvrant 3 années distinctes', async () => {
    render(<AreaBumpFamilles codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-area-bump')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('no-data')).not.toBeInTheDocument()
  })

  it('AC3 — affiche NoDataAnimation (insufficientData) quand les observations couvrent 1 année', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: mockCommuneData1Year,
    } as ReturnType<typeof useAppStore>)

    render(<AreaBumpFamilles codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('responsive-area-bump')).not.toBeInTheDocument()
  })

  it('AC3 — affiche NoDataAnimation (insufficientData) quand les observations couvrent 2 années (borne supérieure)', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: mockCommuneData2Years,
    } as ReturnType<typeof useAppStore>)

    render(<AreaBumpFamilles codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('responsive-area-bump')).not.toBeInTheDocument()
  })

  it('AC4 — affiche NoDataAnimation quand communeData est null', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: null,
    } as ReturnType<typeof useAppStore>)

    render(<AreaBumpFamilles codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('responsive-area-bump')).not.toBeInTheDocument()
  })

  it('AC5 — appelle applyFilterEvent avec selectedFamille quand onClick est déclenché', async () => {
    render(<AreaBumpFamilles codeZone="80021" />)
    await waitFor(() => {
      expect(capturedOnClick).not.toBeNull()
    })

    capturedOnClick!({ id: 'Anatidae' })

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedFamille',
      value: 'Anatidae',
      source: 'AreaBumpFamilles',
    })
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 7-20 AC3 — couverture étendue (chemins non testés)
// Source : triage-hardening-v010 §5 (items 6-20 D1 / D3)
// ─────────────────────────────────────────────────────────────────────────────

describe('AreaBumpFamilles — AC3 couverture étendue (story 7-20)', () => {
  // 12 familles distinctes avec nb_obs croissant (Famille01 = min, Famille12 = max)
  // Chaque famille apparaît sur les 3 années pour débloquer l'insufficientData check.
  const twelveFamiliesSpecies = new Map<string, {
    cdRef: string
    famille: string
    groupe: string
    group2: string
    ordre: string
    listeRouge: null
  }>()
  const twelveFamiliesObs: Array<{
    'Cd Ref': string
    'Nb Obs': number
    'An Obs': number
    'Mois Obs': number
  }> = []
  for (let i = 1; i <= 12; i++) {
    const cdRef = `5${String(i).padStart(3, '0')}`
    const famille = `Famille${String(i).padStart(2, '0')}`
    twelveFamiliesSpecies.set(cdRef, {
      cdRef,
      famille,
      groupe: 'Oiseaux',
      group2: 'Oiseaux',
      ordre: 'Ansériformes',
      listeRouge: null,
    })
    for (const year of [2021, 2022, 2023]) {
      twelveFamiliesObs.push({ 'Cd Ref': cdRef, 'Nb Obs': i, 'An Obs': year, 'Mois Obs': 5 })
    }
  }
  const twelveFamiliesCommune = new Map([
    ['80021', { nom: 'Abbeville', observations: twelveFamiliesObs, phenologie: [] }],
  ])

  beforeEach(() => {
    mockApplyFilterEvent.mockClear()
    capturedOnClick = null
    capturedData = null
    capturedColors = null
    vi.mocked(filterObservations).mockImplementation(
      (_obs: unknown[], _sp: unknown, _f: unknown) => _obs as ReturnType<typeof filterObservations>
    )
    vi.mocked(filterObservations).mockClear()
    vi.mocked(useStableColors).mockClear()
  })

  it('plafonne à MAX_FAMILIES (10) et garde exactement le top 10 par nb_obs total', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      communeData: twelveFamiliesCommune,
      speciesData: twelveFamiliesSpecies,
      filters: makeFilters(),
      applyFilterEvent: mockApplyFilterEvent,
    } as ReturnType<typeof useAppStore>)

    render(<AreaBumpFamilles codeZone="80021" />)

    await waitFor(() => {
      expect(capturedData).not.toBeNull()
      expect(capturedData!.length).toBe(10)
    })

    // Assertion de l'ensemble exact : Famille03..Famille12 (top 10 par nb_obs)
    // Famille01 et Famille02 (nb_obs les plus faibles) sont exclues.
    const ids = capturedData!.map(s => s.id).sort()
    expect(ids).toEqual([
      'Famille03', 'Famille04', 'Famille05', 'Famille06', 'Famille07',
      'Famille08', 'Famille09', 'Famille10', 'Famille11', 'Famille12',
    ])
  })

  it('injecte selectedFamille (string) absente du top 10 dans un dataset ≥ MAX_FAMILIES', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      communeData: twelveFamiliesCommune,
      speciesData: twelveFamiliesSpecies,
      filters: makeFilters({ selectedFamille: 'Famille01' }), // hors top 10 (nb_obs=1)
      applyFilterEvent: mockApplyFilterEvent,
    } as ReturnType<typeof useAppStore>)

    render(<AreaBumpFamilles codeZone="80021" />)

    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })

    const ids = capturedData!.map(s => s.id)
    // Top 10 (Famille03..Famille12) + Famille01 injectée = 11 séries
    expect(capturedData!.length).toBe(11)
    expect(ids).toContain('Famille01')
    expect(ids).toContain('Famille12') // top 10 préservé
    expect(ids).not.toContain('Famille02') // pas d'effet de bord
  })

  it('injecte selectedFamille (array multi-valeurs) — toutes les entrées valides sont ajoutées', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      communeData: twelveFamiliesCommune,
      speciesData: twelveFamiliesSpecies,
      // Array multi-valeurs : Famille01 et Famille02 hors top 10
      filters: makeFilters({ selectedFamille: ['Famille01', 'Famille02'] }),
      applyFilterEvent: mockApplyFilterEvent,
    } as ReturnType<typeof useAppStore>)

    render(<AreaBumpFamilles codeZone="80021" />)

    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })

    const ids = capturedData!.map(s => s.id)
    // Top 10 + 2 injections = 12 séries
    expect(capturedData!.length).toBe(12)
    expect(ids).toContain('Famille01')
    expect(ids).toContain('Famille02')
    expect(ids).toContain('Famille12')
  })

  it('remplace la famille absente ou vide par le fallback "Inconnu"', async () => {
    const mixedSpecies = new Map<string, {
      cdRef: string
      famille: string
      groupe: string
      group2: string
      ordre: string
      listeRouge: null
    }>([
      ['4001', { cdRef: '4001', famille: '', groupe: 'Oiseaux', group2: 'Oiseaux', ordre: 'Ansériformes', listeRouge: null }],
      ['4002', { cdRef: '4002', famille: 'Anatidae', groupe: 'Oiseaux', group2: 'Oiseaux', ordre: 'Ansériformes', listeRouge: null }],
    ])
    const mixedObs = [
      { 'Cd Ref': '4001', 'Nb Obs': 5, 'An Obs': 2021, 'Mois Obs': 5 },
      { 'Cd Ref': '4001', 'Nb Obs': 5, 'An Obs': 2022, 'Mois Obs': 5 },
      { 'Cd Ref': '4001', 'Nb Obs': 5, 'An Obs': 2023, 'Mois Obs': 5 },
      { 'Cd Ref': '4002', 'Nb Obs': 3, 'An Obs': 2021, 'Mois Obs': 5 },
      { 'Cd Ref': '4002', 'Nb Obs': 3, 'An Obs': 2022, 'Mois Obs': 5 },
      { 'Cd Ref': '4002', 'Nb Obs': 3, 'An Obs': 2023, 'Mois Obs': 5 },
    ]
    const mixedCommune = new Map([
      ['80021', { nom: 'Abbeville', observations: mixedObs, phenologie: [] }],
    ])

    vi.mocked(useAppStore).mockReturnValue({
      communeData: mixedCommune,
      speciesData: mixedSpecies,
      filters: makeFilters(),
      applyFilterEvent: mockApplyFilterEvent,
    } as ReturnType<typeof useAppStore>)

    render(<AreaBumpFamilles codeZone="80021" />)

    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })

    const ids = capturedData!.map(s => s.id)
    expect(capturedData!.length).toBe(2) // pas de double série pour les famille vides
    expect(ids.sort()).toEqual(['Anatidae', 'Inconnu'])

    // L'agrégation Inconnu regroupe bien les 3 obs × nb_obs=5 = 15 au total
    const serieInconnu = capturedData!.find(s => s.id === 'Inconnu')!
    const totalInconnu = serieInconnu.data.reduce((sum, pt) => sum + pt.y, 0)
    expect(totalInconnu).toBe(15)
  })

  it('applique le highlight-filter : couleur grise sur les familles non sélectionnées', async () => {
    // 3 familles distinctes sur 3 ans pour débloquer le rendu
    const threeFamiliesSpecies = new Map([
      ['4001', { cdRef: '4001', famille: 'Anatidae',     groupe: 'Oiseaux', group2: 'Oiseaux', ordre: 'X', listeRouge: null }],
      ['4002', { cdRef: '4002', famille: 'Accipitridae', groupe: 'Oiseaux', group2: 'Oiseaux', ordre: 'X', listeRouge: null }],
      ['4003', { cdRef: '4003', famille: 'Laridae',      groupe: 'Oiseaux', group2: 'Oiseaux', ordre: 'X', listeRouge: null }],
    ])
    const threeFamiliesObs = [
      { 'Cd Ref': '4001', 'Nb Obs': 30, 'An Obs': 2021, 'Mois Obs': 5 },
      { 'Cd Ref': '4001', 'Nb Obs': 30, 'An Obs': 2022, 'Mois Obs': 5 },
      { 'Cd Ref': '4001', 'Nb Obs': 30, 'An Obs': 2023, 'Mois Obs': 5 },
      { 'Cd Ref': '4002', 'Nb Obs': 20, 'An Obs': 2021, 'Mois Obs': 5 },
      { 'Cd Ref': '4002', 'Nb Obs': 20, 'An Obs': 2022, 'Mois Obs': 5 },
      { 'Cd Ref': '4002', 'Nb Obs': 20, 'An Obs': 2023, 'Mois Obs': 5 },
      { 'Cd Ref': '4003', 'Nb Obs': 10, 'An Obs': 2021, 'Mois Obs': 5 },
      { 'Cd Ref': '4003', 'Nb Obs': 10, 'An Obs': 2022, 'Mois Obs': 5 },
      { 'Cd Ref': '4003', 'Nb Obs': 10, 'An Obs': 2023, 'Mois Obs': 5 },
    ]
    const threeFamiliesCommune = new Map([
      ['80021', { nom: 'Abbeville', observations: threeFamiliesObs, phenologie: [] }],
    ])

    vi.mocked(useAppStore).mockReturnValue({
      communeData: threeFamiliesCommune,
      speciesData: threeFamiliesSpecies,
      filters: makeFilters({ selectedFamille: 'Anatidae' }),
      applyFilterEvent: mockApplyFilterEvent,
    } as ReturnType<typeof useAppStore>)

    render(<AreaBumpFamilles codeZone="80021" />)

    await waitFor(() => {
      expect(capturedData).not.toBeNull()
      expect(capturedColors).not.toBeNull()
    })

    // Contrat : Nivo reçoit un tableau de couleurs (pas une fonction de résolution).
    // Si le composant passait une fonction, le cast ci-dessous masquerait un bug
    // et les assertions s'effectueraient sur `undefined`.
    expect(Array.isArray(capturedColors)).toBe(true)
    const ids = capturedData!.map(s => s.id)
    const colors = capturedColors as string[]

    // P2 — Le highlight-filter doit passer `selectedFamille: null` à filterObservations
    // (sinon les observations des autres familles sont exclues des données et le "highlight"
    // devient un "filtre" — régression silencieuse).
    expect(vi.mocked(filterObservations)).toHaveBeenCalledWith(
      expect.any(Array),
      expect.anything(),
      expect.objectContaining({ selectedFamille: null }),
    )

    // P1 — Le composant appelle useStableColors avec le field 'famille' (clé de lookup
    // dans comparisonMaps). Un refactor changeant le field ferait échouer ici.
    expect(vi.mocked(useStableColors)).toHaveBeenCalledWith(
      expect.any(Array),
      'famille',
      expect.anything(),
    )

    // P3 — Assertion forte : la famille sélectionnée reçoit exactement la couleur
    // déterministe attendue (#c{idx}), les autres reçoivent GRAY_COLOR.
    const anatidaeIdx = ids.indexOf('Anatidae')
    expect(anatidaeIdx).toBeGreaterThanOrEqual(0)
    const expectedAnatidaeColor = `#c${String(anatidaeIdx).padStart(3, '0')}`
    ids.forEach((id, idx) => {
      if (id === 'Anatidae') {
        expect(colors[idx]).toBe(expectedAnatidaeColor)
      } else {
        expect(colors[idx]).toBe('#d1d5db')
      }
    })
  })

  // Couvre 6-20 D1 : communeData non-null mais toutes les obs ont un cd_ref inconnu
  // → les années sont comptées (3 distinctes) → pas d'insufficientData
  // → mais familleByYear reste vide → series=[] → branche "Aucune donnée disponible"
  it('affiche "Aucune donnée disponible" quand communeData est non-null mais toutes les obs ont un cd_ref inconnu', async () => {
    const emptySpecies = new Map() // aucun cd_ref référencé
    const allUnknownObs = [
      { 'Cd Ref': '99999', 'Nb Obs': 5, 'An Obs': 2021, 'Mois Obs': 5 },
      { 'Cd Ref': '99999', 'Nb Obs': 5, 'An Obs': 2022, 'Mois Obs': 5 },
      { 'Cd Ref': '99999', 'Nb Obs': 5, 'An Obs': 2023, 'Mois Obs': 5 },
    ]
    const communeAllUnknown = new Map([
      ['80021', { nom: 'Abbeville', observations: allUnknownObs, phenologie: [] }],
    ])

    vi.mocked(useAppStore).mockReturnValue({
      communeData: communeAllUnknown,
      speciesData: emptySpecies,
      filters: makeFilters(),
      applyFilterEvent: mockApplyFilterEvent,
    } as ReturnType<typeof useAppStore>)

    render(<AreaBumpFamilles codeZone="80021" />)

    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('responsive-area-bump')).not.toBeInTheDocument()
  })

  it('ignore silencieusement les observations avec un cd_ref absent de speciesData', async () => {
    const twoFamiliesSpecies = new Map([
      ['4001', { cdRef: '4001', famille: 'Anatidae',     groupe: 'Oiseaux', group2: 'Oiseaux', ordre: 'X', listeRouge: null }],
      ['4002', { cdRef: '4002', famille: 'Accipitridae', groupe: 'Oiseaux', group2: 'Oiseaux', ordre: 'X', listeRouge: null }],
    ])
    const obsWithUnknownCdRef = [
      { 'Cd Ref': '4001',  'Nb Obs': 5, 'An Obs': 2021, 'Mois Obs': 5 },
      { 'Cd Ref': '4001',  'Nb Obs': 5, 'An Obs': 2022, 'Mois Obs': 5 },
      { 'Cd Ref': '4001',  'Nb Obs': 5, 'An Obs': 2023, 'Mois Obs': 5 },
      { 'Cd Ref': '4002',  'Nb Obs': 3, 'An Obs': 2021, 'Mois Obs': 5 },
      { 'Cd Ref': '4002',  'Nb Obs': 3, 'An Obs': 2022, 'Mois Obs': 5 },
      { 'Cd Ref': '4002',  'Nb Obs': 3, 'An Obs': 2023, 'Mois Obs': 5 },
      // cd_ref inconnu : doit être ignoré sans crash ni série fantôme
      { 'Cd Ref': '99999', 'Nb Obs': 42, 'An Obs': 2023, 'Mois Obs': 5 },
    ]
    const communeWithUnknown = new Map([
      ['80021', { nom: 'Abbeville', observations: obsWithUnknownCdRef, phenologie: [] }],
    ])

    vi.mocked(useAppStore).mockReturnValue({
      communeData: communeWithUnknown,
      speciesData: twoFamiliesSpecies,
      filters: makeFilters(),
      applyFilterEvent: mockApplyFilterEvent,
    } as ReturnType<typeof useAppStore>)

    render(<AreaBumpFamilles codeZone="80021" />)

    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })

    const ids = capturedData!.map(s => s.id)
    // 2 séries exactement — pas de série '99999', pas de 'Inconnu' (cd_ref absent ≠ famille vide)
    expect(capturedData!.length).toBe(2)
    expect(ids.sort()).toEqual(['Accipitridae', 'Anatidae'])
  })
})
