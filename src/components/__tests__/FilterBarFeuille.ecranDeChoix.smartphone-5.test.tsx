// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-5 — la feuille de filtres du TERRITOIRE (et de la comparaison) avec
 * ses écrans de choix : AC2 (rien ne flotte, des lignes), AC3 (un seul `FocusLock`, Escape qui
 * dépile puis ferme, focus rendu à la ligne), AC4 (pied conforme à D6).
 *
 * Bouchons repris de `FilterBarFeuille.28-3.3.test.tsx` (le gabarit est mocké : jsdom n'a pas de
 * `matchMedia`). `react-focus-lock` est mocké pour COMPTER ses instances (docs/accessibility.md §6).
 */
import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Gabarit } from '../../hooks/useGabarit'
import { auditA11y } from '../../test/axe'

vi.mock('react-focus-lock', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="focus-lock">{children}</div>,
}))

const makeFilters = (overrides: Record<string, unknown> = {}) => ({
  selectedMois: null, anneeDebut: null, anneeFin: null, selectedGroupe: null, selectedGroup2: null,
  selectedRegne: null, selectedPhylum: null, selectedClasse: null, selectedOrdre: null,
  selectedFamille: null, selectedRedListCategory: null, selectedStatutReglementaire: null,
  selectedEspece: null, selectedAnnee: null, excludeIncompleteYear: true, activeFilters: [],
  ...overrides,
})

const mockSpeciesData = new Map([
  ['sp1', {
    cdRef: 'sp1', nomValide: 'Turdus merula', nomComplet: 'Turdus merula L.', nomVern: 'Merle noir',
    groupe: 'Oiseaux', group2: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata',
    classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
    listeRouge: { 'CD NOM (lists!rouges)': 'sp1', 'Code Statut': 'LC', 'Label Statut': 'LC', 'Lb Adm Tr': '', 'Lb Type Statut': 'LR' },
    statuts: [], observations: [],
  }],
])

let storeState: Record<string, unknown>
let gabaritCourant: Gabarit | null = 'petit'
const applyFilterEvent = vi.fn()

vi.mock('../../store/useAppStore', () => ({ useAppStore: vi.fn(() => storeState) }))
vi.mock('../../hooks/useGabarit', () => ({ useGabarit: () => gabaritCourant }))
vi.mock('../../lib/filterConfig', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>
  return {
    ...actual,
    FILTER_REGISTRY: [
      { key: 'regne', label: 'Règne taxonomique', category: 'taxo', stateKey: 'selectedRegne' },
      { key: 'classe', label: 'Classe', category: 'taxo', stateKey: 'selectedClasse' },
      { key: 'liste_rouge', label: 'Statuts Liste Rouge', category: 'statut', stateKey: 'selectedRedListCategory' },
      { key: 'mois', label: "Mois d'observation", category: 'temporel', stateKey: 'selectedMois' },
    ],
  }
})

import FilterBar from '../FilterBar'

beforeEach(() => {
  vi.clearAllMocks()
  gabaritCourant = 'petit'
  storeState = {
    filters: makeFilters(),
    setFilter: vi.fn(),
    removeFilter: vi.fn(),
    clearFilters: vi.fn(),
    communeData: new Map(),
    speciesData: mockSpeciesData,
    adminFiltersConfig: null,
    adminDefaultAnneeDebut: null,
    applyFilterEvent,
  }
})

const ouvrirFeuille = () => fireEvent.click(screen.getByTestId('filter-sheet-trigger'))
const dialog = () => screen.getByRole('dialog')
const ecran = () => screen.getByTestId('ecran-de-choix')
const escape = () => fireEvent.keyDown(document, { key: 'Escape' })

describe('AC2 — dans la feuille, chaque menu est une ligne ; rien ne flotte', () => {
  it('des lignes « Nom : valeur », aucun combobox dans la feuille fermée sur son menu', () => {
    render(<FilterBar nbObsFiltrees={1234} />)
    ouvrirFeuille()
    expect(within(dialog()).queryAllByRole('combobox')).toHaveLength(0)
    expect(within(dialog()).getByRole('button', { name: 'Règnes : Tous' })).toBeInTheDocument()
    expect(within(dialog()).getByRole('button', { name: "Mois d'observation : Tous" })).toBeInTheDocument()
  })

  it('écran ouvert : le listbox est DANS la feuille, aucun nœud portalisé ailleurs', () => {
    render(<FilterBar nbObsFiltrees={1234} />)
    ouvrirFeuille()
    fireEvent.click(screen.getByRole('button', { name: "Mois d'observation : Tous" }))
    expect(dialog().contains(within(ecran()).getByRole('listbox'))).toBe(true)
    const horsFeuille = [...document.querySelectorAll('[role="listbox"]')].filter((n) => !dialog().contains(n))
    expect(horsFeuille).toEqual([])
  })

  it('hors feuille (`large`) : le DOM d’aujourd’hui, des combobox, aucune ligne', () => {
    gabaritCourant = 'large'
    render(<FilterBar nbObsFiltrees={1234} />)
    expect(screen.getAllByRole('combobox').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /^Règnes :/ })).toBeNull()
  })
})

describe('AC3 — écran suivant : un seul FocusLock, Escape dépile puis ferme, focus rendu', () => {
  it('« Mois d’observation » : des coches sans champ (12 ≤ S), la feuille dessous est inerte', () => {
    render(<FilterBar nbObsFiltrees={1234} />)
    ouvrirFeuille()
    fireEvent.click(screen.getByRole('button', { name: "Mois d'observation : Tous" }))
    expect(within(ecran()).queryByRole('combobox')).toBeNull()
    expect(within(ecran()).getAllByRole('option')).toHaveLength(12)
    expect(screen.getByTestId('feuille-premier-niveau')).toHaveAttribute('inert')
    expect(screen.getAllByTestId('focus-lock')).toHaveLength(1)
  })

  it('Escape : le premier dépile (feuille ouverte, focus sur la ligne), le second ferme la feuille', () => {
    render(<FilterBar nbObsFiltrees={1234} />)
    ouvrirFeuille()
    const ligne = screen.getByRole('button', { name: 'Règnes : Tous' })
    fireEvent.click(ligne)
    expect(ecran()).toBeInTheDocument()
    escape()
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
    expect(dialog()).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Règnes : Tous' }))
    escape()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('AC4 — cocher et rester, par le même `applyFilterEvent` ; pied D6', () => {
  it('cocher un mois écrit `selectedMois` par `applyFilterEvent` (règle 9), l’écran reste', () => {
    render(<FilterBar nbObsFiltrees={1234} />)
    ouvrirFeuille()
    fireEvent.click(screen.getByRole('button', { name: "Mois d'observation : Tous" }))
    fireEvent.click(within(ecran()).getByRole('option', { name: 'Mars' }))
    expect(applyFilterEvent).toHaveBeenCalledExactlyOnceWith({ filterKey: 'selectedMois', value: 3, source: 'FilterBar' })
    expect(ecran()).toBeInTheDocument()
  })

  it('le pied de l’écran dit le nombre du pied de la feuille : « Retour · 1 234 observations »', () => {
    render(<FilterBar nbObsFiltrees={1234} />)
    ouvrirFeuille()
    expect(within(screen.getByTestId('filter-sheet-footer')).getByText(/1 234 observations/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Règnes : Tous' }))
    // `formatNumberFull` sépare les milliers par une espace fine insécable (U+202F) : `\s` la couvre.
    expect(within(ecran()).getByRole('button', { name: /^Retour · 1\s234 observations$/ })).toBeInTheDocument()
  })

  it('⛔ comparaison (pas de `nbObsFiltrees`) : « Retour » nu, jamais « · 0 observation »', () => {
    render(<FilterBar />)
    ouvrirFeuille()
    fireEvent.click(screen.getByRole('button', { name: 'Règnes : Tous' }))
    const retours = within(ecran()).getAllByRole('button', { name: /Retour/ }).map((b) => b.textContent)
    expect(retours.every((t) => t === 'Retour')).toBe(true)
    expect(ecran().textContent).not.toMatch(/0 observation/)
  })
})

describe('Accessibilité (axe)', () => {
  it('la feuille en lignes, puis un écran à coches, sans violation', async () => {
    render(<FilterBar nbObsFiltrees={1234} />)
    ouvrirFeuille()
    expect(await auditA11y(dialog())).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: "Mois d'observation : Tous" }))
    expect(await auditA11y(ecran())).toEqual([])
  })
})
