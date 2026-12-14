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

// Capture des props transmises à ResponsiveLine
type LineSerieData = { id: string; data: Array<{ x: number; y: number; previousY?: number }> }
type CapturedProps = {
  data: LineSerieData[]
  xScale?: { type: string; min?: number | 'auto'; max?: number | 'auto' }
  axisBottom?: { tickValues?: number[] | undefined }
}
let capturedData: LineSerieData[] | null = null
let capturedProps: CapturedProps | null = null

// backlog-mobile-6 — la présentation mesure par `ResponsiveWrapper` : taille fournie par le factice.
vi.mock('@nivo/core', async (orig) => ({
  ...(await orig<typeof import('@nivo/core')>()),
  ResponsiveWrapper: (await import('@/test/nivoTaille')).ResponsiveWrapperFactice,
}))
vi.mock('@nivo/line', () => ({
  Line: (props: CapturedProps) => {
    capturedData = props.data
    capturedProps = props
    return (
      <div data-testid="responsive-line">
        {props.data[0]?.id ?? 'empty'}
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

// Observations couvrant 3 espèces sur 3 années
const mockObservations = [
  // Espèce A : première en 2010 (deux obs)
  { 'Cd Ref': 'sp-A', 'Nb Obs': 5, 'An Obs': 2010, 'Mois Obs': 3 },
  { 'Cd Ref': 'sp-A', 'Nb Obs': 2, 'An Obs': 2015, 'Mois Obs': 6 },
  // Espèce B : première en 2010 aussi
  { 'Cd Ref': 'sp-B', 'Nb Obs': 3, 'An Obs': 2010, 'Mois Obs': 5 },
  // Espèce C : première en 2020
  { 'Cd Ref': 'sp-C', 'Nb Obs': 1, 'An Obs': 2020, 'Mois Obs': 7 },
]

const mockCommuneData = new Map([
  ['80021', {
    nom: 'Amiens',
    observations: mockObservations,
    phenologie: [],
    totalObs: 11,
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
import AccumulationCurve from '../AccumulationCurve'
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

describe('AccumulationCurve', () => {
  // AC 1 — Le composant utilise @nivo/line (ResponsiveLine)
  it('affiche ResponsiveLine avec des données valides', async () => {
    render(<AccumulationCurve codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-line')).toBeInTheDocument()
    })
  })

  // AC 2 — Calcul correct : première année par espèce + cumulé
  it('calcule le cumulé correct par année (sp-A et sp-B en 2010, sp-C en 2020)', async () => {
    render(<AccumulationCurve codeZone="80021" />)
    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })
    const serie = capturedData![0]
    expect(serie.id).toBe('Espèces cumulées')

    // 2010 : sp-A + sp-B = 2 espèces → cumulé 2
    const point2010 = serie.data.find(d => d.x === 2010)
    expect(point2010?.y).toBe(2)

    // 2020 : sp-C → cumulé 3
    const point2020 = serie.data.find(d => d.x === 2020)
    expect(point2020?.y).toBe(3)

    // Il n'y a que 2 points (2010 et 2020)
    expect(serie.data).toHaveLength(2)
  })

  // AC 2 — Chaque cd_ref n'est compté qu'une fois (sa première année)
  it('ne compte pas sp-A deux fois malgré deux observations distinctes', async () => {
    render(<AccumulationCurve codeZone="80021" />)
    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })
    const serie = capturedData![0]
    // Si sp-A était comptée 2 fois (2010 + 2015), on aurait un point en 2015
    const point2015 = serie.data.find(d => d.x === 2015)
    expect(point2015).toBeUndefined()
  })

  // AC 5 — Tooltip : previousY enrichi dans les données
  it('enrichit les points avec previousY pour le tooltip +N nouvelles', async () => {
    render(<AccumulationCurve codeZone="80021" />)
    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })
    const serie = capturedData![0]
    // Premier point → pas de previousY
    const first = serie.data[0]
    expect(first.previousY).toBeUndefined()

    // Deuxième point → previousY = cumulé précédent (2 pour 2020)
    const second = serie.data[1]
    expect(second.previousY).toBe(2)
  })

  // AC 3 — Réagit aux filtres (filterObservations est appelé)
  it('appelle filterObservations avec les observations et les filtres du store', async () => {
    render(<AccumulationCurve codeZone="80021" />)
    await waitFor(() => {
      expect(vi.mocked(filterObservations)).toHaveBeenCalled()
    })
    expect(vi.mocked(filterObservations)).toHaveBeenCalledWith(
      mockObservations,
      mockSpeciesData,
      defaultStoreState.filters
    )
  })

  // AC 3 — Filtre actif : seules les espèces filtrées sont comptabilisées
  it('ne compte que sp-A quand filterObservations retourne uniquement sp-A', async () => {
    const filteredObs = mockObservations.filter(o => o['Cd Ref'] === 'sp-A')
    vi.mocked(filterObservations).mockReturnValueOnce(
      filteredObs as ReturnType<typeof filterObservations>
    )

    render(<AccumulationCurve codeZone="80021" />)
    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })
    const serie = capturedData![0]
    // Seulement sp-A → 1 espèce en 2010, cumulé = 1
    expect(serie.data).toHaveLength(1)
    expect(serie.data[0].x).toBe(2010)
    expect(serie.data[0].y).toBe(1)
  })

  // AC 6 — Pas de filtre croisé : pas d'applyFilterEvent dans le composant
  it('ne déclenche pas applyFilterEvent (filtre croisé désactivé)', async () => {
    const mockApplyFilter = vi.fn()
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      applyFilterEvent: mockApplyFilter,
    } as ReturnType<typeof useAppStore>)

    render(<AccumulationCurve codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-line')).toBeInTheDocument()
    })

    expect(mockApplyFilter).not.toHaveBeenCalled()
  })

  // AC 7 — État no-data : communeData null
  it('affiche NoDataAnimation quand communeData est null', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: null,
    } as ReturnType<typeof useAppStore>)

    render(<AccumulationCurve codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
    expect(screen.getByText("Aucune donnée d'accumulation disponible")).toBeInTheDocument()
  })

  // AC 7 — État no-data : codeZone inconnu
  it('affiche NoDataAnimation quand codeZone est inconnu', async () => {
    render(<AccumulationCurve codeZone="INCONNU" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  // AC 7 — État no-data : filtres excluant toutes les observations
  it('affiche NoDataAnimation quand les observations filtrées sont vides', async () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      [] as ReturnType<typeof filterObservations>
    )

    render(<AccumulationCurve codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  // AC 7 — État no-data : speciesData null
  it('affiche NoDataAnimation quand speciesData est null', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      speciesData: null,
    } as ReturnType<typeof useAppStore>)

    render(<AccumulationCurve codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  // Story 7-23 AC1 — xScale linear pour révéler les gaps temporels
  it('utilise xScale linear avec min/max bornés sur les années (gaps visibles)', async () => {
    // Fixture avec gap : 2010 → 2020 (pas de 2011-2019)
    const gapObs = [
      { 'Cd Ref': 'sp-A', 'Nb Obs': 1, 'An Obs': 2010, 'Mois Obs': 3 },
      { 'Cd Ref': 'sp-B', 'Nb Obs': 1, 'An Obs': 2020, 'Mois Obs': 7 },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(
      gapObs as ReturnType<typeof filterObservations>
    )

    render(<AccumulationCurve codeZone="80021" />)
    await waitFor(() => {
      expect(capturedProps).not.toBeNull()
    })

    // xScale doit être linear (pas point) pour rendre l'écart proportionnel
    expect(capturedProps!.xScale?.type).toBe('linear')
    expect(capturedProps!.xScale?.min).toBe(2010)
    expect(capturedProps!.xScale?.max).toBe(2020)
  })

  // backlog-mobile-6 (D4) : le max n'est plus forcé ; 11 années tiennent toutes à la taille du factice.
  it('génère des tickValues entiers, toutes les années de l\'étendue quand la place le permet', async () => {
    const gapObs = [
      { 'Cd Ref': 'sp-A', 'Nb Obs': 1, 'An Obs': 2010, 'Mois Obs': 3 },
      { 'Cd Ref': 'sp-B', 'Nb Obs': 1, 'An Obs': 2020, 'Mois Obs': 7 },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(
      gapObs as ReturnType<typeof filterObservations>
    )

    render(<AccumulationCurve codeZone="80021" />)
    await waitFor(() => {
      expect(capturedProps).not.toBeNull()
    })

    const ticks = capturedProps!.axisBottom?.tickValues
    expect(Array.isArray(ticks)).toBe(true)
    expect(ticks!.length).toBeGreaterThan(0)
    expect(ticks![0]).toBe(2010)
    expect(ticks![ticks!.length - 1]).toBe(2020)
    // Tous les ticks doivent être entiers
    ticks!.forEach((t: number) => expect(Number.isInteger(t)).toBe(true))
  })

  // Ordre chronologique des données
  it('produit les points dans l\'ordre chronologique croissant', async () => {
    // Observations dans un ordre non-chronologique
    const unorderedObs = [
      { 'Cd Ref': 'sp-C', 'Nb Obs': 1, 'An Obs': 2020, 'Mois Obs': 7 },
      { 'Cd Ref': 'sp-A', 'Nb Obs': 5, 'An Obs': 2010, 'Mois Obs': 3 },
      { 'Cd Ref': 'sp-B', 'Nb Obs': 3, 'An Obs': 2010, 'Mois Obs': 5 },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(
      unorderedObs as ReturnType<typeof filterObservations>
    )

    render(<AccumulationCurve codeZone="80021" />)
    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })
    const years = capturedData![0].data.map(d => d.x)
    expect(years).toEqual([...years].sort((a, b) => a - b))
  })
})
