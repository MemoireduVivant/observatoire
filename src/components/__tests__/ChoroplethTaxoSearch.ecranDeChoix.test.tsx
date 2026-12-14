// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `ChoroplethTaxoSearch` dans le menu Territoire sous 1024 px (story backlog-smartphone-5, la
 * capture « Per »). AC1 à AC4, D3 (l'affinage devient un retour), D4 (« Tous les taxons »).
 */
import React from 'react'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within, waitFor, cleanup } from '@testing-library/react'
import type { ChoroplethSuggestions } from '@/lib/data/choropleth'
import { DansUneFeuille, listesHorsFeuille } from '@/test/feuille'

const loadChoroplethSuggestions = vi.fn<() => Promise<ChoroplethSuggestions>>()
vi.mock('@/lib/data/choropleth', () => ({
  loadChoroplethSuggestions: (...args: unknown[]) => loadChoroplethSuggestions(...(args as [])),
}))

type Filtre = { kind: 'espece' | 'supra'; rang: string; id: number | string; label: string }
const mockState = {
  choroplethFiltre: null as null | Filtre,
  choroplethAllowedRanks: ['groupe', 'regne', 'phylum', 'classe', 'ordre', 'famille', 'espece'],
  activeTerritoireType: 'com',
  setChoroplethFiltre: vi.fn((f: Filtre | null) => { mockState.choroplethFiltre = f }),
}
vi.mock('@/store/useAppStore', () => ({
  useAppStore: <T,>(selector?: (s: typeof mockState) => T) => (selector ? selector(mockState) : mockState),
}))

import ChoroplethTaxoSearch from '../ChoroplethTaxoSearch'

const DECOUVERTE: ChoroplethSuggestions = {
  categories: [{ rang: 'groupe', label: 'Groupes', items: [{ id: 'Oiseaux', label: 'Oiseaux' }, { id: 'Mammifères', label: 'Mammifères' }] }],
}
const RECHERCHE: ChoroplethSuggestions = {
  categories: [
    { rang: 'famille', label: 'Familles', items: [{ id: 'Percidae', label: 'Percidés', parent: 'Perciformes' }] },
    { rang: 'espece', label: 'Espèces', items: [{ id: 4242, label: 'Perche commune', parent: 'Perca fluviatilis' }] },
  ],
}
const ENFANTS: ChoroplethSuggestions = {
  categories: [{ rang: 'ordre', label: 'Ordres', items: [{ id: 'Passeriformes', label: 'Passereaux' }] }],
}

const ligne = () => screen.getByRole('button', { name: /^Filtrer par taxon :/ })
const ecran = () => screen.getByTestId('ecran-de-choix')

beforeEach(() => {
  vi.clearAllMocks()
  mockState.choroplethFiltre = null
  loadChoroplethSuggestions.mockImplementation(((params: { q?: string; parent?: string }) =>
    Promise.resolve(params.parent ? ENFANTS : params.q ? RECHERCHE : DECOUVERTE)) as never)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('AC1 — une source, deux rendus', () => {
  it('la même saisie (« Per ») donne les mêmes taxons, dans le même ordre, avec les mêmes sections', async () => {
    const { unmount } = render(<ChoroplethTaxoSearch />)
    const input = screen.getByRole('combobox')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'Per' } })
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2))
    const flottants = screen.getAllByRole('option').map((o) => o.textContent)
    const sectionsFlottantes = screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))
    unmount()

    render(<DansUneFeuille><ChoroplethTaxoSearch /></DansUneFeuille>)
    fireEvent.click(ligne())
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'Per' } })
    await waitFor(() => expect(within(ecran()).queryByRole('option', { name: /Perche commune/ })).not.toBeNull())
    const taxons = within(ecran()).getAllByRole('option').map((o) => o.textContent).filter((t) => !/^Tous les taxons|^Parcourir/.test(t ?? ''))
    expect(taxons).toEqual(flottants)
    // Les sections de l'écran portent le libellé de la catégorie ; la liste flottante le préfixait.
    expect(within(ecran()).getAllByRole('group').map((g) => `Suggestions : ${g.getAttribute('aria-label')}`)).toEqual(sectionsFlottantes)
  })
})

describe('AC2, AC3 — dans la feuille', () => {
  it('une ligne « Filtrer par taxon : Tous », champ focalisé dans le geste, rien hors de la feuille', async () => {
    vi.useFakeTimers()
    render(<DansUneFeuille><ChoroplethTaxoSearch /></DansUneFeuille>)
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(ligne().textContent).toBe('Filtrer par taxon : Tous')
    fireEvent.click(ligne())
    const champ = within(ecran()).getByRole('combobox')
    expect(document.activeElement).toBe(champ)
    expect(champ.className).toMatch(/text-base/)
    expect(listesHorsFeuille()).toEqual([])
    expect(document.querySelector('[data-testid="choropleth-taxo-dropdown"]')).toBeNull()
  })
})

describe('AC4, D3, D4 — choix simple, l’affinage devient un retour', () => {
  it('choisir un taxon supra applique le filtre et revient ; la puce est dans le menu ; rouvrir propose ses enfants', async () => {
    const { rerender } = render(<DansUneFeuille><ChoroplethTaxoSearch /></DansUneFeuille>)
    fireEvent.click(ligne())
    await waitFor(() => expect(within(ecran()).queryByRole('option', { name: /Oiseaux/ })).not.toBeNull())
    // D4 : « Tous les taxons » en tête, coché quand aucun filtre n'est posé.
    expect(within(ecran()).getAllByRole('option')[0]).toHaveAccessibleName(/Tous les taxons/)
    expect(within(ecran()).getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')

    fireEvent.click(within(ecran()).getByRole('option', { name: /Oiseaux/ }))
    expect(mockState.setChoroplethFiltre).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'supra', rang: 'groupe', id: 'Oiseaux' }))
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()

    rerender(<DansUneFeuille><ChoroplethTaxoSearch /></DansUneFeuille>)
    expect(ligne().textContent).toBe('Filtrer par taxon : Oiseaux')
    expect(screen.getByRole('button', { name: 'Retirer le filtre Oiseaux' })).toBeInTheDocument()

    fireEvent.click(ligne())
    await waitFor(() => expect(within(ecran()).queryByRole('option', { name: /Passereaux/ })).not.toBeNull())
    expect(loadChoroplethSuggestions).toHaveBeenLastCalledWith(expect.objectContaining({ parent: 'groupe:Oiseaux' }), expect.anything())
    // « Parcourir les groupes » en tête en mode affinage : il reste dans l'écran, sur les groupes.
    fireEvent.click(within(ecran()).getByRole('option', { name: /Parcourir les groupes/ }))
    expect(ecran()).toBeInTheDocument()
    await waitFor(() => expect(within(ecran()).queryByRole('option', { name: /Mammifères/ })).not.toBeNull())
  })

  it('« Tous les taxons » retire le filtre et revient', async () => {
    mockState.choroplethFiltre = { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' }
    render(<DansUneFeuille><ChoroplethTaxoSearch /></DansUneFeuille>)
    fireEvent.click(ligne())
    // « Chargement… » tant que la première réponse n'est pas revenue (socle de la story 4).
    fireEvent.click(await within(ecran()).findByRole('option', { name: /Tous les taxons/ }))
    expect(mockState.setChoroplethFiltre).toHaveBeenCalledExactlyOnceWith(null)
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
  })

  it('une recherche sans résultat le dit, et offre « Parcourir les groupes »', async () => {
    loadChoroplethSuggestions.mockImplementation(((p: { q?: string }) => Promise.resolve(p.q ? { categories: [] } : DECOUVERTE)) as never)
    render(<DansUneFeuille><ChoroplethTaxoSearch /></DansUneFeuille>)
    fireEvent.click(ligne())
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'zzz' } })
    await waitFor(() => expect(within(ecran()).getByText(/Aucun taxon pour/)).toBeInTheDocument())
    expect(within(ecran()).getByRole('option', { name: /Parcourir les groupes/ })).toBeInTheDocument()
  })
})
