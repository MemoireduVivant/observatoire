// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Vue figée (`?lock=1`) sur la Treemap taxonomique — story `spec-vue-figee-drilldown-inerte`.
 *
 * Fichier DÉDIÉ plutôt qu'ajout à `TreemapTaxonomique.comparison.test.tsx` : cette suite-là
 * mocke `@nivo/treemap` pour n'en capturer que le `tooltip`, elle n'a aucun accès au geste.
 * Ici on mocke la couche de PRÉSENTATION pour capturer `onNodeSelect`, le callback structural
 * neutre que le conteneur traduit en filtre + drill.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

type Selection = { level: string; id: string }
let capturedOnNodeSelect: ((sel: Selection) => void) | null = null

vi.mock('../presentation/TreemapTaxonomiquePresentation', () => ({
  default: ({ onNodeSelect }: { onNodeSelect?: (sel: Selection) => void }) => {
    capturedOnNodeSelect = onNodeSelect ?? null
    return <div data-testid="treemap-presentation" />
  },
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (obs: unknown[]) => obs,
}))

const mockApplyFilterEvent = vi.fn()

const mkObs = (cdRef: string, count: number) => ({ 'Cd Ref': cdRef, 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': count })

const mockCommuneData = new Map([
  ['80021', { nom: 'Abbeville', observations: [mkObs('4001', 5), mkObs('4002', 2)], phenologie: [] }],
])

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001', groupe: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae' }],
  ['4002', { cdRef: '4002', groupe: 'Insectes', regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae' }],
])

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: {
    selectedMois: null, anneeDebut: null, anneeFin: null,
    selectedGroupe: null, selectedGroup2: null,
    selectedRegne: null, selectedPhylum: null, selectedClasse: null,
    selectedOrdre: null, selectedFamille: null,
    selectedRedListCategory: null, selectedStatutReglementaire: null,
  },
  applyFilterEvent: mockApplyFilterEvent,
  isViewLocked: false,
}

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => defaultStoreState),
}))

import TreemapTaxonomique from '../TreemapTaxonomique'
import { useAppStore } from '../../../store/useAppStore'

type StoreShape = typeof defaultStoreState

/** Honore le sélecteur — `useDrillLock` lit `useAppStore(s => s.isViewLocked)`. */
const poseStore = (state: StoreShape) => {
  vi.mocked(useAppStore).mockImplementation(
    ((sel?: (s: StoreShape) => unknown) => (typeof sel === 'function' ? sel(state) : state)) as unknown as typeof useAppStore
  )
}

beforeEach(() => {
  poseStore(defaultStoreState)
  mockApplyFilterEvent.mockClear()
  capturedOnNodeSelect = null
})

describe('TreemapTaxonomique — vue figée (?lock=1)', () => {
  it('le geste n’est même pas OFFERT : `onNodeSelect` absent ⇒ ni onClick, ni curseur, ni hint', async () => {
    // `isFilterable = !!onNodeSelect` côté présentation gouverne les trois à la fois. Le clic
    // n'est donc pas seulement inerte : l'infobulle cesse d'inviter à le faire.
    poseStore({ ...defaultStoreState, isViewLocked: true })
    render(<TreemapTaxonomique codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('treemap-presentation')).toBeTruthy()
    })
    expect(capturedOnNodeSelect).toBeNull()
  })

  it('le verrou posé EN COURS DE VIE décâble le geste (pas seulement au montage)', async () => {
    const onDrillChange = vi.fn()
    const { rerender } = render(<TreemapTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(capturedOnNodeSelect).not.toBeNull()
    })

    poseStore({ ...defaultStoreState, isViewLocked: true })
    rerender(<TreemapTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)

    await waitFor(() => {
      expect(capturedOnNodeSelect).toBeNull()
    })
  })

  it('vue LIBRE : le clic pose le filtre, et le filtre posé fait descendre la vue (D6-4)', async () => {
    const onDrillChange = vi.fn()
    const { rerender } = render(<TreemapTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(capturedOnNodeSelect).not.toBeNull()
    })

    act(() => {
      capturedOnNodeSelect!({ level: 'classe', id: 'Aves' })
    })
    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedClasse',
      value: 'Aves',
      source: 'TreemapTaxonomique',
    })

    // Story `backlog-vue-tableau-6` (D6-4) : plus de pile locale, le drill SUIT le filtre. Le store
    // est mocké : on pose nous-mêmes le filtre que `applyFilterEvent` aurait écrit.
    onDrillChange.mockClear()
    poseStore({ ...defaultStoreState, filters: { ...defaultStoreState.filters, selectedClasse: 'Aves' } })
    rerender(<TreemapTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(onDrillChange.mock.calls.at(-1)?.[0]).toBe('Toutes les observations')
    })
  })

  // Série `backlog-noms-fr` (story 4, D-N1, D-N2) : le retour nomme la cible en français ; le filtre
  // de la cible reste sa valeur latine.
  it('bouton retour : la cible nommée en français (« Animaux »), jamais le `lb_nom`', async () => {
    const onDrillChange = vi.fn()
    poseStore({ ...defaultStoreState, filters: { ...defaultStoreState.filters, selectedRegne: 'Animalia', selectedClasse: 'Aves' } })
    render(<TreemapTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(onDrillChange.mock.calls.at(-1)?.[0]).toBe('Animaux')
    })
  })

  it('aucun drill local : en vue figée, la vue suit les filtres du lien, territoire changé compris', async () => {
    // Avant la story `backlog-vue-tableau-6`, une pile locale survivait au changement de
    // territoire et devait être remise à zéro par une écriture dérivée. Le drill dérive
    // désormais des filtres (D6-4) : un lien figé montre ce que ses filtres disent, rien d'autre.
    const onDrillChange = vi.fn()
    const deuxTerritoires = new Map([
      ['80021', { nom: 'Abbeville', observations: [mkObs('4001', 5), mkObs('4002', 2)], phenologie: [] }],
      ['80016', { nom: 'Amiens', observations: [mkObs('4001', 9)], phenologie: [] }],
    ])
    const fige = { ...defaultStoreState, communeData: deuxTerritoires, isViewLocked: true } as StoreShape
    poseStore({ ...fige, filters: { ...fige.filters, selectedClasse: 'Aves' } })
    const { rerender } = render(<TreemapTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)
    // Vue figée : le filtre du lien fait descendre la vue, mais aucun Retour n'est offert
    // (`removeFilter` est refusé sous verrou, un bouton mort sinon).
    await waitFor(() => {
      expect(onDrillChange).toHaveBeenCalled()
    })
    expect(onDrillChange.mock.calls.at(-1)).toEqual([null, null])

    poseStore(fige)
    rerender(<TreemapTaxonomique codeZone="80016" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(onDrillChange.mock.calls.at(-1)?.[0]).toBeNull()
    })
  })
})
