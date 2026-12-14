// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-libelles-fr-filtres-taxo`, surface territoire (`FilterBar`), chaîne RÉELLE :
 * ni `formatters`, ni `filterHelpers`, ni le helper du registre ne sont mockés (contrairement à
 * `FilterBar.test.tsx`, qui stube le traducteur et ne pouvait donc pas voir ce défaut).
 *
 * R1 (positive) : chaque rang du registre sort traduit, dans son menu et dans son chip.
 * R3 (miroir) : le toggle d'une option française part au store avec la valeur LATINE.
 */
import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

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
  selectedEspece: null,
  selectedAnnee: null,
  excludeIncompleteYear: true,
  activeFilters: [],
  ...overrides,
})

const espece = (cdRef: string, o: Record<string, unknown>) => ({
  cdRef, nomValide: cdRef, nomComplet: cdRef, nomVern: '', groupe: '', listeRouge: null as unknown,
  statuts: [], observations: [], ...o,
})

const speciesData = new Map([
  ['sp1', espece('sp1', { regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', group2: 'Oiseaux' })],
  ['sp2', espece('sp2', { regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Lepidoptera', famille: 'Zzyzxidae', group2: 'Insectes' })],
  ['sp3', espece('sp3', { regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Ardeidae', group2: 'Mammifères' })],
])

let storeState: Record<string, unknown>
const applyFilterEvent = vi.fn()

vi.mock('../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => storeState),
}))

// Seul le RENDU est réduit aux 6 axes taxonomiques (le reste du registre monte des contrôles
// hors sujet). Les `FilterDef` sont les RÉELS : si `valeursLatines` disparaît du registre, ce
// fichier rougit.
vi.mock('../../lib/filterConfig', async (importOriginal) => {
  const actual = (await importOriginal()) as typeof import('../../lib/filterConfig')
  const taxo = ['regne', 'phylum', 'classe', 'ordre', 'famille', 'group2_inpn']
  return {
    ...actual,
    FILTER_REGISTRY: actual.FILTER_REGISTRY.filter((f) => taxo.includes(f.key)),
  }
})

vi.mock('lucide-react', () => ({
  ChevronDown: () => <span />,
  Check: () => <span />,
  X: () => <span />,
  Search: () => <span />,
}))

import FilterBar from '../FilterBar'

beforeEach(() => {
  vi.clearAllMocks()
  storeState = {
    filters: makeFilters(),
    setFilter: vi.fn(),
    removeFilter: vi.fn(),
    clearFilters: vi.fn(),
    communeData: new Map(),
    speciesData,
    adminFiltersConfig: null,
    applyFilterEvent,
  }
})

function ouvrirMenu(nom: string) {
  fireEvent.click(screen.getByRole('combobox', { name: nom }))
  return screen.getByRole('listbox', { name: nom })
}

describe('R1, FilterBar : chaque rang du registre parle français dans son menu', () => {
  it.each([
    ['Tous les règnes', 'Animaux', 'Animalia'],
    ['Tous les phylums', 'Chordés', 'Chordata'],
    ['Toutes les classes', 'Oiseaux', 'Aves'],
    ['Tous les ordres', 'Papillons', 'Lepidoptera'],
    ['Toutes les familles', 'Ardéidés', 'Ardeidae'],
  ])('%s : « %s » (et plus « %s »)', (menu, fr, latin) => {
    render(<FilterBar />)
    const listbox = ouvrirMenu(menu)
    expect(within(listbox).getByText(fr)).toBeInTheDocument()
    expect(within(listbox).queryByText(latin)).toBeNull()
  })

  it('le menu Classe est trié sur le français', () => {
    render(<FilterBar />)
    const listbox = ouvrirMenu('Toutes les classes')
    const libelles = within(listbox).getAllByRole('option').map((o) => o.textContent?.trim())
    expect(libelles).toEqual(['Insectes', 'Mammifères', 'Oiseaux'])
  })

  it('AC8 : une famille absente du dictionnaire reste en latin', () => {
    render(<FilterBar />)
    const listbox = ouvrirMenu('Toutes les familles')
    expect(within(listbox).getByText('Zzyzxidae')).toBeInTheDocument()
  })

  it('AC9 : le menu Groupe d’espèces affiche ses valeurs telles quelles', () => {
    render(<FilterBar />)
    const listbox = ouvrirMenu("Tous les groupes d'espèces")
    expect(within(listbox).getByText('Oiseaux')).toBeInTheDocument()
    expect(within(listbox).getByText('Insectes')).toBeInTheDocument()
  })
})

describe('R3, le miroir : le toggle part au store avec la valeur LATINE', () => {
  it('cliquer « Oiseaux » émet `Aves`', () => {
    render(<FilterBar />)
    const listbox = ouvrirMenu('Toutes les classes')
    fireEvent.click(within(listbox).getByText('Oiseaux'))
    expect(applyFilterEvent).toHaveBeenCalled()
    const evt = applyFilterEvent.mock.calls.at(-1)![0]
    expect(evt.value).toBe('Aves')
    expect(JSON.stringify(applyFilterEvent.mock.calls)).not.toContain('Oiseaux')
  })
})

describe('AC4 : chips de filtres actifs (territoire)', () => {
  it.each([
    ['selectedRegne', ['Animalia'], 'Animaux'],
    ['selectedPhylum', ['Chordata'], 'Chordés'],
    ['selectedClasse', ['Aves'], 'Oiseaux'],
    ['selectedOrdre', ['Lepidoptera'], 'Papillons'],
    ['selectedFamille', ['Ardeidae'], 'Ardéidés'],
  ])('%s = %j ⇒ « %s » dans le trigger et le chip', (cle, valeur, fr) => {
    storeState = { ...storeState, filters: makeFilters({ [cle]: valeur }) }
    render(<FilterBar />)
    expect(screen.getAllByText(fr).length).toBeGreaterThanOrEqual(2)
  })

  it('chip multi-valeurs : chaque membre traduit', () => {
    storeState = { ...storeState, filters: makeFilters({ selectedClasse: ['Aves', 'Mammalia'] }) }
    render(<FilterBar />)
    // Trigger du menu ET chip actif : les deux lisent le français.
    expect(screen.getAllByText('Oiseaux, Mammifères').length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText('Aves, Mammalia')).toBeNull()
  })

  it('AC9 : un chip group2 n’est pas réécrit', () => {
    storeState = { ...storeState, filters: makeFilters({ selectedGroup2: ['Oiseaux'] }) }
    render(<FilterBar />)
    expect(screen.getAllByText('Oiseaux').length).toBeGreaterThanOrEqual(1)
  })
})

/**
 * Série `backlog-noms-fr` (story 4, lot B) : la pastille « Espèce » nomme l'espèce par son nom
 * français (`nomFrancaisEspece`, D-N4), jamais par la liste `nom_vern` brute ; la valeur du filtre
 * reste le `cd_ref` (D-N2). Les pastilles supra (AC4 ci-dessus) ne changent pas.
 */
describe('Pastille espèce (backlog-noms-fr)', () => {
  const avecEspeces = new Map([
    ...speciesData,
    ['54383', espece('54383', { nomValide: 'Gonepteryx rhamni', nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)' })],
    ['999', espece('999', { nomValide: 'Xus yus', nomVern: '' })],
  ])

  it('« Citron », jamais la liste brute', () => {
    storeState = { ...storeState, speciesData: avecEspeces, filters: makeFilters({ selectedEspece: ['54383'] }) }
    render(<FilterBar />)
    expect(screen.getAllByText('Citron').length).toBeGreaterThanOrEqual(1)
    expect(document.body.textContent).not.toMatch(/Limon|\(Le\)/)
  })

  it('espèce sans nom français : le latin', () => {
    storeState = { ...storeState, speciesData: avecEspeces, filters: makeFilters({ selectedEspece: ['999'] }) }
    render(<FilterBar />)
    expect(screen.getAllByText('Xus yus').length).toBeGreaterThanOrEqual(1)
  })
})
