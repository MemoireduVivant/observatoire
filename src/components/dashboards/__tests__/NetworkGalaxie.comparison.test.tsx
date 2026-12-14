// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import NetworkGalaxie from '../NetworkGalaxie'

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
  ['80021', { nom: 'Abbeville', observations: [mkObs('4001', 50), mkObs('4002', 20)], phenologie: [] }],
  ['80016', { nom: 'Amiens', observations: [mkObs('4001', 100), mkObs('4002', 70)], phenologie: [] }],
])

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001', groupe: 'Oiseaux', famille: 'Turdidae' }],
  ['4002', { cdRef: '4002', groupe: 'Insectes', famille: 'Carabidae' }],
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

const stableRamp = ['#2d5016', '#4a7c59']
vi.mock('../../../hooks/useChartRamp', () => ({
  useChartRamp: () => stableRamp,
}))

vi.mock('../../../hooks/useDrillBack', () => ({
  useDrillBack: () => {},
}))

vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (obs: unknown[]) => obs,
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

interface NetNode { id: string; color: string; depth: number; radius: number }
type NodeTooltipFn = (args: { node: NetNode }) => React.ReactElement
let capturedNodeTooltip: NodeTooltipFn | null = null

vi.mock('@nivo/network', () => ({
  ResponsiveNetwork: ({ nodeTooltip }: { nodeTooltip: NodeTooltipFn }) => {
    capturedNodeTooltip = nodeTooltip
    return <div data-testid="network" />
  },
}))

describe('NetworkGalaxie — tooltip miroir comparaison', () => {
  beforeEach(() => {
    capturedNodeTooltip = null
  })

  it('rend le chart en mode dashboard sans branche comparison', async () => {
    render(<NetworkGalaxie codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('network')).toBeDefined())
    expect(capturedNodeTooltip).not.toBeNull()
    const node: NetNode = { id: 'Oiseaux||Turdidae', color: '#2d5016', depth: 1, radius: 10 }
    const { container } = render(capturedNodeTooltip!({ node }))
    expect(container.textContent).toContain('Turdidae')
    expect(container.textContent).not.toContain('Amiens')
  })

  it('rend tooltip avec branche comparison quand comparisonCode présent', async () => {
    render(
      <NetworkGalaxie
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('network')).toBeDefined())
    expect(capturedNodeTooltip).not.toBeNull()
    const node: NetNode = { id: 'Oiseaux||Turdidae', color: '#2d5016', depth: 1, radius: 10 }
    const { container } = render(capturedNodeTooltip!({ node }))
    expect(container.textContent).toContain('Turdidae')
    expect(container.textContent).toContain('Abbeville')
    expect(container.textContent).toContain('Amiens')
    // Story backlog-vue-tableau-4 (D4-4) : le nœud famille a pour id `groupe||famille`, le miroir
    // est indexé de même : la valeur du territoire comparé est trouvée, pas « Hors périmètre ».
    expect(container.textContent).toContain('100')
    expect(container.textContent).not.toContain('Hors périmètre')
  })

  // P8 (code review 2026-05-03) — verrou anti-régression : si le territoire comparé
  // est vide (observations: []), la map miroir doit être vide → tooltip rend
  // le libellé `noValueLabel` posé par le composant.
  // Story `backlog-comparison-noValueLabel-topN-v010` (2026-05-05) : NetworkGalaxie
  // passe `noValueLabel: 'Hors périmètre'`. Sur ce cas (territoire totalement vide),
  // la sémantique « correcte » serait "Non observé", mais le label override fire quand
  // même — mensonge mineur acté en `deferred-work.md` (cf. entrée 2026-05-05 sur
  // l'asymétrie defensive defaults). Le scénario hors-top REEL (famille rang 41+
  // du miroir avec quelques obs) est exercé par le test suivant.
  it('rend « Hors périmètre » dans le tooltip miroir quand le territoire comparé est vide', async () => {
    const emptyComparisonCommuneData = new Map([
      ['80021', { nom: 'Abbeville', observations: [mkObs('4001', 50), mkObs('4002', 20)], phenologie: [] }],
      ['80016', { nom: 'Amiens', observations: [], phenologie: [] }],
    ])
    const originalCommuneData = defaultStoreState.communeData
    defaultStoreState.communeData = emptyComparisonCommuneData
    try {
      render(
        <NetworkGalaxie
          codeZone="80021"
          comparisonCode="80016"
          currentTerritoireLabel="Abbeville"
          comparisonTerritoireLabel="Amiens"
        />
      )
      await waitFor(() => expect(screen.getByTestId('network')).toBeDefined())
      expect(capturedNodeTooltip).not.toBeNull()
      const node: NetNode = { id: 'Oiseaux||Turdidae', color: '#2d5016', depth: 1, radius: 10 }
      const { container } = render(capturedNodeTooltip!({ node }))
      expect(container.textContent).toContain('Turdidae')
      expect(container.textContent).toContain('Amiens')
      expect(container.textContent).toContain('Hors périmètre')
      expect(container.textContent).not.toContain('Non observé')
    } finally {
      defaultStoreState.communeData = originalCommuneData
    }
  })

  // Code review 2026-05-05 fix D1 : `comparisonValueMap` applique désormais
  // `.slice(0, MAX_FAMILIES=40)` (NetworkGalaxie.tsx:70-98). Ce test exerce le scénario
  // QUI JUSTIFIE la story `backlog-comparison-noValueLabel-topN-v010` (vs le cas
  // "territoire vide" du test précédent) : Turdidae est top-1 du territoire COURANT
  // (50 obs) MAIS rang 41 du territoire COMPARÉ (1 obs vs 100 obs sur 40 autres
  // familles "Oiseaux"). Sans le cap, la map miroir renverrait 1 → tooltip "1
  // observation ← Amiens" (pas de label). Avec le cap top-40, renvoie null → "Hors
  // périmètre ← Amiens" — sémantique correcte (la famille EST observée hors-top).
  it('rend « Hors périmètre » quand la famille hover est rang 41+ du top-40 miroir (cap top-N effectif)', async () => {
    const speciesDense = new Map<string, { cdRef: string; groupe: string; famille: string }>([
      ['4001', { cdRef: '4001', groupe: 'Oiseaux', famille: 'Turdidae' }],
    ])
    const compObs: Array<ReturnType<typeof mkObs>> = [mkObs('4001', 1)] // Turdidae rang 41 (1 obs vs 100×40)
    for (let i = 0; i < 40; i++) {
      const cdRef = `5${String(i).padStart(3, '0')}`
      speciesDense.set(cdRef, { cdRef, groupe: 'Oiseaux', famille: `Famille${i}` })
      compObs.push(mkObs(cdRef, 100))
    }

    const denseCommuneData = new Map([
      ['80021', { nom: 'Abbeville', observations: [mkObs('4001', 50)], phenologie: [] }],
      ['80016', { nom: 'Amiens', observations: compObs, phenologie: [] }],
    ])
    const originalCommuneData = defaultStoreState.communeData
    const originalSpeciesData = defaultStoreState.speciesData
    defaultStoreState.communeData = denseCommuneData
    defaultStoreState.speciesData = speciesDense as typeof defaultStoreState.speciesData
    try {
      render(
        <NetworkGalaxie
          codeZone="80021"
          comparisonCode="80016"
          currentTerritoireLabel="Abbeville"
          comparisonTerritoireLabel="Amiens"
        />
      )
      await waitFor(() => expect(screen.getByTestId('network')).toBeDefined())
      expect(capturedNodeTooltip).not.toBeNull()
      const node: NetNode = { id: 'Oiseaux||Turdidae', color: '#2d5016', depth: 1, radius: 10 }
      const { container } = render(capturedNodeTooltip!({ node }))
      expect(container.textContent).toContain('Turdidae')
      expect(container.textContent).toContain('Amiens')
      expect(container.textContent).toContain('Hors périmètre')
      expect(container.textContent).not.toContain('Non observé')
    } finally {
      defaultStoreState.communeData = originalCommuneData
      defaultStoreState.speciesData = originalSpeciesData
    }
  })
})
