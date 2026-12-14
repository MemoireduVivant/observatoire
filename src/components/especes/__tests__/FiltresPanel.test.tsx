// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — `FiltresPanel` (story prep-postepic10-13, T1/T6).
 *
 * Contenu de filtrage partagé desktop (overlay-dialog) + mobile (drawer), factorisé
 * de l'ex-`CatalogueFiltres`. Couvre : chips = source de vérité (✕ → removeFilter,
 * « Tout effacer » → clearFilters), dropdowns taxo TOUJOURS visibles (fin du
 * `showAddFilter`/progressive-disclosure), exclude-self filtering (vrai faceting).
 *
 * `useCatalogueEspeces` est stubé MAIS `facetCatalogue` reste RÉEL (importOriginal) ;
 * le store Zustand est réel (réutilisation directe du `filtersSlice`, AD4).
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { useAppStore } from '@/store/useAppStore'

const base: Omit<EspeceCatalogue, 'cd_ref' | 'nom_vern' | 'nom_valide' | 'regne' | 'group2_inpn' | 'classe' | 'ordre' | 'famille'> = {
  group1_inpn: null,
  phylum: null,
  cd_ref_regne: null,
  cd_ref_phylum: null,
  cd_ref_classe: null,
  cd_ref_ordre: null,
  cd_ref_famille: null,
  nb_obs: 10,
  nb_communes: 1,
}

const FIXTURE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1, nom_vern: 'Faucon pèlerin', nom_valide: 'Falco peregrinus', regne: 'Animalia', group2_inpn: 'Oiseaux', classe: 'Aves', ordre: 'Falconiformes', famille: 'Falconidae' },
  { ...base, cd_ref: 2, nom_vern: 'Mésange bleue', nom_valide: 'Cyanistes caeruleus', regne: 'Animalia', group2_inpn: 'Oiseaux', classe: 'Aves', ordre: 'Passeriformes', famille: 'Paridae' },
  { ...base, cd_ref: 3, nom_vern: 'Aubépine', nom_valide: 'Crataegus monogyna', regne: 'Plantae', group2_inpn: 'Angiospermes', classe: 'Magnoliopsida', ordre: 'Rosales', famille: 'Rosaceae' },
]

vi.mock('@/hooks/useCatalogueEspeces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCatalogueEspeces')>()
  return {
    ...actual,
    useCatalogueEspeces: () => ({
      catalogue: FIXTURE,
      loading: false,
      error: null,
      facet: (f: Parameters<typeof actual.facetCatalogue>[1]) => actual.facetCatalogue(FIXTURE, f),
    }),
  }
})

import FiltresPanel from '../FiltresPanel'

beforeEach(() => {
  act(() => useAppStore.getState().clearFilters())
})

describe('FiltresPanel — dropdowns taxo toujours visibles (T6, fin du showAddFilter)', () => {
  it('rend les 5 dropdowns taxonomiques sans disclosure préalable', () => {
    render(<FiltresPanel />)
    expect(screen.getByRole('combobox', { name: 'Tous les règnes' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: "Tous les groupes d'espèces" })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Toutes les classes' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Tous les ordres' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Toutes les familles' })).toBeInTheDocument()
    // Plus de bouton « Nouveau filtre » (point d'entrée = trigger entonnoir / hamburger).
    expect(screen.queryByRole('button', { name: 'Nouveau filtre' })).toBeNull()
  })

  it('ne porte plus la signature « Mémoire du Vivant » (déménagée en pied de « À propos »)', () => {
    render(<FiltresPanel />)
    expect(screen.queryByText('Mémoire du Vivant')).toBeNull()
  })
})

describe('FiltresPanel — chips = source de vérité', () => {
  it('rend un chip par filtre taxo actif (règne traduit)', () => {
    act(() => {
      useAppStore.getState().setFilter('selectedRegne', 'Animalia')
      useAppStore.getState().setFilter('selectedFamille', 'Falconidae')
    })
    render(<FiltresPanel />)
    expect(screen.getByRole('button', { name: 'Retirer le filtre Règne: Animaux' })).toBeInTheDocument()
    // Tous les rangs parlent français (story backlog-libelles-fr-filtres-taxo), pas seulement le règne.
    expect(screen.getByRole('button', { name: 'Retirer le filtre Famille: Falconidés' })).toBeInTheDocument()
  })

  it('✕ sur un chip appelle removeFilter', () => {
    act(() => useAppStore.getState().setFilter('selectedFamille', 'Falconidae'))
    render(<FiltresPanel />)
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le filtre Famille: Falconidés' }))
    expect(useAppStore.getState().filters.selectedFamille).toBeNull()
  })

  it('« Tout effacer » appelle clearFilters', () => {
    act(() => {
      useAppStore.getState().setFilter('selectedRegne', 'Animalia')
      useAppStore.getState().setFilter('selectedClasse', 'Aves')
    })
    render(<FiltresPanel />)
    fireEvent.click(screen.getByRole('button', { name: 'Tout effacer' }))
    const f = useAppStore.getState().filters
    expect(f.selectedRegne).toBeNull()
    expect(f.selectedClasse).toBeNull()
  })

  it('aucun chip ⇒ pas de bouton « Tout effacer » + hint discret', () => {
    render(<FiltresPanel />)
    expect(screen.queryByRole('button', { name: 'Tout effacer' })).toBeNull()
    expect(screen.getByText(/Aucun filtre actif/)).toBeInTheDocument()
  })
})

describe('FiltresPanel — exclude-self filtering', () => {
  it('le dropdown Famille ne montre que les familles compatibles avec le règne actif', () => {
    act(() => useAppStore.getState().setFilter('selectedRegne', 'Plantae'))
    render(<FiltresPanel />)
    fireEvent.click(screen.getByRole('combobox', { name: 'Toutes les familles' }))
    const listbox = screen.getByRole('listbox', { name: 'Toutes les familles' })
    expect(within(listbox).getByText('Rosacées')).toBeInTheDocument()
    expect(within(listbox).queryByText('Falconidés')).toBeNull()
    expect(within(listbox).queryByText('Paridés')).toBeNull()
  })
})
