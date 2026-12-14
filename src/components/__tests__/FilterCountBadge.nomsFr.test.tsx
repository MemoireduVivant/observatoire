// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Série `backlog-noms-fr` (story 4, lot B) : la ligne « Espèce » du compteur de filtres nomme
 * l'espèce par son nom français (`nomFrancaisEspece`, D-N4), jamais par la liste `nom_vern` brute ;
 * sans nom français, par son latin. La valeur du filtre reste le `cd_ref` (D-N2). Les lignes supra,
 * déjà conformes, ne sont pas rejouées ici.
 *
 * Harnais de `FilterCountBadge.pilule.test.tsx` : le VRAI cœur sous le VRAI wrapper.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { createMockStoreState, defaultFilters } from '@/test/mockStore'

const storeState = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))

vi.mock('@/store/useAppStore', () => ({
  useAppStore: (selector?: (s: unknown) => unknown) =>
    selector ? selector(storeState.current) : storeState.current,
}))
vi.mock('../../store/useAppStore', () => ({
  useAppStore: (selector?: (s: unknown) => unknown) =>
    selector ? selector(storeState.current) : storeState.current,
}))

import FilterCountBadge from '../FilterCountBadge'

const espece = (cdRef: string, nomValide: string, nomVern: string) => ({
  cdRef, nomValide, nomComplet: nomValide, nomVern, groupe: '', group2: '', listeRouge: null, statuts: [], observations: [],
})
const speciesData = new Map([
  ['54383', espece('54383', 'Gonepteryx rhamni', 'Citron (Le), Limon (Le), Piéride du Nerprun (La)')],
  ['999', espece('999', 'Xus yus', '')],
])

function ouvrir(selectedEspece: string[]) {
  storeState.current = createMockStoreState({ speciesData, filters: { ...defaultFilters, selectedEspece } })
  render(<FilterCountBadge affectedByFilters={['selectedEspece']} />)
  fireEvent.click(screen.getByRole('button', { name: /Filtres actifs : 1/ }))
}

beforeEach(() => {
  storeState.current = createMockStoreState()
})

describe('FilterCountBadge : la ligne « Espèce » (backlog-noms-fr)', () => {
  it('« Citron », jamais la liste brute', () => {
    ouvrir(['54383'])
    expect(screen.getByText('Citron')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/Limon|\(Le\)/)
  })

  it('espèce sans nom français : le latin, une fois', () => {
    ouvrir(['999'])
    expect(screen.getAllByText('Xus yus')).toHaveLength(1)
  })

  it('deux espèces : « Citron, Xus yus »', () => {
    storeState.current = createMockStoreState({ speciesData, filters: { ...defaultFilters, selectedEspece: ['54383', '999'] } })
    render(<FilterCountBadge affectedByFilters={['selectedEspece']} />)
    fireEvent.click(screen.getByRole('button', { name: /Filtres actifs : 1/ }))
    expect(screen.getByText('Citron, Xus yus')).toBeInTheDocument()
  })
})
