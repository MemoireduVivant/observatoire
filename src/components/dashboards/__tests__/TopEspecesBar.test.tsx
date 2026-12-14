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

// Capture des props transmises à ResponsiveBar
let capturedData: any[] | null = null
let capturedProps: Record<string, unknown> | null = null

vi.mock('@nivo/bar', () => ({
  ResponsiveBar: (props: { data: any[]; [k: string]: unknown }) => {
    capturedData = props.data
    capturedProps = props
    return (
      <div data-testid="responsive-bar">
        {props.data.map((d: any) => d.espece).join(',')}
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

// 20 espèces pour tester le top 15
const mockObservations = [
  { 'Cd Ref': 'sp-01', 'Nb Obs': 100, 'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-02', 'Nb Obs': 90,  'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-03', 'Nb Obs': 80,  'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-04', 'Nb Obs': 70,  'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-05', 'Nb Obs': 60,  'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-06', 'Nb Obs': 50,  'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-07', 'Nb Obs': 40,  'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-08', 'Nb Obs': 30,  'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-09', 'Nb Obs': 20,  'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-10', 'Nb Obs': 15,  'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-11', 'Nb Obs': 12,  'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-12', 'Nb Obs': 10,  'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-13', 'Nb Obs': 8,   'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-14', 'Nb Obs': 5,   'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-15', 'Nb Obs': 3,   'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-16', 'Nb Obs': 2,   'An Obs': 2020, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-17', 'Nb Obs': 1,   'An Obs': 2020, 'Mois Obs': 3 },
  // Doublon pour tester l'agrégation
  { 'Cd Ref': 'sp-01', 'Nb Obs': 50,  'An Obs': 2019, 'Mois Obs': 6 },
]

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
  ['sp-04', makeSpecies('sp-04', 'Mésange charbonnière', 'Oiseaux', 'Passereaux')],
  ['sp-05', makeSpecies('sp-05', 'Rougegorge familier', 'Oiseaux', 'Passereaux')],
  ['sp-06', makeSpecies('sp-06', 'Étourneau sansonnet', 'Oiseaux', 'Passereaux')],
  ['sp-07', makeSpecies('sp-07', 'Pie bavarde', 'Oiseaux', 'Passereaux')],
  ['sp-08', makeSpecies('sp-08', 'Corneille noire', 'Oiseaux', 'Passereaux')],
  ['sp-09', makeSpecies('sp-09', 'Pinson des arbres', 'Oiseaux', 'Passereaux')],
  ['sp-10', makeSpecies('sp-10', 'Verdier d\'Europe', 'Oiseaux', 'Passereaux')],
  ['sp-11', makeSpecies('sp-11', 'Chardonneret élégant', 'Oiseaux', 'Passereaux')],
  ['sp-12', makeSpecies('sp-12', 'Grand Capricorne du chêne long', 'Insectes', 'Coléoptères')],
  ['sp-13', makeSpecies('sp-13', 'Lézard des murailles', 'Reptiles', 'Lézards')],
  ['sp-14', makeSpecies('sp-14', 'Grenouille verte', 'Amphibiens', 'Anoures')],
  ['sp-15', makeSpecies('sp-15', 'Écureuil roux', 'Mammifères', 'Rongeurs')],
  ['sp-16', makeSpecies('sp-16', 'Vulcain', 'Insectes', 'Papillons')],
  ['sp-17', makeSpecies('sp-17', 'Fadet commun', 'Insectes', 'Papillons')],
])

const mockApplyFilterEvent = vi.fn()

const mockCommuneData = new Map([
  ['80021', {
    nom: 'Amiens',
    observations: mockObservations,
    phenologie: [],
    totalObs: 646,
    totalEsp: 17,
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

// filterObservations passe-à-travers par défaut
vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: vi.fn((_obs: unknown[], _sp: unknown, _f: unknown) => _obs),
}))

// Import après les mocks
import TopEspecesBar from '../TopEspecesBar'
import { buildTopEspecesData } from '../TopEspecesBar'
import { useAppStore } from '../../../store/useAppStore'
import { filterObservations } from '../../../utils/filterUtils'

beforeEach(() => {
  vi.mocked(useAppStore).mockReturnValue(defaultStoreState as ReturnType<typeof useAppStore>)
  vi.mocked(filterObservations).mockImplementation(
    (_obs: unknown[], _sp: unknown, _f: unknown) => _obs as ReturnType<typeof filterObservations>
  )
  capturedData = null
  capturedProps = null
  mockApplyFilterEvent.mockClear()
})

describe('buildTopEspecesData', () => {
  const filters = makeFilters()

  // Test 1 — Top 15 : si 17 espèces, seules 15 retournées
  it('retourne au maximum 15 espèces', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      mockObservations as ReturnType<typeof filterObservations>
    )
    const result = buildTopEspecesData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    expect(result).toHaveLength(15)
  })

  // Test 2 — Tri correct : espèce #1 en dernière position (haut du chart)
  it('place l\'espèce la plus observée en dernière position (haut du chart Nivo)', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      mockObservations as ReturnType<typeof filterObservations>
    )
    const result = buildTopEspecesData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    // sp-01 a 100+50=150 obs → doit être en dernière position (data[last] = haut)
    const last = result[result.length - 1]
    expect(last.cdRef).toBe('sp-01')
    expect(last.nbObs).toBe(150) // 100 + 50 (agrégation)
  })

  // Test 3 — Agrégation correcte : même cd_ref → somme nb_obs
  it('agrège les observations du même cd_ref', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      mockObservations as ReturnType<typeof filterObservations>
    )
    const result = buildTopEspecesData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    const sp01 = result.find(r => r.cdRef === 'sp-01')!
    expect(sp01.nbObs).toBe(150) // 100 + 50
  })

  // Test 4 — Nom vernaculaire : fallback sur nomValide si nomVern vide
  it('utilise nomValide quand nomVern est vide', () => {
    const spNoVern = new Map([
      ['sp-X', {
        cdRef: 'sp-X', nomValide: 'Nom Scientifique', nomComplet: '', nomVern: '',
        groupe: 'Oiseaux', group2: 'Passereaux',
        regne: 'Animalia', phylum: 'Chordata', classe: 'Aves',
        ordre: 'Passeriformes', famille: 'Turdidae',
        statuts: [], observations: [], listeRouge: undefined,
      }],
    ])
    const obs = [{ 'Cd Ref': 'sp-X', 'Nb Obs': 10, 'An Obs': 2020, 'Mois Obs': 3 }]
    vi.mocked(filterObservations).mockReturnValueOnce(
      obs as ReturnType<typeof filterObservations>
    )
    const result = buildTopEspecesData(obs as any, spNoVern, filters as any)
    expect(result[0].espece).toBe('Nom Scientifique')
  })

  // Test 5 — Troncature noms : nom > 25 chars tronqué avec '…'
  it('tronque les noms > 25 caractères avec \u2026', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      mockObservations as ReturnType<typeof filterObservations>
    )
    const result = buildTopEspecesData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    // 'Grand Capricorne du chêne long' a 30 chars > 25
    const longName = result.find(r => r.cdRef === 'sp-12')
    expect(longName).toBeDefined()
    expect(longName!.espece.length).toBeLessThanOrEqual(25)
    expect(longName!.espece).toContain('\u2026')
  })

  // Test 6 — Groupe correct : group2 utilisé, fallback groupe puis 'Autre'
  it('utilise group2 pour le groupe, avec fallback', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      mockObservations as ReturnType<typeof filterObservations>
    )
    const result = buildTopEspecesData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    const sp01 = result.find(r => r.cdRef === 'sp-01')!
    expect(sp01.groupe).toBe('Passereaux') // group2

    // Tester le fallback 'Autre' quand group2 et groupe sont vides
    const spNoGroup = new Map([
      ['sp-Y', {
        cdRef: 'sp-Y', nomValide: 'Test', nomComplet: '', nomVern: 'Test',
        groupe: '', group2: '',
        regne: '', phylum: '', classe: '', ordre: '', famille: '',
        statuts: [], observations: [], listeRouge: undefined,
      }],
    ])
    const obs = [{ 'Cd Ref': 'sp-Y', 'Nb Obs': 10, 'An Obs': 2020, 'Mois Obs': 3 }]
    vi.mocked(filterObservations).mockReturnValueOnce(
      obs as ReturnType<typeof filterObservations>
    )
    const result2 = buildTopEspecesData(obs as any, spNoGroup, filters as any)
    expect(result2[0].groupe).toBe('Autre')
  })

  // Test 7 — Respect des filtres
  it('utilise filterObservations pour filtrer avant le classement', () => {
    const filteredObs = mockObservations.filter(o => o['Cd Ref'] === 'sp-01')
    vi.mocked(filterObservations).mockReturnValueOnce(
      filteredObs as ReturnType<typeof filterObservations>
    )
    const result = buildTopEspecesData(
      mockObservations as any, mockSpeciesData, filters as any
    )
    expect(result).toHaveLength(1)
    expect(result[0].cdRef).toBe('sp-01')
  })

  // Test 8 — No-data quand observations vides → []
  it('retourne [] quand les observations sont vides', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      [] as ReturnType<typeof filterObservations>
    )
    const result = buildTopEspecesData([] as any, mockSpeciesData, filters as any)
    expect(result).toEqual([])
  })

  // Test 9 — cd_ref distincts
  it('somme correctement les observations du même cd_ref sur plusieurs années', () => {
    const dupObs = [
      { 'Cd Ref': 'sp-01', 'Nb Obs': 50, 'An Obs': 2019, 'Mois Obs': 6 },
      { 'Cd Ref': 'sp-01', 'Nb Obs': 100, 'An Obs': 2020, 'Mois Obs': 3 },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(
      dupObs as ReturnType<typeof filterObservations>
    )
    const result = buildTopEspecesData(dupObs as any, mockSpeciesData, filters as any)
    expect(result).toHaveLength(1)
    expect(result[0].nbObs).toBe(150)
  })

  // Test — [20-3] repli SSES + ES → 1 barre (nbObs sommé, label binôme espèce, représentant = ES)
  it('replie sous-espèce + espèce sur cd_ref_sp : 1 barre, nbObs sommé, nom de l\'espèce', () => {
    const foldSpecies = new Map([
      ['971791', makeSpecies('971791', 'Criquet duettiste', 'Insectes', 'Orthoptères')], // ES
      ['971792', makeSpecies('971792', 'Criquet duettiste ssp', 'Insectes', 'Orthoptères')], // SSES
    ])
    const foldObs = [
      { 'Cd Ref': '971792', 'Cd Ref Sp': '971791', 'Nb Obs': 30, 'An Obs': 2021, 'Mois Obs': 5 }, // SSES d'abord
      { 'Cd Ref': '971791', 'Cd Ref Sp': '971791', 'Nb Obs': 70, 'An Obs': 2022, 'Mois Obs': 6 }, // ES
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(
      foldObs as ReturnType<typeof filterObservations>
    )
    const result = buildTopEspecesData(foldObs as any, foldSpecies, filters as any)
    expect(result).toHaveLength(1)
    // Représentant = l'ES (971791) même si la SSES est rencontrée en premier
    expect(result[0].cdRef).toBe('971791')
    expect(result[0].nbObs).toBe(100) // 30 + 70
    expect(result[0].nomVern).toBe('Criquet duettiste')
  })

  // Test — [20-3] SSES seule (ES jamais observée) → 1 barre keyée cd_ref_sp, représentant = SSES
  it('replie une SSES seule sur son cd_ref_sp (représentant = la SSES, une barre)', () => {
    const foldSpecies = new Map([
      ['971792', makeSpecies('971792', 'Criquet duettiste ssp', 'Insectes', 'Orthoptères')], // SSES seule
    ])
    const foldObs = [
      { 'Cd Ref': '971792', 'Cd Ref Sp': '971791', 'Nb Obs': 12, 'An Obs': 2021, 'Mois Obs': 5 },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(
      foldObs as ReturnType<typeof filterObservations>
    )
    const result = buildTopEspecesData(foldObs as any, foldSpecies, filters as any)
    expect(result).toHaveLength(1)
    expect(result[0].cdRef).toBe('971792') // représentant = la SSES (ES jamais observée)
    expect(result[0].nbObs).toBe(12)
  })

  // Test 10 — Moins de 15 espèces
  it('retourne toutes les espèces disponibles si < 15', () => {
    const fewObs = [
      { 'Cd Ref': 'sp-01', 'Nb Obs': 10, 'An Obs': 2020, 'Mois Obs': 3 },
      { 'Cd Ref': 'sp-02', 'Nb Obs': 5, 'An Obs': 2020, 'Mois Obs': 3 },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(
      fewObs as ReturnType<typeof filterObservations>
    )
    const result = buildTopEspecesData(fewObs as any, mockSpeciesData, filters as any)
    expect(result).toHaveLength(2)
  })
})

describe('TopEspecesBar (composant)', () => {
  // Test 11 — Render no-data : communeData null
  it('affiche NoDataAnimation quand communeData est null', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: null,
    } as ReturnType<typeof useAppStore>)

    render(<TopEspecesBar codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
    expect(screen.getByText('Aucune donnée disponible pour ce classement')).toBeInTheDocument()
  })

  // Test 12 — Render no-data : commune manquante
  it('affiche NoDataAnimation quand le codeZone est inconnu', async () => {
    render(<TopEspecesBar codeZone="INCONNU" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  // Test 13 — Layout horizontal
  it('configure layout="horizontal" sur ResponsiveBar', async () => {
    render(<TopEspecesBar codeZone="80021" />)
    await waitFor(() => {
      expect(capturedProps).not.toBeNull()
    })
    expect(capturedProps!.layout).toBe('horizontal')
  })

  // Test — Affiche ResponsiveBar avec des données valides
  it('affiche ResponsiveBar avec des données valides', async () => {
    render(<TopEspecesBar codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-bar')).toBeInTheDocument()
    })
  })

  // Test — Transmet les bonnes keys à ResponsiveBar
  it('utilise keys=[\'Observations\'] et indexBy="espece"', async () => {
    render(<TopEspecesBar codeZone="80021" />)
    await waitFor(() => {
      expect(capturedProps).not.toBeNull()
    })
    expect(capturedProps!.keys).toEqual(['Observations'])
    expect(capturedProps!.indexBy).toBe('espece')
  })

  // Test — Les données contiennent ObservationsColor pour les couleurs per-bar
  it('injecte ObservationsColor dans chaque datum pour les couleurs per-bar', async () => {
    render(<TopEspecesBar codeZone="80021" />)
    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })
    capturedData!.forEach((d: any) => {
      expect(d).toHaveProperty('ObservationsColor')
      expect(typeof d.ObservationsColor).toBe('string')
    })
  })

  // Test — Appelle filterObservations avec les bons arguments
  it('appelle filterObservations avec les observations et les filtres du store', async () => {
    render(<TopEspecesBar codeZone="80021" />)
    await waitFor(() => {
      expect(vi.mocked(filterObservations)).toHaveBeenCalled()
    })
    expect(vi.mocked(filterObservations)).toHaveBeenCalledWith(
      mockObservations,
      mockSpeciesData,
      defaultStoreState.filters
    )
  })

  // Test — No-data : speciesData null
  it('affiche NoDataAnimation quand speciesData est null', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      speciesData: null,
    } as ReturnType<typeof useAppStore>)

    render(<TopEspecesBar codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  // Test — No-data : observations filtrées vides
  it('affiche NoDataAnimation quand les observations filtrées sont vides', async () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      [] as ReturnType<typeof filterObservations>
    )

    render(<TopEspecesBar codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })
})

describe('matchesSpeciesFilters — selectedEspece', () => {
  const baseSpecies = {
    cdRef: 'sp-01', nomValide: 'Test', nomComplet: '', nomVern: 'Test',
    groupe: 'Oiseaux', group2: 'Passereaux',
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves',
    ordre: 'Passeriformes', famille: 'Turdidae',
    statuts: [], observations: [], listeRouge: undefined,
  }

  // Test 15 — selectedEspece ne match pas
  it('retourne false si selectedEspece ne correspond pas au cdRef', async () => {
    const mod = await vi.importActual<typeof import('../../../utils/filterUtils')>('../../../utils/filterUtils')
    expect(mod.matchesSpeciesFilters(baseSpecies as any, { ...makeFilters(), selectedEspece: 'sp-99' } as any)).toBe(false)
  })

  // Test 16 — selectedEspece null
  it('retourne true si selectedEspece est null (ne filtre rien)', async () => {
    const mod = await vi.importActual<typeof import('../../../utils/filterUtils')>('../../../utils/filterUtils')
    expect(mod.matchesSpeciesFilters(baseSpecies as any, { ...makeFilters(), selectedEspece: null } as any)).toBe(true)
  })

  // Test 17 — selectedEspece match
  it('retourne true si selectedEspece correspond au cdRef', async () => {
    const mod = await vi.importActual<typeof import('../../../utils/filterUtils')>('../../../utils/filterUtils')
    expect(mod.matchesSpeciesFilters(baseSpecies as any, { ...makeFilters(), selectedEspece: 'sp-01' } as any)).toBe(true)
  })
})
