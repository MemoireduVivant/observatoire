// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import AreaBumpFamilles from '../AreaBumpFamilles'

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

type Serie = { id: string; color: string }
type TooltipFn = (args: { serie: Serie }) => React.ReactElement
let capturedTooltip: TooltipFn | null = null

vi.mock('@nivo/bump', () => ({
  ResponsiveAreaBump: ({ tooltip }: { tooltip: TooltipFn }) => {
    capturedTooltip = tooltip
    return <div data-testid="area-bump" />
  },
}))

describe('AreaBumpFamilles — tooltip miroir comparaison', () => {
  it('rend le tooltip en mode dashboard sans branche comparison', async () => {
    capturedTooltip = null
    render(<AreaBumpFamilles codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('area-bump')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!({ serie: { id: 'Anatidae', color: '#2d5016' } }))
    expect(out.container.textContent).toContain('Anatidae')
    expect(out.container.textContent).not.toContain('Amiens')
  })

  it('rend le tooltip avec branche comparison quand comparisonCode présent', async () => {
    capturedTooltip = null
    render(
      <AreaBumpFamilles
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('area-bump')).toBeDefined())
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!({ serie: { id: 'Anatidae', color: '#2d5016' } }))
    expect(out.container.textContent).toContain('Anatidae')
    expect(out.container.textContent).toContain('Abbeville')
    expect(out.container.textContent).toContain('Amiens')
  })

  it('compTotal restreint aux années communes : courant 2021-2023, comparé inclut 2018 (D4)', async () => {
    capturedTooltip = null
    // Setup : Amiens a des obs depuis 2018 (donc plus large que Abbeville 2021-2023)
    // Anatidae : Amiens 2018=100, 2019=100, 2020=100, 2021=15, 2022=17, 2023=20 → total brut = 352
    //                            mais somme alignée sur courant (2021-2023) = 15+17+20 = 52
    const useAppStore = (await import('../../../store/useAppStore')).useAppStore as unknown as ReturnType<typeof vi.fn>
    useAppStore.mockReturnValue({
      ...defaultStoreState,
      communeData: new Map([
        ['80021', { nom: 'Abbeville', observations: [
          mkObs('4001', 2021, 5), mkObs('4001', 2022, 7), mkObs('4001', 2023, 10),
          mkObs('4002', 2021, 2), mkObs('4002', 2022, 3), mkObs('4002', 2023, 4),
        ], phenologie: [] }],
        ['80016', { nom: 'Amiens', observations: [
          mkObs('4001', 2018, 100), mkObs('4001', 2019, 100), mkObs('4001', 2020, 100),
          mkObs('4001', 2021, 15), mkObs('4001', 2022, 17), mkObs('4001', 2023, 20),
        ], phenologie: [] }],
      ]),
    })
    render(
      <AreaBumpFamilles
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('area-bump')).toBeDefined())
    const out = render(capturedTooltip!({ serie: { id: 'Anatidae', color: '#2d5016' } }))
    // Comparaison restreinte aux années 2021-2023 : 15+17+20 = 52
    // Tolérance au formatage fr-FR (espace narrow possible mais pas pour 2 chiffres)
    expect(out.container.textContent).toContain('52')
    // Vérifie qu'on ne somme PAS 100+100+100+15+17+20 = 352 (bug pré-D4)
    expect(out.container.textContent).not.toContain('352')
    useAppStore.mockReturnValue(defaultStoreState)
  })
})
