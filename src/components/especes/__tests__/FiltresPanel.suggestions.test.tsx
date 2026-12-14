// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * backlog-filtres-especes-4 : rangs en suggestions de valeur, champ unifié, filtres à valeur
 * unique masqués. Store RÉEL, dérivation RÉELLE ; seul le chargement du catalogue est stubé.
 *
 * AC1 combobox, saisie sans accents ni casse, plusieurs valeurs, une pilule × par valeur ;
 * AC2 champ unifié alimenté par le catalogue ; AC3 nombre d'espèces par suggestion ;
 * AC4 domaine à une valeur masqué, et poser un filtre ne masque rien ; AC6 `applyFilterEvent`.
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { useAppStore } from '@/store/useAppStore'
import { _viderCachesDerivation } from '@/lib/especes/catalogueDerivation'
import { LIBELLE_RECHERCHE_TAXO_UNIFIEE } from '@/components/RechercheTaxonUnifiee'

const ligne = (p: Partial<EspeceCatalogue>): EspeceCatalogue =>
  ({
    cd_ref: 1, cd_ref_sp: 1, nom_valide: 'x', nom_vern: null, group1_inpn: null, nb_obs: 10, nb_communes: 1,
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Paridae',
    group2_inpn: 'Oiseaux',
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
    ...p,
  }) as EspeceCatalogue

/** Un tenant faune (biodivhdf) : un seul règne, deux classes. */
const FIXTURE: EspeceCatalogue[] = [
  ligne({ cd_ref: 1, cd_ref_sp: 1, famille: 'Paridae' }),
  ligne({ cd_ref: 2, cd_ref_sp: 2, famille: 'Paridae' }),
  ligne({ cd_ref: 3, cd_ref_sp: 3, famille: 'Passeridae' }),
  ligne({ cd_ref: 4, cd_ref_sp: 4, ordre: 'Falconiformes', famille: 'Falconidae' }),
  ligne({ cd_ref: 5, cd_ref_sp: 5, phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Odonata', famille: 'Libellulidae', group2_inpn: 'Insectes', nb_obs: 500 }),
]

const etat = { catalogue: FIXTURE as EspeceCatalogue[], loading: false }
vi.mock('@/hooks/useCatalogueEspeces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCatalogueEspeces')>()
  return { ...actual, useCatalogueEspeces: () => ({ catalogue: etat.catalogue, loading: etat.loading, error: null }) }
})

import FiltresPanel from '../FiltresPanel'

beforeEach(() => {
  etat.catalogue = FIXTURE
  etat.loading = false
  _viderCachesDerivation()
  act(() => useAppStore.getState().clearFilters())
})

const champ = (nom: string) => screen.getByRole('combobox', { name: nom })
function ouvrir(nom: string) {
  fireEvent.click(champ(nom))
  return screen.getByRole('listbox', { name: nom })
}
/**
 * Le libellé et le compte d'une suggestion, sans sa SOUS-LIGNE latine (série `backlog-noms-fr`,
 * D-N11) : ces cas portent sur le libellé, la sous-ligne a ses propres cas en fin de fichier.
 */
const libellesOptions = (listbox: HTMLElement) =>
  within(listbox).getAllByRole('option').map((o) => {
    const copie = o.cloneNode(true) as HTMLElement
    copie.querySelectorAll('[data-testid="suggestion-rang-latin"]').forEach((n) => n.remove())
    return copie.textContent
  })

describe('AC1 : chaque rang est un champ à suggestions (combobox WAI-ARIA)', () => {
  it('le champ porte le contrat combobox, et sa liste n’existe qu’ouverte', () => {
    render(<FiltresPanel />)
    const c = champ('Toutes les familles')
    expect(c.tagName).toBe('INPUT')
    expect(c).toHaveAttribute('aria-haspopup', 'listbox')
    expect(c).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('listbox', { name: 'Toutes les familles' })).toBeNull()
    const listbox = ouvrir('Toutes les familles')
    expect(c).toHaveAttribute('aria-expanded', 'true')
    expect(c.getAttribute('aria-controls')).toBe(listbox.id)
  })

  it('la saisie filtre les suggestions, sans accents ni casse, en français comme en latin', () => {
    render(<FiltresPanel />)
    const listbox = ouvrir('Toutes les familles')
    fireEvent.change(champ('Toutes les familles'), { target: { value: 'PASSER' } })
    expect(libellesOptions(listbox)).toEqual(['Passéridés(1)'])
    fireEvent.change(champ('Toutes les familles'), { target: { value: 'libellulidae' } })
    expect(libellesOptions(listbox)).toEqual(['Libellulidés(1)'])
  })

  it('plusieurs valeurs posées, une pilule × par valeur, écrites par applyFilterEvent', () => {
    const espion = vi.spyOn(useAppStore.getState(), 'applyFilterEvent')
    render(<FiltresPanel />)
    const listbox = ouvrir('Toutes les familles')
    fireEvent.click(within(listbox).getByText('Mésanges'))
    fireEvent.click(within(listbox).getByText('Falconidés'))
    expect(useAppStore.getState().filters.selectedFamille).toEqual(['Paridae', 'Falconidae'])
    expect(espion).toHaveBeenCalledWith({ filterKey: 'selectedFamille', value: 'Paridae', source: 'CatalogueFiltres' })
    const posees = screen.getByRole('list', { name: 'Famille : valeurs posées' })
    expect(within(posees).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Mésanges', 'Falconidés'])
    // Une option posée est cochée dans la liste.
    expect(within(listbox).getByRole('option', { name: /Mésanges/ })).toHaveAttribute('aria-selected', 'true')
    // La pilule × retire SA valeur, et elle seule.
    fireEvent.click(within(posees).getByRole('button', { name: 'Retirer Mésanges' }))
    expect(useAppStore.getState().filters.selectedFamille).toBe('Falconidae')
    espion.mockRestore()
  })

  it('clavier : flèche basse puis Entrée pose la première suggestion ; Échap ferme la liste', () => {
    render(<FiltresPanel />)
    const c = champ('Toutes les classes')
    fireEvent.keyDown(c, { key: 'ArrowDown' })
    expect(screen.getByRole('listbox', { name: 'Toutes les classes' })).toBeInTheDocument()
    fireEvent.keyDown(c, { key: 'ArrowDown' })
    expect(c.getAttribute('aria-activedescendant')).toBeTruthy()
    fireEvent.keyDown(c, { key: 'Enter' })
    expect(useAppStore.getState().filters.selectedClasse).toBe('Insecta')
    fireEvent.keyDown(c, { key: 'Escape' })
    expect(screen.queryByRole('listbox', { name: 'Toutes les classes' })).toBeNull()
  })

  it('une valeur posée hors des suggestions (arbre, adresse) garde sa pilule, en français', () => {
    act(() => useAppStore.getState().setFilter('selectedOrdre', ['Odonata']))
    render(<FiltresPanel />)
    const posees = screen.getByRole('list', { name: 'Ordre : valeurs posées' })
    expect(within(posees).getByText('Odonates')).toBeInTheDocument()
  })
})

describe('AC3 : le nombre d’espèces de chaque suggestion', () => {
  it('compté sur le catalogue filtré par les AUTRES filtres', () => {
    render(<FiltresPanel />)
    expect(libellesOptions(ouvrir('Toutes les familles'))).toEqual([
      'Falconidés(1)', 'Libellulidés(1)', 'Mésanges(2)', 'Passéridés(1)',
    ])
  })

  it('poser une classe recompte les familles, pas les classes (le champ s’exclut lui-même)', () => {
    act(() => useAppStore.getState().setFilter('selectedClasse', ['Insecta']))
    render(<FiltresPanel />)
    expect(libellesOptions(ouvrir('Toutes les familles'))).toEqual(['Libellulidés(1)'])
    expect(libellesOptions(ouvrir('Toutes les classes'))).toEqual(['Insectes(1)', 'Oiseaux(4)'])
  })
})

describe('AC4 : un domaine à une valeur n’est pas rendu, calculé une fois sur le catalogue entier', () => {
  it('le règne (« Animaux » seul) n’a pas de champ ; les autres rangs en ont un', () => {
    render(<FiltresPanel />)
    expect(screen.queryByRole('combobox', { name: 'Tous les règnes' })).toBeNull()
    expect(champ('Toutes les classes')).toBeInTheDocument()
  })

  it('⛔ poser un autre filtre ne masque rien : Classe = Insectes laisse les champs Classe, Ordre, Famille', () => {
    render(<FiltresPanel />)
    const listbox = ouvrir('Toutes les classes')
    fireEvent.click(within(listbox).getByText('Insectes'))
    // Le catalogue filtré n'a plus qu'une classe, un ordre, une famille : aucun champ ne part.
    expect(champ('Toutes les classes')).toBeInTheDocument()
    expect(champ('Tous les ordres')).toBeInTheDocument()
    expect(champ('Toutes les familles')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retirer Insectes' })).toBeInTheDocument()
  })

  it('catalogue en cours de chargement : aucun champ (le règne ne clignote pas), un statut', () => {
    etat.catalogue = []
    etat.loading = true
    render(<FiltresPanel />)
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Chargement des filtres…')
  })
})

describe('AC2 : le champ unifié, alimenté par le catalogue', () => {
  it('rendu quand `taxon_unifie` est activé ; ses suggestions portent le nombre d’espèces', () => {
    render(<FiltresPanel arbreFilterKeys={['taxon_unifie']} />)
    const c = screen.getByRole('combobox', { name: LIBELLE_RECHERCHE_TAXO_UNIFIEE })
    fireEvent.focus(c)
    fireEvent.change(c, { target: { value: 'odon' } })
    const listbox = screen.getByRole('listbox', { name: 'Groupes taxonomiques' })
    const option = within(listbox).getByRole('option', { name: /Odonates/ })
    expect(option.textContent).toContain('(1)')
    // ⛔ Une SAISIE : la suggestion écrit dans la clé EXISTANTE de son rang.
    fireEvent.mouseDown(option)
    expect(useAppStore.getState().filters.selectedOrdre).toBe('Odonata')
  })

  it('un rang à valeur unique n’est pas proposé par le champ unifié (le règne « Animaux »)', () => {
    render(<FiltresPanel arbreFilterKeys={['taxon_unifie']} />)
    const c = screen.getByRole('combobox', { name: LIBELLE_RECHERCHE_TAXO_UNIFIEE })
    fireEvent.focus(c)
    fireEvent.change(c, { target: { value: 'anima' } })
    expect(screen.queryByRole('option', { name: /Animaux/ })).toBeNull()
  })

  it('éteint (défaut) : aucun champ unifié', () => {
    render(<FiltresPanel />)
    expect(screen.queryByRole('combobox', { name: LIBELLE_RECHERCHE_TAXO_UNIFIEE })).toBeNull()
  })
})

describe('story `backlog-filtres-especes-10` (gate du 2026-10-02) : le panneau prévient la page d’un rang choisi', () => {
  it('⭐ un rang (lignée) choisi appelle `onRangChoisi`, APRÈS l’écriture du store', () => {
    const vus: unknown[] = []
    render(<FiltresPanel onRangChoisi={() => vus.push(useAppStore.getState().filters.selectedOrdre)} />)
    fireEvent.click(within(ouvrir('Tous les ordres')).getByText('Falconiformes'))
    expect(vus).toEqual(['Falconiformes'])
  })

  it('le groupe d’espèces n’est pas un rang : aucun appel', () => {
    const onRangChoisi = vi.fn()
    render(<FiltresPanel onRangChoisi={onRangChoisi} />)
    fireEvent.click(within(ouvrir("Tous les groupes d'espèces")).getByText('Insectes'))
    expect(useAppStore.getState().filters.selectedGroup2).toBeTruthy()
    expect(onRangChoisi).not.toHaveBeenCalled()
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D-N1, D-N10, D-N11) : une ligne de suggestion porte le nom
 * français, puis le latin en sous-ligne romaine ; sans nom français, le latin seul, une fois. La
 * valeur posée reste latine (D-N2).
 */
describe('Nom français, latin en sous-ligne (série backlog-noms-fr)', () => {
  it('Aves : « Oiseaux », sous-ligne « Aves » en romain ; cliquer pose « Aves »', () => {
    render(<FiltresPanel />)
    const listbox = ouvrir('Toutes les classes')
    const option = within(listbox).getByRole('option', { name: /Oiseaux/ })
    const latin = within(option).getByTestId('suggestion-rang-latin')
    expect(latin.textContent).toBe('Aves')
    expect(latin.className).not.toMatch(/\bitalic\b/)
    fireEvent.click(option)
    expect(useAppStore.getState().filters.selectedClasse).toBe('Aves')
  })

  it('famille absente du fichier : le latin seul, une fois, sans sous-ligne', () => {
    etat.catalogue = [...FIXTURE, ligne({ cd_ref: 6, cd_ref_sp: 6, phylum: 'Mollusca', classe: 'Gastropoda', ordre: 'Stylommatophora', famille: 'Succineidae' })]
    render(<FiltresPanel />)
    const option = within(ouvrir('Toutes les familles')).getByRole('option', { name: /Succineidae/ })
    expect(within(option).queryByTestId('suggestion-rang-latin')).toBeNull()
    expect((option.textContent?.match(/Succineidae/g) ?? []).length).toBe(1)
  })
})
