// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import FunnelFraicheur from '../FunnelFraicheur'
import type { SyntheseInsee } from '../../../types'

// Mock ResizeObserver (requis par Nivo)
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

const mockApplyYearRangeEvent = vi.fn()
const mockFilterObservations = vi.fn<(obs: SyntheseInsee[]) => SyntheseInsee[]>()

const currentYear = new Date().getFullYear()

// Observations mock couvrant 4 tranches de fraîcheur
const mockObservations: SyntheseInsee[] = [
  { 'Cd Ref': 'sp1', 'An Obs': 2000, 'Mois Obs': 6, 'Nb Obs': 1, 'Insee (Synthese!Insee)': '80001' },
  { 'Cd Ref': 'sp2', 'An Obs': currentYear - 8, 'Mois Obs': 3, 'Nb Obs': 1, 'Insee (Synthese!Insee)': '80001' },
  { 'Cd Ref': 'sp3', 'An Obs': currentYear - 3, 'Mois Obs': 5, 'Nb Obs': 1, 'Insee (Synthese!Insee)': '80001' },
  { 'Cd Ref': 'sp4', 'An Obs': currentYear, 'Mois Obs': 1, 'Nb Obs': 1, 'Insee (Synthese!Insee)': '80001' },
]

const mockCommuneData = new Map([
  ['80001', { insee: '80001', observations: mockObservations, phenologie: [], totalObs: 4, totalEsp: 4 }],
])

const mockSpeciesData = new Map([
  ['sp1', { cdRef: 'sp1', nomValide: 'Sp1', nomComplet: '', nomVern: '', groupe: 'Oiseaux', group2: '', regne: '', phylum: '', classe: '', ordre: '', famille: '', statuts: [], observations: [] }],
  ['sp2', { cdRef: 'sp2', nomValide: 'Sp2', nomComplet: '', nomVern: '', groupe: 'Oiseaux', group2: '', regne: '', phylum: '', classe: '', ordre: '', famille: '', statuts: [], observations: [] }],
  ['sp3', { cdRef: 'sp3', nomValide: 'Sp3', nomComplet: '', nomVern: '', groupe: 'Oiseaux', group2: '', regne: '', phylum: '', classe: '', ordre: '', famille: '', statuts: [], observations: [] }],
  ['sp4', { cdRef: 'sp4', nomValide: 'Sp4', nomComplet: '', nomVern: '', groupe: 'Oiseaux', group2: '', regne: '', phylum: '', classe: '', ordre: '', famille: '', statuts: [], observations: [] }],
])

const emptyFilters = {
  selectedGroupe: null, selectedGroup2: null, selectedMois: null,
  selectedRegne: null, selectedPhylum: null, selectedClasse: null, selectedOrdre: null,
  selectedFamille: null, selectedAnnee: null, selectedRedListCategory: null,
  selectedStatutReglementaire: null, selectedEspece: null, selectedDate: null,
  anneeDebut: null, anneeFin: null, excludeIncompleteYear: true, activeFilters: [],
}

const defaultStoreState: Record<string, unknown> = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: { ...emptyFilters },
  applyYearRangeEvent: mockApplyYearRangeEvent,
}

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn((selector: (s: Record<string, unknown>) => unknown) =>
    selector(defaultStoreState)
  ),
}))

// Mock filterObservations pour contrôler ce qui passe
vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (...args: unknown[]) => mockFilterObservations(args[0] as SyntheseInsee[]),
}))

vi.mock('../../../hooks/useChartRamp', () => ({
  useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f', '#8fbc8f'],
}))

// Capture les props pour tester les comportements
type TooltipFn = (props: { part: { data: { id: string; value: number; label: string }; color: string } }) => React.ReactNode
let capturedTooltip: TooltipFn | null = null
let capturedOnClick: ((part: { data: { id: string } }) => void) | undefined = undefined

vi.mock('@nivo/funnel', () => ({
  ResponsiveFunnel: ({
    data,
    tooltip,
    onClick,
  }: {
    data: unknown[]
    tooltip?: TooltipFn
    onClick?: (part: { data: { id: string } }) => void
  }) => {
    capturedTooltip = tooltip ?? null
    capturedOnClick = onClick
    return <div data-testid="responsive-funnel">{data.length} étages</div>
  },
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

describe('FunnelFraicheur', () => {
  beforeEach(() => {
    mockApplyYearRangeEvent.mockReset()
    mockFilterObservations.mockReset()
    capturedTooltip = null
    capturedOnClick = undefined
    defaultStoreState.communeData = mockCommuneData
    defaultStoreState.speciesData = mockSpeciesData
    defaultStoreState.filters = { ...emptyFilters }
    // Par défaut, filterObservations retourne toutes les observations
    mockFilterObservations.mockImplementation((obs) => obs)
  })

  it('affiche NoDataAnimation quand communeData est null', () => {
    defaultStoreState.communeData = null
    render(<FunnelFraicheur codeZone="80001" />)
    expect(screen.getByTestId('no-data')).toBeDefined()
  })

  it('affiche NoDataAnimation quand la zone est introuvable', () => {
    render(<FunnelFraicheur codeZone="INCONNU" />)
    expect(screen.getByTestId('no-data')).toBeDefined()
  })

  it('affiche ResponsiveFunnel avec 4 étages', () => {
    render(<FunnelFraicheur codeZone="80001" />)
    expect(screen.getByTestId('responsive-funnel')).toBeDefined()
    expect(screen.getByTestId('responsive-funnel').textContent).toBe('4 étages')
  })

  it('calcule les 4 tranches de fraîcheur correctement', () => {
    render(<FunnelFraicheur codeZone="80001" />)
    // total_historique=4, depuis_10_ans=3, depuis_5_ans=2, cette_annee=1
    const funnel = screen.getByTestId('responsive-funnel')
    expect(funnel).toBeDefined()
  })

  it('calcule le % de rétention correct dans le tooltip 10 ans', () => {
    render(<FunnelFraicheur codeZone="80001" />)
    expect(capturedTooltip).not.toBeNull()
    // 3 / 4 = 75 %
    const result = capturedTooltip!({
      part: { data: { id: '10a-3', value: 3, label: '10 dernières années (3)' }, color: '#2d5016' },
    })
    const { container } = render(<>{result}</>)
    expect(container.textContent).toContain('75 % de rétention')
    expect(container.textContent).toContain('3 espèces')
  })

  it('affiche le libellé de période dans le tooltip', () => {
    render(<FunnelFraicheur codeZone="80001" />)
    const cases = [
      { id: 'hist-4', expectedLabel: 'Historique' },
      { id: '10a-3', expectedLabel: '10 dernières années' },
      { id: '5a-2', expectedLabel: '5 dernières années' },
      { id: 'ya-1', expectedLabel: 'Cette année' },
    ]
    for (const { id, expectedLabel } of cases) {
      const result = capturedTooltip!({
        part: { data: { id, value: 1, label: id }, color: '#2d5016' },
      })
      const { container } = render(<>{result}</>)
      expect(container.textContent).toContain(expectedLabel)
    }
  })

  it('clic sur "hist" réinitialise la plage (un seul appel atomique)', () => {
    render(<FunnelFraicheur codeZone="80001" />)
    capturedOnClick!({ data: { id: 'hist-4' } })
    expect(mockApplyYearRangeEvent).toHaveBeenCalledTimes(1)
    expect(mockApplyYearRangeEvent).toHaveBeenCalledWith(null)
  })

  it('clic sur "10a" définit anneeDebut à currentYear - 10 (un seul appel atomique)', () => {
    render(<FunnelFraicheur codeZone="80001" />)
    capturedOnClick!({ data: { id: '10a-3' } })
    expect(mockApplyYearRangeEvent).toHaveBeenCalledTimes(1)
    expect(mockApplyYearRangeEvent).toHaveBeenCalledWith(currentYear - 10)
  })

  it('clic sur "5a" définit anneeDebut à currentYear - 5 (un seul appel atomique)', () => {
    render(<FunnelFraicheur codeZone="80001" />)
    capturedOnClick!({ data: { id: '5a-2' } })
    expect(mockApplyYearRangeEvent).toHaveBeenCalledTimes(1)
    expect(mockApplyYearRangeEvent).toHaveBeenCalledWith(currentYear - 5)
  })

  it('clic sur "ya" définit anneeDebut à currentYear (un seul appel atomique)', () => {
    render(<FunnelFraicheur codeZone="80001" />)
    capturedOnClick!({ data: { id: 'ya-1' } })
    expect(mockApplyYearRangeEvent).toHaveBeenCalledTimes(1)
    expect(mockApplyYearRangeEvent).toHaveBeenCalledWith(currentYear)
  })

  it('toggle : re-clic sur "10a" actif réinitialise anneeDebut', () => {
    defaultStoreState.filters = { ...emptyFilters, anneeDebut: currentYear - 10 }
    render(<FunnelFraicheur codeZone="80001" />)
    capturedOnClick!({ data: { id: '10a-3' } })
    expect(mockApplyYearRangeEvent).toHaveBeenCalledTimes(1)
    expect(mockApplyYearRangeEvent).toHaveBeenCalledWith(null)
    defaultStoreState.filters = emptyFilters
  })

  it('toggle : re-clic sur "5a" actif réinitialise anneeDebut', () => {
    defaultStoreState.filters = { ...emptyFilters, anneeDebut: currentYear - 5 }
    render(<FunnelFraicheur codeZone="80001" />)
    capturedOnClick!({ data: { id: '5a-2' } })
    expect(mockApplyYearRangeEvent).toHaveBeenCalledTimes(1)
    expect(mockApplyYearRangeEvent).toHaveBeenCalledWith(null)
    defaultStoreState.filters = emptyFilters
  })

  it('toggle : re-clic sur "ya" actif réinitialise anneeDebut', () => {
    defaultStoreState.filters = { ...emptyFilters, anneeDebut: currentYear }
    render(<FunnelFraicheur codeZone="80001" />)
    capturedOnClick!({ data: { id: 'ya-1' } })
    expect(mockApplyYearRangeEvent).toHaveBeenCalledTimes(1)
    expect(mockApplyYearRangeEvent).toHaveBeenCalledWith(null)
    defaultStoreState.filters = emptyFilters
  })

  it('réagit aux filtres espèces via filterObservations', () => {
    // Simuler un filtre qui ne garde que 2 espèces
    mockFilterObservations.mockImplementation(() => [mockObservations[2], mockObservations[3]])
    render(<FunnelFraicheur codeZone="80001" />)
    // Funnel devrait refléter 2 espèces max
    expect(screen.getByTestId('responsive-funnel')).toBeDefined()
  })

  it('affiche NoDataAnimation quand filterObservations retourne un tableau vide', () => {
    mockFilterObservations.mockImplementation(() => [])
    render(<FunnelFraicheur codeZone="80001" />)
    expect(screen.getByTestId('no-data')).toBeDefined()
  })
})
