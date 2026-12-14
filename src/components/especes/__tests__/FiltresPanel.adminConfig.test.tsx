// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — FiltresPanel / FiltresTaxoDropdowns, câblage admin `filters_config_arbre`
 * (story 12-2b / AC2). Vérifie que :
 *  - un filtre désactivé-admin retire son chip ET son dropdown,
 *  - l'ordre du config pilote chips + dropdowns,
 *  - `arbreFilterKeys` absent ⇒ les 6 filtres, ordre du registre (INV-E).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

// Store : état de filtres figé (classe active) + actions no-op.
const filtersState = {
  selectedRegne: null as unknown,
  selectedPhylum: null as unknown,
  selectedClasse: 'Aves' as unknown,
  selectedOrdre: null as unknown,
  selectedFamille: null as unknown,
  selectedGroup2: null as unknown,
}
vi.mock('@/store/useAppStore', () => ({
  useAppStore: (selector: (s: unknown) => unknown) =>
    selector({
      filters: filtersState,
      removeFilter: vi.fn(),
      clearFilters: vi.fn(),
      applyFilterEvent: vi.fn(),
    }),
}))

// Catalogue mocké (FiltresTaxoDropdowns) — la liste d'options n'est pas l'objet du test.
// ⚠️ Module RÉEL préservé (story B3) : la dérivation des menus passe désormais par
// `optionsMenusPartage`, qui importe `facetCatalogue` d'ici. Catalogue vide ⇒ zéro option,
// ce que ce test attendait déjà.
vi.mock('@/hooks/useCatalogueEspeces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCatalogueEspeces')>()
  return { ...actual, useCatalogueEspeces: () => ({ catalogue: [], loading: false, error: null }) }
})

// Champ de rang stubé → rend son nom en texte (isole l'ordre des champs). Depuis
// backlog-filtres-especes-4, les rangs sont des champs à suggestions, plus des `CustomSelect`.
vi.mock('../ChampRangSuggestions', () => ({
  default: ({ nom }: { nom: string }) => <div data-dropdown>{nom}</div>,
}))
// Champ unifié stubé de même : seule sa PLACE dans l'ordre est l'objet de ce fichier.
vi.mock('@/components/RechercheTaxonUnifiee', () => ({
  default: () => <div data-dropdown>Groupe taxonomique</div>,
}))

import FiltresPanel from '../FiltresPanel'

beforeEach(() => {
  filtersState.selectedClasse = 'Aves'
})

describe('FiltresPanel — câblage filters_config_arbre', () => {
  it('INV-E : sans arbreFilterKeys, le chip Classe actif est affiché', () => {
    render(<FiltresPanel />)
    // Libellé français de `Aves` (story backlog-libelles-fr-filtres-taxo).
    expect(screen.getByText('Oiseaux')).toBeTruthy()
    expect(screen.getByText('Classe:')).toBeTruthy()
  })

  it('toggle off classe → chip Classe ABSENT (filtre actif mais masqué-admin)', () => {
    render(<FiltresPanel arbreFilterKeys={['regne', 'phylum', 'ordre', 'famille', 'group2_inpn']} />)
    expect(screen.queryByText('Aves')).toBeNull()
    expect(screen.queryByText('Classe:')).toBeNull()
  })

  it('toggle off classe → dropdown Classe absent des dropdowns', () => {
    render(<FiltresPanel arbreFilterKeys={['regne', 'phylum', 'ordre', 'famille', 'group2_inpn']} />)
    expect(screen.queryByText('Toutes les classes')).toBeNull()
    expect(screen.getByText('Tous les règnes')).toBeTruthy()
  })

  it("reorder (group2 avant regne) → 1er dropdown = Groupe d'espèces", () => {
    render(
      <FiltresPanel
        arbreFilterKeys={['group2_inpn', 'regne', 'phylum', 'classe', 'ordre', 'famille']}
      />,
    )
    const dropdowns = screen.getAllByText(
      /Tous les règnes|Tous les groupes d'espèces|Toutes les classes|Tous les ordres|Toutes les familles/,
    )
    expect(dropdowns[0].textContent).toBe("Tous les groupes d'espèces")
  })

  // backlog-filtres-especes-2 : le résolveur rend aussi les entrées neuves de l'accueil Espèce.
  // Une entrée activée sans interface ne rend rien, et ne casse pas les menus des rangs.
  it('entrées non taxo activées (lieu, tri, raccourci…) : ignorées, les rangs restent rendus', () => {
    render(<FiltresPanel arbreFilterKeys={['lieu', 'classe', 'tri', 'raccourci_eee']} />)
    expect(screen.getByText('Classe:')).toBeTruthy()
    const dropdowns = screen.getAllByText(/^Tous|^Toutes/)
    expect(dropdowns.map((d) => d.textContent)).toEqual(['Toutes les classes'])
  })

  // backlog-filtres-especes-4 (AC2) : `taxon_unifie` a désormais son interface, à sa place.
  it('taxon_unifie activé : le champ unifié est rendu à sa place dans l’ordre réglé', () => {
    render(<FiltresPanel arbreFilterKeys={['famille', 'taxon_unifie', 'classe']} />)
    const champs = [...document.querySelectorAll('[data-dropdown]')].map((d) => d.textContent)
    expect(champs).toEqual(['Toutes les familles', 'Groupe taxonomique', 'Toutes les classes'])
  })

  it('taxon_unifie seul (rangs décochés) : le champ unifié, aucun champ de rang', () => {
    render(<FiltresPanel arbreFilterKeys={['taxon_unifie']} />)
    const champs = [...document.querySelectorAll('[data-dropdown]')].map((d) => d.textContent)
    expect(champs).toEqual(['Groupe taxonomique'])
  })
})
