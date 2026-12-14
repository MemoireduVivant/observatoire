// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import BumpFamilles from '../BumpFamilles'

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

const defaultFilters = {
  selectedMois: null,
  anneeDebut: null, anneeFin: null,
  selectedGroupe: null, selectedGroup2: null,
  selectedRegne: null, selectedPhylum: null,
  selectedClasse: null, selectedOrdre: null,
  selectedFamille: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedDate: null,
  selectedAnnee: null,
}

const mkObs = (cdRef: string, year: number, count: number) => ({ 'Cd Ref': cdRef, 'An Obs': year, 'Mois Obs': 3, 'Nb Obs': count })

const mockCommuneData = new Map([
  ['80021', { nom: 'Abbeville', observations: [
    mkObs('4001', 2021, 5), mkObs('4001', 2022, 7), mkObs('4001', 2023, 10),
    mkObs('4002', 2021, 2), mkObs('4002', 2022, 3), mkObs('4002', 2023, 4),
  ], phenologie: [] }],
  ['80016', { nom: 'Amiens', observations: [
    mkObs('4001', 2021, 15), mkObs('4001', 2022, 17), mkObs('4001', 2023, 20),
    mkObs('4002', 2021, 12), mkObs('4002', 2022, 13), mkObs('4002', 2023, 14),
  ], phenologie: [] }],
])

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001', famille: 'Anatidae' }],
  ['4002', { cdRef: '4002', famille: 'Carabidae' }],
])

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: defaultFilters,
  applyFilterEvent: vi.fn(),
}

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => defaultStoreState),
}))

vi.mock('../../../hooks/useChartRamp', () => ({
  useChartRamp: () => ['#2d5016', '#4a7c59'],
}))

vi.mock('../../../hooks/useStableColors', () => ({
  useStableColors: () => ['#2d5016', '#4a7c59'],
}))

vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (obs: unknown[]) => obs,
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type Point = { serie: { id: string; color: string }; data: { x: number; y: number } }
type LineSerie = { color: string; id: string }
type PointTooltipFn = (args: { point: Point }) => React.ReactElement
type LineTooltipFn = (args: { serie: LineSerie }) => React.ReactElement
let capturedPoint: PointTooltipFn | null = null
let capturedLine: LineTooltipFn | null = null

vi.mock('@nivo/bump', () => ({
  ResponsiveBump: ({ pointTooltip, lineTooltip }: { pointTooltip: PointTooltipFn; lineTooltip: LineTooltipFn }) => {
    capturedPoint = pointTooltip
    capturedLine = lineTooltip
    return <div data-testid="bump" />
  },
}))

describe('BumpFamilles — tooltip miroir comparaison', () => {
  it('rend le pointTooltip en mode dashboard sans branche comparison', async () => {
    capturedPoint = null
    render(<BumpFamilles codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('bump')).toBeDefined())
    expect(capturedPoint).not.toBeNull()
    const out = render(capturedPoint!({ point: { serie: { id: 'Anatidae', color: '#2d5016' }, data: { x: 2023, y: 1 } } }))
    expect(out.container.textContent).toContain('Anatidae')
    expect(out.container.textContent).not.toContain('Amiens')
  })

  it('rend le pointTooltip avec branche comparison quand comparisonCode présent', async () => {
    capturedPoint = null
    render(
      <BumpFamilles
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('bump')).toBeDefined())
    expect(capturedPoint).not.toBeNull()
    const out = render(capturedPoint!({ point: { serie: { id: 'Anatidae', color: '#2d5016' }, data: { x: 2023, y: 1 } } }))
    expect(out.container.textContent).toContain('Anatidae')
    expect(out.container.textContent).toContain('Abbeville')
    expect(out.container.textContent).toContain('Amiens')
  })

  it('affiche l\'année sans séparateur de milliers FR (P2 — String(year))', async () => {
    capturedPoint = null
    render(<BumpFamilles codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('bump')).toBeDefined())
    const out = render(capturedPoint!({ point: { serie: { id: 'Anatidae', color: '#2d5016' }, data: { x: 2023, y: 1 } } }))
    // Année doit apparaître brute "2023", pas "2 023" (espace narrow U+202F inséré par toLocaleString fr-FR)
    expect(out.container.textContent).toContain('2023')
    expect(out.container.textContent).not.toMatch(/2[\s  ]023/)
  })

  it('affiche "Non observé" quand la famille n\'existe pas dans le territoire comparé', async () => {
    capturedPoint = null
    // Override : comparison territory n'a pas Anatidae
    const useAppStore = (await import('../../../store/useAppStore')).useAppStore as unknown as ReturnType<typeof vi.fn>
    useAppStore.mockReturnValue({
      ...defaultStoreState,
      communeData: new Map([
        ['80021', { nom: 'Abbeville', observations: [
          mkObs('4001', 2021, 5), mkObs('4001', 2022, 7), mkObs('4001', 2023, 10),
          mkObs('4002', 2021, 2), mkObs('4002', 2022, 3), mkObs('4002', 2023, 4),
        ], phenologie: [] }],
        ['80016', { nom: 'Amiens', observations: [
          // Aucune obs Anatidae — uniquement Carabidae
          mkObs('4002', 2021, 12), mkObs('4002', 2022, 13), mkObs('4002', 2023, 14),
        ], phenologie: [] }],
      ]),
    })
    render(
      <BumpFamilles
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('bump')).toBeDefined())
    const out = render(capturedPoint!({ point: { serie: { id: 'Anatidae', color: '#2d5016' }, data: { x: 2023, y: 1 } } }))
    expect(out.container.textContent).toContain('Non observé')
    expect(out.container.textContent).not.toContain('Hors top')
    // Reset au defaultStoreState pour les tests suivants
    useAppStore.mockReturnValue(defaultStoreState)
  })

  it('affiche "Hors top 10 ← X" quand la famille existe mais hors top-N du comparé (D3)', async () => {
    capturedPoint = null
    // Setup : comparison territory a 11+ familles, dont Anatidae au rang 11+ (très peu d'obs)
    const compObs: { 'Cd Ref': string; 'An Obs': number; 'Mois Obs': number; 'Nb Obs': number }[] = []
    // 11 familles dominantes (cdRef 5001..5011, 1000 obs/an chacune sur 3 ans)
    for (let i = 1; i <= 11; i++) {
      compObs.push(
        mkObs(`50${String(i).padStart(2, '0')}`, 2021, 1000),
        mkObs(`50${String(i).padStart(2, '0')}`, 2022, 1000),
        mkObs(`50${String(i).padStart(2, '0')}`, 2023, 1000),
      )
    }
    // Anatidae présente mais minoritaire → rang ~12 (hors top 10)
    compObs.push(mkObs('4001', 2021, 1), mkObs('4001', 2022, 1), mkObs('4001', 2023, 1))

    const speciesWithMore = new Map([
      ['4001', { cdRef: '4001', famille: 'Anatidae' }],
      ['4002', { cdRef: '4002', famille: 'Carabidae' }],
    ])
    for (let i = 1; i <= 11; i++) {
      speciesWithMore.set(`50${String(i).padStart(2, '0')}`, { cdRef: `50${String(i).padStart(2, '0')}`, famille: `Famille${i}` })
    }

    const useAppStore = (await import('../../../store/useAppStore')).useAppStore as unknown as ReturnType<typeof vi.fn>
    useAppStore.mockReturnValue({
      ...defaultStoreState,
      communeData: new Map([
        ['80021', { nom: 'Abbeville', observations: [
          mkObs('4001', 2021, 5), mkObs('4001', 2022, 7), mkObs('4001', 2023, 10),
          mkObs('4002', 2021, 2), mkObs('4002', 2022, 3), mkObs('4002', 2023, 4),
        ], phenologie: [] }],
        ['80016', { nom: 'Amiens', observations: compObs, phenologie: [] }],
      ]),
      speciesData: speciesWithMore,
    })
    render(
      <BumpFamilles
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('bump')).toBeDefined())
    const out = render(capturedPoint!({ point: { serie: { id: 'Anatidae', color: '#2d5016' }, data: { x: 2023, y: 1 } } }))
    expect(out.container.textContent).toContain('Hors top 10')
    expect(out.container.textContent).toContain('Amiens')
    // Doit pas afficher "Non observé" (la famille EST observée dans le comparé)
    expect(out.container.textContent).not.toContain('Non observé')
    useAppStore.mockReturnValue(defaultStoreState)
  })
})
