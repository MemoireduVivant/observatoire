// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * backlog-filtre-taxo-unifie-territoire : le champ « Groupe taxonomique » dans la barre
 * territoire, sur le VRAI store.
 *
 * ⚠️ Vrai store, et c'est la condition de la preuve : l'AC qui tranche le lot (AC8) est une
 * égalité d'ÉTAT : le lien de partage produit par le champ unifié et par le menu du rang doit
 * être byte-identique. Deux `vi.fn()` comparés seraient verts le jour où le champ écrirait dans
 * une septième clé de store.
 *
 * ⚠️ Branche non couvrable en E2E (serveur Playwright sans DB ⇒ `filters_config` absente ⇒ champ
 * absent). La preuve de rendu vit ici.
 */
import React from 'react'
import { render, screen, fireEvent, within, cleanup, act } from '@testing-library/react'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import FilterBar from '../FilterBar'
import { useAppStore } from '../../store/useAppStore'
import { getDefaultFilterItems } from '../../lib/filterConfig'
import { LIBELLE_RECHERCHE_TAXO_UNIFIEE } from '../RechercheTaxonUnifiee'
import { generateTerritoireShareLink } from '../../utils/urlUtils'
import type { SpeciesData } from '../../utils/dataJoiner'

const ETAT_INITIAL = useAppStore.getState()

const espece = (cdRef: string, o: Partial<SpeciesData>, nbObs: number): [string, SpeciesData] => [cdRef, {
  cdRef, nomValide: `Nom ${cdRef}`, nomComplet: `Nom ${cdRef}`, nomVern: '', groupe: '', statuts: [],
  regne: 'Animalia', phylum: 'Chordata', classe: '', ordre: '', famille: '', group2: '',
  observations: [{ 'Insee (Synthese!Insee)': '80001', 'An Obs': 2020, 'Cd Ref': cdRef, 'Nb Obs': nbObs }],
  ...o,
}]

const SPECIES = new Map<string, SpeciesData>([
  espece('1', { classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', group2: 'Oiseaux' }, 500),
  espece('2', { classe: 'Aves', ordre: 'Passeriformes', famille: 'Paridae', group2: 'Oiseaux' }, 300),
  espece('3', { phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Lepidoptera', famille: 'Nymphalidae', group2: 'Insectes' }, 120),
  espece('4', { classe: 'Amphibia', ordre: 'Anura', famille: 'Ranidae', group2: 'Amphibiens' }, 30),
  espece('5', { regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Rosales', famille: 'Rosaceae', group2: 'Angiospermes' }, 5),
])

/** Config d'un tenant qui a coché le champ, tous les autres filtres conservés. */
const CONFIG_AVEC_CHAMP = getDefaultFilterItems().map((i) => ({ ...i, enabled: true }))

function monter(opts: { config?: unknown; nomTerritoire?: string } = {}) {
  act(() => {
    useAppStore.setState({
      speciesData: SPECIES,
      adminFiltersConfig: ('config' in opts ? opts.config : CONFIG_AVEC_CHAMP) as never,
    })
  })
  return render(<FilterBar nomTerritoire={'nomTerritoire' in opts ? opts.nomTerritoire : 'Baie de Somme'} />)
}

const champ = () => screen.getByRole('combobox', { name: LIBELLE_RECHERCHE_TAXO_UNIFIEE })
const listboxUnifiee = () => screen.getByRole('listbox', { name: 'Groupes taxonomiques' })

function taper(texte: string) {
  fireEvent.focus(champ())
  fireEvent.change(champ(), { target: { value: texte } })
}

/** Clique une suggestion dans une section nommée. */
function choisir(section: string, libelle: string) {
  const groupe = within(listboxUnifiee()).getByRole('group', { name: section })
  const option = within(groupe).getAllByRole('option').find((o) => o.textContent?.includes(libelle))
  if (!option) throw new Error(`Suggestion « ${libelle} » absente de « ${section} »`)
  fireEvent.mouseDown(option)
}

const filtres = () => useAppStore.getState().filters
const lien = () => generateTerritoireShareLink('com', '80001', filtres() as never)

beforeEach(() => {
  act(() => { useAppStore.setState(ETAT_INITIAL, true) })
})
afterEach(() => cleanup())

describe('AC2 / AC5 : additif, jamais un remplacement', () => {
  it('instance vierge (config absente) : pas de champ unifié', () => {
    monter({ config: null })
    expect(screen.queryByRole('combobox', { name: LIBELLE_RECHERCHE_TAXO_UNIFIEE })).toBeNull()
  })

  it('coché : le champ est rendu ET tous les autres contrôles restent à l’identique', () => {
    const sansChamp = CONFIG_AVEC_CHAMP.map((i) => (i.key === 'taxon_unifie' ? { ...i, enabled: false } : i))
    const { unmount } = monter({ config: sansChamp })
    const avant = screen.getAllByRole('combobox').map((c) => c.getAttribute('aria-label') ?? c.textContent)
    const boutonsAvant = screen.getAllByRole('button').map((b) => b.textContent)
    unmount()

    monter()
    const apres = screen.getAllByRole('combobox').map((c) => c.getAttribute('aria-label') ?? c.textContent)
    expect(apres.filter((n) => n !== LIBELLE_RECHERCHE_TAXO_UNIFIEE)).toEqual(avant)
    expect(apres).toContain(LIBELLE_RECHERCHE_TAXO_UNIFIEE)
    // Le champ espèce (un bouton, pas un combobox) est toujours là.
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(expect.arrayContaining(boutonsAvant))
    expect(screen.getAllByText('Rechercher une espèce').length).toBeGreaterThan(0)
  })
})

describe('AC7 : la suggestion écrit dans le stateKey de SON rang', () => {
  it('« Oiseaux » groupe ⇒ selectedGroup2 ; « Oiseaux » classe ⇒ selectedClasse = Aves', () => {
    monter()
    taper('oiseaux')
    choisir("Groupes d'espèces", 'Oiseaux')
    expect(filtres().selectedGroup2).toBe('Oiseaux')
    choisir('Classes', 'Oiseaux')
    expect(filtres().selectedClasse).toBe('Aves')
  })

  it('« Corvidae » (le latin) ⇒ selectedFamille = Corvidae', () => {
    monter()
    taper('Corvidae')
    choisir('Familles', 'Corvid')
    expect(filtres().selectedFamille).toBe('Corvidae')
  })

  it('G6 : aucune autre clé du store n’a bougé', () => {
    monter()
    const avant = { ...filtres() }
    taper('corvid')
    choisir('Familles', 'Corvid')
    const changees = Object.keys(filtres()).filter(
      (k) => JSON.stringify(filtres()[k as keyof ReturnType<typeof filtres>]) !== JSON.stringify(avant[k as keyof typeof avant]),
    )
    expect(changees.filter((k) => k !== 'activeFilters')).toEqual(['selectedFamille'])
  })
})

describe('AC8 : parité d’URL avec le menu déroulant', () => {
  it('même sélection, même lien de partage, octet pour octet', () => {
    monter()
    taper('corvid')
    choisir('Familles', 'Corvid')
    const parChamp = lien()
    cleanup()

    act(() => { useAppStore.setState(ETAT_INITIAL, true) })
    monter()
    fireEvent.click(screen.getByRole('combobox', { name: 'Toutes les familles' }))
    fireEvent.click(within(screen.getByRole('listbox', { name: 'Toutes les familles' })).getByText(/Corvid/))
    const parMenu = lien()

    expect(parChamp).toContain('selectedFamille=Corvidae')
    expect(parChamp).toBe(parMenu)
  })
})

describe('AC9 : le menu du rang reflète la valeur posée, et le retrait est commun', () => {
  it('la valeur posée par le champ apparaît cochée dans le menu Famille', () => {
    monter()
    taper('corvid')
    choisir('Familles', 'Corvid')
    fireEvent.click(screen.getByRole('combobox', { name: 'Toutes les familles' }))
    const option = within(screen.getByRole('listbox', { name: 'Toutes les familles' }))
      .getAllByRole('option').find((o) => o.textContent?.includes('Corvid'))!
    expect(option).toHaveAttribute('aria-selected', 'true')
  })

  it('retirée par le chip, elle n’est plus cochée dans le champ unifié', () => {
    monter()
    taper('corvid')
    choisir('Familles', 'Corvid')
    fireEvent.click(screen.getByRole('button', { name: /Retirer le filtre/ }))
    expect(filtres().selectedFamille).toBeNull()
    taper('corvid')
    const option = within(within(listboxUnifiee()).getByRole('group', { name: 'Familles' })).getAllByRole('option')[0]
    expect(option).toHaveAttribute('aria-selected', 'false')
  })

  it('re-choisir la même suggestion la retire (bascule d’applyFilterEvent, comme le menu)', () => {
    monter()
    taper('corvid')
    choisir('Familles', 'Corvid')
    choisir('Familles', 'Corvid')
    expect(filtres().selectedFamille).toBeNull()
  })
})

describe('AC10 : multi-sélection : OU dans un rang, ET entre rangs', () => {
  it('deux classes s’accumulent dans selectedClasse', () => {
    monter()
    taper('aves')
    choisir('Classes', 'Oiseaux')
    taper('insecta')
    choisir('Classes', 'Insect')
    expect(filtres().selectedClasse).toEqual(['Aves', 'Insecta'])
  })

  it('une classe puis un ordre compatible : deux clés, deux chips', () => {
    monter()
    taper('aves')
    choisir('Classes', 'Oiseaux')
    taper('passeri')
    choisir('Ordres', 'Passer')
    expect(filtres().selectedClasse).toBe('Aves')
    expect(filtres().selectedOrdre).toBe('Passeriformes')
    expect(screen.getAllByRole('button', { name: /Retirer le filtre/ })).toHaveLength(2)
  })
})

describe('AC11 : état vide = découverte tirée des données du tenant', () => {
  it('au focus sans saisie : « Les plus observés ici », valeurs issues des données', () => {
    monter()
    fireEvent.focus(champ())
    const groupe = within(listboxUnifiee()).getByRole('group', { name: 'Les plus observés ici' })
    const options = within(groupe).getAllByRole('option')
    expect(options.length).toBeGreaterThanOrEqual(5)
    expect(options.length).toBeLessThanOrEqual(8)
    // Chaque suggestion porte sa puce de rang.
    expect(options.every((o) => /Groupe|Règne|Embranchement|Classe|Ordre|Famille/.test(o.textContent ?? ''))).toBe(true)
  })

  it('sans données : aucune suggestion inventée, seulement l’invite', () => {
    monter()
    act(() => { useAppStore.setState({ speciesData: new Map() }) })
    fireEvent.focus(champ())
    expect(within(listboxUnifiee()).queryAllByRole('option')).toHaveLength(0)
    expect(screen.getByText(/Saisir au moins 2 caractères/)).toBeInTheDocument()
  })
})

describe('AC12 : le « rien trouvé » nomme le territoire', () => {
  it('avec un nom', () => {
    monter()
    taper('zzz')
    expect(screen.getByText(/Aucun groupe portant « zzz » n'est observé sur Baie de Somme\./)).toBeInTheDocument()
  })

  it('sans nom (grille de comparaison) : « ici », jamais un nom au hasard', () => {
    monter({ nomTerritoire: undefined })
    taper('zzz')
    expect(screen.getByText(/n'est observé ici\./)).toBeInTheDocument()
  })

  it('d’autres filtres bornent la recherche : la phrase le dit', () => {
    monter()
    taper('aves')
    choisir('Classes', 'Oiseaux')
    taper('zzz')
    expect(screen.getByText(/sur Baie de Somme avec les filtres en cours\./)).toBeInTheDocument()
  })
})

describe('AC13 : accessibilité', () => {
  it('combobox nommé, distinct ; sections en role=group ; annonce du nombre', () => {
    monter()
    expect(screen.getAllByRole('combobox', { name: LIBELLE_RECHERCHE_TAXO_UNIFIEE })).toHaveLength(1)
    taper('oiseaux')
    expect(champ()).toHaveAttribute('aria-expanded', 'true')
    expect(champ()).toHaveAttribute('aria-controls', listboxUnifiee().id)
    expect(within(listboxUnifiee()).getAllByRole('group').map((g) => g.getAttribute('aria-label')))
      .toEqual(["Groupes d'espèces", 'Classes'])
    expect(screen.getByText('2 suggestions')).toBeInTheDocument()
  })

  it('clavier : flèche bas puis Entrée pose le filtre ; Échap ferme', () => {
    monter()
    taper('corvid')
    fireEvent.keyDown(champ(), { key: 'ArrowDown' })
    expect(champ().getAttribute('aria-activedescendant')).toBeTruthy()
    fireEvent.keyDown(champ(), { key: 'Enter' })
    expect(filtres().selectedFamille).toBe('Corvidae')
    fireEvent.keyDown(champ(), { key: 'Escape' })
    expect(champ()).toHaveAttribute('aria-expanded', 'false')
  })
})
