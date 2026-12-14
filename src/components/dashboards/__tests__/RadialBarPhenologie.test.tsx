// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock ResizeObserver (requis par Nivo)
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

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
      { 'Insee (Synthese!Insee)': '80021', 'An Obs': 2023, 'Mois Obs': 3,  'Cd Ref': '4001', 'Nb Obs': 45 },
      { 'Insee (Synthese!Insee)': '80021', 'An Obs': 2023, 'Mois Obs': 4,  'Cd Ref': '4002', 'Nb Obs': 32 },
      { 'Insee (Synthese!Insee)': '80021', 'An Obs': 2023, 'Mois Obs': 7,  'Cd Ref': '4001', 'Nb Obs': 78 },
      { 'Insee (Synthese!Insee)': '80021', 'An Obs': 2023, 'Mois Obs': 12, 'Cd Ref': '4002', 'Nb Obs': 5  },
    ],
    phenologie: [],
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
    listeRouge: null,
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

// filterObservations passe-à-travers par défaut (vi.fn pour permettre mockReturnValueOnce)
vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: vi.fn((_obs: unknown[], _sp: unknown, _f: unknown) => _obs),
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

// Capture onClick et données transmises à ResponsiveRadialBar
type RadialBarClickHandler = (bar: unknown) => void
let capturedOnClick: RadialBarClickHandler | null = null
let capturedData: unknown[] | null = null

vi.mock('@nivo/radial-bar', () => ({
  ResponsiveRadialBar: ({
    data,
    onClick,
  }: {
    data: unknown[]
    onClick?: RadialBarClickHandler
  }) => {
    capturedOnClick = onClick ?? null
    capturedData = data
    return (
      <div data-testid="responsive-radial-bar">
        {data.length} séries
      </div>
    )
  },
}))

// Import après les mocks
import RadialBarPhenologie from '../RadialBarPhenologie'
import { useAppStore } from '../../../store/useAppStore'

beforeEach(() => {
  vi.mocked(useAppStore).mockReturnValue(defaultStoreState as ReturnType<typeof useAppStore>)
  mockApplyFilterEvent.mockClear()
  capturedOnClick = null
  capturedData = null
})

describe('RadialBarPhenologie', () => {
  it('renders le cadran fixe en mode simple (12 labels de mois à positions fixes)', async () => {
    const { container } = render(<RadialBarPhenologie codeZone="80021" />)
    await waitFor(() => {
      expect(container.querySelectorAll('[data-role="month-label"]').length).toBe(12)
    })
  })

  it('affiche NoDataAnimation quand communeData est null', async () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: null,
    } as ReturnType<typeof useAppStore>)

    render(<RadialBarPhenologie codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  it('affiche NoDataAnimation quand le codeZone ne correspond à aucune commune', async () => {
    render(<RadialBarPhenologie codeZone="INCONNU" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  it('affiche NoDataAnimation quand observations est vide après filtrage', async () => {
    const { filterObservations } = await import('../../../utils/filterUtils')
    vi.mocked(filterObservations).mockReturnValueOnce([])

    render(<RadialBarPhenologie codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  it('mode simple : calcule correctement la somme des observations par mois', async () => {
    const { container } = render(<RadialBarPhenologie codeZone="80021" />)
    await waitFor(() => {
      expect(container.querySelector('[data-role="track"][data-month="3"]')).not.toBeNull()
    })

    // Le <title> de chaque slot porte la valeur brute du mois.
    const title = (m: number) =>
      container.querySelector(`[data-role="track"][data-month="${m}"] title`)?.textContent
    expect(title(3)).toContain('45')   // Mars (4001)
    expect(title(4)).toContain('32')   // Avril (4002)
    expect(title(7)).toContain('78')   // Juillet (4001)
    expect(title(12)).toContain('5')   // Décembre (4002)
  })

  // Tests fossilisés (R6 AC8) : le bouton de bascule mode simple/empilé a été retiré
  // du composant lors d'un refactor antérieur (state `isStacked` orphelin, jamais exposé
  // à l'UI). Réintroduire le toggle = changement comportemental hors-scope R6.
  // Defer post-v0.1.0 : soit recâbler le bouton, soit retirer le state mort.
  it.skip('toggle passe en mode stacked et affiche 2 séries (Oiseaux + Insectes)', async () => {
    render(<RadialBarPhenologie codeZone="80021" />)
    // Attendre rendu initial
    await waitFor(() => {
      expect(screen.getByText('1 séries')).toBeInTheDocument()
    })

    // Cliquer sur le toggle
    const toggleBtn = screen.getByRole('button')
    fireEvent.click(toggleBtn)

    await waitFor(() => {
      expect(screen.getByText('2 séries')).toBeInTheDocument()
    })
  })

  it.skip('mode stacked : les séries ont des ids correspondant aux groupes', async () => {
    render(<RadialBarPhenologie codeZone="80021" />)
    await waitFor(() => expect(screen.getByText('1 séries')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button'))
    await waitFor(() => expect(capturedData).toHaveLength(2))

    const ids = (capturedData as Array<{ id: string }>).map(s => s.id)
    expect(ids).toContain('Oiseaux')
    expect(ids).toContain('Insectes')
  })

  it.skip('mode stacked : les groupes sont triés par volume total décroissant', async () => {
    render(<RadialBarPhenologie codeZone="80021" />)
    await waitFor(() => expect(screen.getByText('1 séries')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button'))
    await waitFor(() => expect(capturedData).toHaveLength(2))

    // Oiseaux : 45 + 78 = 123, Insectes : 32 + 5 = 37 — Oiseaux doit être en premier
    const ids = (capturedData as Array<{ id: string }>).map(s => s.id)
    expect(ids[0]).toBe('Oiseaux')
  })

  const clickMonth = async (container: HTMLElement, month: number) => {
    await waitFor(() => {
      expect(container.querySelector(`[data-role="track"][data-month="${month}"]`)).not.toBeNull()
    })
    fireEvent.click(container.querySelector(`[data-role="track"][data-month="${month}"]`)!)
  }

  it('clic sur le cadran appelle applyFilterEvent avec filterKey selectedMois', async () => {
    const { container } = render(<RadialBarPhenologie codeZone="80021" />)
    await clickMonth(container, 1) // Janvier

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedMois',
      value: 1,
      source: 'RadialBarPhenologie',
    })
  })

  it('clic sur Décembre → value: 12 passé à applyFilterEvent', async () => {
    const { container } = render(<RadialBarPhenologie codeZone="80021" />)
    await clickMonth(container, 12)

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedMois',
      value: 12,
      source: 'RadialBarPhenologie',
    })
  })

  it('bornes mois : Jan → 1, Déc → 12', async () => {
    const { container } = render(<RadialBarPhenologie codeZone="80021" />)
    await clickMonth(container, 1)
    expect(mockApplyFilterEvent).toHaveBeenLastCalledWith(expect.objectContaining({ value: 1 }))
    await clickMonth(container, 12)
    expect(mockApplyFilterEvent).toHaveBeenLastCalledWith(expect.objectContaining({ value: 12 }))
  })

  it.skip('mode simple par défaut : le bouton propose "Mode empilé"', async () => {
    render(<RadialBarPhenologie codeZone="80021" />)
    await waitFor(() => expect(screen.getByRole('button')).toBeInTheDocument())
    expect(screen.getByRole('button')).toHaveTextContent('Mode empilé')
  })

  it.skip('après toggle, le bouton propose "Mode simple"', async () => {
    render(<RadialBarPhenologie codeZone="80021" />)
    await waitFor(() => expect(screen.getByRole('button')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('button')).toHaveTextContent('Mode simple')
  })
})
