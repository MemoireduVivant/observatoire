// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-libelles-fr-filtres-taxo` : surface `/especes` (`FiltresPanel` +
 * `FiltresTaxoDropdowns`), chaîne RÉELLE : registre → `libelleValeurFiltre` →
 * `translateTaxonLabel` → dictionnaire. Aucun traducteur n'est mocké.
 *
 * R1 (positive) : « Aves » sort « Oiseaux » dans le menu ET dans le chip.
 * R3 (miroir) : cliquer « Oiseaux » pose « Aves » dans le store.
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { useAppStore } from '@/store/useAppStore'
import { _viderCachesDerivation } from '@/lib/especes/catalogueDerivation'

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
  { ...base, cd_ref: 2, nom_vern: 'Hérisson', nom_valide: 'Erinaceus europaeus', regne: 'Animalia', group2_inpn: 'Mammifères', classe: 'Mammalia', ordre: 'Eulipotyphla', famille: 'Zzyzxidae' },
  { ...base, cd_ref: 3, nom_vern: 'Lézard', nom_valide: 'Podarcis muralis', regne: 'Animalia', group2_inpn: 'Reptiles', classe: 'Reptilia', ordre: 'Squamata', famille: 'Lacertidae' },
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
  _viderCachesDerivation()
  act(() => useAppStore.getState().clearFilters())
})

function ouvrirMenu(nom: string) {
  fireEvent.click(screen.getByRole('combobox', { name: nom }))
  return screen.getByRole('listbox', { name: nom })
}

describe('R1, /especes : le menu Classe parle français', () => {
  it('« Aves » s’affiche « Oiseaux », et le latin n’apparaît plus comme libellé', () => {
    render(<FiltresPanel />)
    const listbox = ouvrirMenu('Toutes les classes')
    expect(within(listbox).getByText('Oiseaux')).toBeInTheDocument()
    // Série `backlog-noms-fr` (D-N11) : le latin revient, en SOUS-LIGNE de la suggestion, jamais
    // comme libellé de l'option.
    expect(within(listbox).getByText('Aves')).toHaveAttribute('data-testid', 'suggestion-rang-latin')
  })

  it('le menu est trié sur le français (Mammifères, Oiseaux, Reptiles)', () => {
    render(<FiltresPanel />)
    const listbox = ouvrirMenu('Toutes les classes')
    // Le compteur d'espèces de chaque option (backlog-filtres-especes-4, AC3) est retiré : seul
    // l'ordre des libellés est en cause ici.
    // La sous-ligne latine (série `backlog-noms-fr`, D-N11) est retirée aussi.
    const libelles = within(listbox).getAllByRole('option').map((o) => {
      const copie = o.cloneNode(true) as HTMLElement
      copie.querySelectorAll('[data-testid="suggestion-rang-latin"]').forEach((n) => n.remove())
      return copie.textContent?.replace(/\s*\([\d\s\u202f]+\)$/, '').trim()
    })
    expect(libelles).toEqual(['Mammifères', 'Oiseaux', 'Reptiles'])
  })

  it('AC8 : une famille absente du dictionnaire reste en latin, sans marqueur', () => {
    render(<FiltresPanel />)
    const listbox = ouvrirMenu('Toutes les familles')
    expect(within(listbox).getByText('Zzyzxidae')).toBeInTheDocument()
    expect(within(listbox).getByText('Falconidés')).toBeInTheDocument()
  })

  it('AC9 : le menu Groupe d’espèces affiche ses valeurs telles quelles', () => {
    render(<FiltresPanel />)
    const listbox = ouvrirMenu("Tous les groupes d'espèces")
    expect(within(listbox).getByText('Oiseaux')).toBeInTheDocument()
    expect(within(listbox).getByText('Mammifères')).toBeInTheDocument()
  })
})

describe('R3, le miroir : la VALEUR reste latine', () => {
  it('cliquer « Oiseaux » pose « Aves » dans le store', () => {
    render(<FiltresPanel />)
    const listbox = ouvrirMenu('Toutes les classes')
    fireEvent.click(within(listbox).getByText('Oiseaux'))
    const v = useAppStore.getState().filters.selectedClasse as unknown
    expect(Array.isArray(v) ? v : [v]).toEqual(['Aves'])
  })
})

describe('AC4 : chips de filtres actifs /especes', () => {
  it.each([
    ['selectedRegne', 'Animalia', 'Règne: Animaux'],
    ['selectedClasse', 'Aves', 'Classe: Oiseaux'],
    ['selectedOrdre', 'Passeriformes', 'Ordre: Passereaux'],
    ['selectedFamille', 'Falconidae', 'Famille: Falconidés'],
    // backlog-mobile-2 (D7) : le nom du rang dérive de `RANG_LIBELLE`, comme le bandeau de
    // périmètre ; « Phylum » était une seconde table sur le même écran.
    ['selectedPhylum', 'Chordata', 'Embranchement: Chordés'],
  ] as const)('%s = %s ⇒ chip « %s »', (cle, latin, attendu) => {
    act(() => useAppStore.getState().setFilter(cle, latin))
    render(<FiltresPanel />)
    expect(screen.getByRole('button', { name: `Retirer le filtre ${attendu}` })).toBeInTheDocument()
    // Le store, lui, n'a pas bougé.
    expect(useAppStore.getState().filters[cle]).toBe(latin)
  })

  it('chip multi-valeurs : chaque membre est traduit', () => {
    act(() => useAppStore.getState().setFilter('selectedClasse', ['Aves', 'Mammalia'] as unknown as string))
    render(<FiltresPanel />)
    expect(screen.getByRole('button', { name: 'Retirer le filtre Classe: Oiseaux, Mammifères' })).toBeInTheDocument()
  })
})
