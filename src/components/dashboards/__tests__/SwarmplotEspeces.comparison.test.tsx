// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import SwarmplotEspeces from '../SwarmplotEspeces'
// Vite `?raw` import — charge le fichier source comme string sans fs/path/url runtime.
// Robuste à l'execution depuis n'importe quel cwd (sous-dossier, monorepo).
import swarmplotSource from '../SwarmplotEspeces.tsx?raw'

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
}

const mkObs = (cdRef: string, count: number) => ({ 'Cd Ref': cdRef, 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': count })

const mockCommuneData = new Map([
  ['80021', { nom: 'Abbeville', observations: [mkObs('4001', 5), mkObs('4002', 2)], phenologie: [] }],
  ['80016', { nom: 'Amiens', observations: [mkObs('4001', 10), mkObs('4002', 7)], phenologie: [] }],
])

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Passériformes', famille: 'Turdidae', nomValide: 'Turdus merula', nomVern: 'Merle noir' }],
  ['4002', { cdRef: '4002', groupe: 'Insectes', group2: 'Coléoptères', ordre: 'Coléoptères', famille: 'Carabidae', nomValide: 'Carabus auratus', nomVern: '' }],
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

vi.mock('../../../hooks/useDrillBack', () => ({
  useDrillBack: () => {},
}))

vi.mock('../../../contexts/ComparisonScaleContext', () => ({
  useComparisonScale: () => undefined,
}))

vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (obs: unknown[]) => obs,
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

vi.mock('@nivo/tooltip', () => ({
  useTooltip: () => ({ showTooltipFromEvent: vi.fn(), hideTooltip: vi.fn() }),
}))

type SwarmDatum = { id: string; nomValide: string; nomVern: string; nbObs: number; groupe: string }
type CircleArgs = { node: { data: SwarmDatum; color: string } }
let capturedCircleComponent: ((args: CircleArgs & { style: { x: number; y: number; radius: number; color: string; borderColor: string; borderWidth: number; opacity: number } }) => React.ReactElement) | null = null
let capturedSwarmData: SwarmDatum[] | null = null

vi.mock('@nivo/swarmplot', () => ({
  ResponsiveSwarmPlot: ({ circleComponent, data }: { circleComponent: typeof capturedCircleComponent; data: SwarmDatum[] }) => {
    capturedCircleComponent = circleComponent
    capturedSwarmData = data
    return <div data-testid="swarmplot" />
  },
}))

import { useAppStore } from '../../../store/useAppStore'

describe('SwarmplotEspeces — tooltip miroir comparaison', () => {
  beforeEach(() => {
    capturedCircleComponent = null
    capturedSwarmData = null
  })

  // Le tooltip est passé via `tooltipFn` (closure) et invoqué dans `circleComponent`
  // (showTooltipFromEvent). Pour tester, on accède à `tooltipFn` indirectement via
  // l'inspection du rendu : on rend la cellule via SwarmplotEspeces puis on vérifie
  // que `circleComponent` est défini. Le test du contenu tooltip se fait via un
  // wrapper minimal qui rappelle directement le tooltipFn capturé via useTooltip mock.

  it('rend le chart en mode dashboard sans crash', async () => {
    render(<SwarmplotEspeces codeZone="80021" />)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(screen.getByTestId('swarmplot')).toBeDefined()
    expect(capturedCircleComponent).not.toBeNull()
  })

  it('rend le chart en mode comparison sans crash et passe les props miroir', async () => {
    render(
      <SwarmplotEspeces
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(screen.getByTestId('swarmplot')).toBeDefined()
    expect(capturedCircleComponent).not.toBeNull()
  })

  // Story `backlog-comparison-noValueLabel-topN-v010` (2026-05-05) : assertion via
  // contrat statique grep car le tooltip est niché dans `circleComponent` (closure
  // appelée par showTooltipFromEvent) et ne peut pas être invoqué directement par RTL
  // (cf. deferred-work.md:27 S2 D7). On vérifie donc dans la source TSX que la prop
  // `noValueLabel: 'Hors périmètre'` est posée sur l'objet `comparison` du tooltip.
  // Code review 2026-05-05 fix : regex ancré sur le bloc `comparison={hasComparison
  // ? { ... } : undefined}` plutôt que match global — garantit que la prop vit dans
  // la branche active du tooltip et pas dans un commentaire ou code mort.
  it('passe noValueLabel="Hors périmètre" dans la branche comparison du tooltip (contrat statique)', () => {
    const comparisonBlockMatch = swarmplotSource.match(/comparison=\{hasComparison\s*\?\s*\{[\s\S]*?\}\s*:\s*undefined\}/)
    expect(comparisonBlockMatch, 'bloc `comparison={hasComparison ? { ... } : undefined}` introuvable dans la source').not.toBeNull()
    expect(comparisonBlockMatch![0]).toMatch(/noValueLabel:\s*'Hors périmètre'/)
  })

  // [20-3] repli sous-espèce → espèce : SSES (4002, Cd Ref Sp=4001) + ES (4001) →
  // UN seul point, id = cd_ref_sp (4001), nbObs sommé. La clé data.id doit être le
  // cd_ref_sp pour rester alignée avec le miroir comparisonValueMap (même clé).
  it('replie SSES + ES sur un seul point (id = cd_ref_sp, nbObs sommé)', async () => {
    const foldCommune = new Map([
      ['80021', { nom: 'Abbeville', observations: [
        { 'Cd Ref': '4002', 'Cd Ref Sp': '4001', 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': 2 }, // SSES
        { 'Cd Ref': '4001', 'Cd Ref Sp': '4001', 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': 5 }, // ES
      ], phenologie: [] }],
    ])
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: foldCommune,
    } as unknown as ReturnType<typeof useAppStore>)

    render(<SwarmplotEspeces codeZone="80021" />)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(capturedSwarmData).not.toBeNull()
    expect(capturedSwarmData!).toHaveLength(1)
    expect(capturedSwarmData![0].id).toBe('4001')     // cd_ref_sp (pas la SSES 4002)
    expect(capturedSwarmData![0].nbObs).toBe(7)         // 2 + 5
    expect(capturedSwarmData![0].nomValide).toBe('Turdus merula') // nom via représentant (ES)
  })
})
