// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-9` : contrôles années, mois et lieux du panneau Filtres de
 * l'accueil Espèce, et leurs pilules. Store RÉEL ; seuls le chargement du catalogue, l'annuaire
 * des zones et le réseau de la surcouche sont stubés.
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { useAppStore } from '@/store/useAppStore'
import { _viderCachesDerivation } from '@/lib/especes/catalogueDerivation'
import { MAX_CODES_LIEU } from '@/lib/especes/filtresAccueilUrl'
import { __viderZonesLieu } from '@/hooks/useZonesLieu'
import { __viderSurcouche } from '@/hooks/useSurcoucheObservations'

const ligne = (p: Partial<EspeceCatalogue>): EspeceCatalogue =>
  ({
    cd_ref: 1, cd_ref_sp: 1, nom_valide: 'x', nom_vern: null, group1_inpn: null, nb_obs: 10, nb_communes: 1,
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Paridae', group2_inpn: 'Oiseaux',
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
    lr_portees: null, statuts_regl: [], premiere_annee: 1990, derniere_annee: 2020,
    ...p,
  }) as EspeceCatalogue

const FIXTURE: EspeceCatalogue[] = [
  ligne({ cd_ref: 1, premiere_annee: 1975, derniere_annee: 2010 }),
  ligne({ cd_ref: 2, cd_ref_sp: 2, premiere_annee: 2001, derniere_annee: 2024 }),
]

const etat = { catalogue: FIXTURE as EspeceCatalogue[] }
vi.mock('@/hooks/useCatalogueEspeces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCatalogueEspeces')>()
  return { ...actual, useCatalogueEspeces: () => ({ catalogue: etat.catalogue, loading: false, error: null }) }
})

const ZONES: Record<string, { code: string; nom: string; nb_obs: number; nb_esp: number }[]> = {
  com: [
    { code: '80001', nom: 'Abbeville', nb_obs: 100, nb_esp: 40 },
    { code: '80021', nom: 'Amiens', nb_obs: 900, nb_esp: 300 },
    { code: '80283', nom: 'Équennes-Éramecourt', nb_obs: 12, nb_esp: 9 },
    { code: '80016', nom: 'Albert', nb_obs: 50, nb_esp: 20 },
    { code: '80050', nom: 'Ault', nb_obs: 30, nb_esp: 15 },
  ],
  epci: [{ code: '200071', nom: 'CC du Vimeu', nb_obs: 500, nb_esp: 200 }],
}
const chargerZones = vi.fn(async (type: string) => ZONES[type] ?? [])
vi.mock('@/utils/csvLoader', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/csvLoader')>()
  return { ...actual, loadTerritoireStats: (type: string) => chargerZones(type) }
})

import FiltresPanel from '../FiltresPanel'

const TOUT: ArbreFilterKey[] = ['annees', 'mois', 'lieu']
const TYPES = ['com', 'epci'] as const

const obs = () => useAppStore.getState().filters.selectedObservationEspeces
const poser = (o: ReturnType<typeof obs>) => act(() => useAppStore.getState().setFilter('selectedObservationEspeces', o))

beforeEach(() => {
  etat.catalogue = FIXTURE
  _viderCachesDerivation()
  __viderZonesLieu()
  __viderSurcouche()
  chargerZones.mockClear()
  // La surcouche (story 7) part en réseau sous un filtre d'observation : jamais résolue ici.
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
  act(() => useAppStore.getState().clearFilters())
})

describe('entrées éteintes', () => {
  it('rien sans entrée années, mois ou lieu activée (défaut éteint)', () => {
    render(<FiltresPanel arbreFilterKeys={['classe']} typesLieu={[...TYPES]} />)
    expect(screen.queryByText('Années d’observation')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Mois d’observation' })).toBeNull()
    expect(screen.queryByText('Lieu d’observation')).toBeNull()
  })

  it('lieu activé mais aucun type proposé : pas de contrôle de lieu', () => {
    render(<FiltresPanel arbreFilterKeys={TOUT} typesLieu={[]} />)
    expect(screen.queryByText('Lieu d’observation')).toBeNull()
  })
})

describe('AC1, années', () => {
  it('deux bornes, bornées par la première et la dernière année du catalogue', () => {
    render(<FiltresPanel arbreFilterKeys={['annees']} />)
    const depuis = screen.getByRole('spinbutton', { name: "Depuis l'année" })
    const jusque = screen.getByRole('spinbutton', { name: "Jusque l'année" })
    expect(depuis).toHaveAttribute('min', '1975')
    expect(depuis).toHaveAttribute('max', '2024')
    expect(depuis).toHaveAttribute('placeholder', 'Depuis 1975')
    expect(jusque).toHaveAttribute('placeholder', 'Jusqu’à 2024')
  })

  it('une seule borne est valide, posée au blur ; sa pilule la retire', () => {
    render(<FiltresPanel arbreFilterKeys={['annees']} />)
    const depuis = screen.getByRole('spinbutton', { name: "Depuis l'année" })
    fireEvent.change(depuis, { target: { value: '2015' } })
    expect(obs()).toBeNull()
    fireEvent.blur(depuis)
    expect(obs()).toEqual({ anneeMin: 2015, anneeMax: null, mois: [], lieu: null })
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le filtre à partir de 2015' }))
    expect(obs()).toBeNull()
  })

  it('une saisie hors période est ramenée aux bornes du catalogue', () => {
    render(<FiltresPanel arbreFilterKeys={['annees']} />)
    const jusque = screen.getByRole('spinbutton', { name: "Jusque l'année" })
    fireEvent.change(jusque, { target: { value: '2100' } })
    fireEvent.blur(jusque)
    expect(obs()?.anneeMax).toBe(2024)
  })
})

describe('AC2, mois', () => {
  it('12 pastilles multi-sélection, libellés français', () => {
    render(<FiltresPanel arbreFilterKeys={['mois']} />)
    const groupe = screen.getByRole('group', { name: 'Mois d’observation' })
    const boutons = within(groupe).getAllByRole('button')
    expect(boutons).toHaveLength(12)
    expect(boutons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
    ])
    fireEvent.click(within(groupe).getByRole('button', { name: 'Mai' }))
    fireEvent.click(within(groupe).getByRole('button', { name: 'Avril' }))
    expect(obs()?.mois).toEqual([4, 5])
    expect(within(groupe).getByRole('button', { name: 'Mai' })).toHaveAttribute('aria-pressed', 'true')
    // AC4 : une pilule par mois, retirable seule.
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le filtre mois mai' }))
    expect(obs()?.mois).toEqual([4])
    expect(within(groupe).getByRole('button', { name: 'Mai' })).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('AC3, lieux', () => {
  it('le sélecteur ne propose que les types activés pour l’instance', () => {
    render(<FiltresPanel arbreFilterKeys={['lieu']} typesLieu={[...TYPES]} />)
    const select = screen.getByRole('combobox', { name: 'Type de lieu' })
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Communes', 'Intercommunalités'])
    expect(within(select).queryByRole('option', { name: 'ZNIEFF Type I' })).toBeNull()
  })

  it('un seul type proposé : pas de sélecteur, le type est dit', async () => {
    render(<FiltresPanel arbreFilterKeys={['lieu']} typesLieu={['epci']} />)
    expect(screen.queryByRole('combobox', { name: 'Type de lieu' })).toBeNull()
    expect(screen.getByText('Intercommunalités')).toBeInTheDocument()
    await screen.findByRole('combobox', { name: 'Rechercher une intercommunalité' })
  })

  it('plusieurs lieux d’un même type, recherche sans accents', async () => {
    render(<FiltresPanel arbreFilterKeys={['lieu']} typesLieu={[...TYPES]} />)
    const champ = await screen.findByRole('combobox', { name: 'Rechercher une commune' })
    fireEvent.focus(champ)
    fireEvent.change(champ, { target: { value: 'equen' } })
    fireEvent.click(screen.getByRole('option', { name: /Équennes-Éramecourt/ }))
    fireEvent.change(champ, { target: { value: 'amie' } })
    fireEvent.click(screen.getByRole('option', { name: /Amiens/ }))
    expect(obs()?.lieu).toEqual({ type: 'com', codes: ['80283', '80021'] })
    expect(chargerZones).toHaveBeenCalledWith('com')
  })

  it('les zones s’affichent sans compte : un total toutes périodes contredirait la liste filtrée', async () => {
    render(<FiltresPanel arbreFilterKeys={['lieu']} typesLieu={[...TYPES]} />)
    const champ = await screen.findByRole('combobox', { name: 'Rechercher une commune' })
    fireEvent.focus(champ)
    fireEvent.change(champ, { target: { value: 'amiens' } })
    const liste = screen.getByRole('listbox', { name: 'Rechercher une commune' })
    expect(within(liste).getByRole('option')).toHaveTextContent(/^Amiens$/)
  })

  it('changer de type vide la sélection après confirmation', async () => {
    poser({ anneeMin: null, anneeMax: null, mois: [5], lieu: { type: 'com', codes: ['80001', '80021'] } })
    render(<FiltresPanel arbreFilterKeys={TOUT} typesLieu={[...TYPES]} />)
    const select = screen.getByRole('combobox', { name: 'Type de lieu' })
    fireEvent.change(select, { target: { value: 'epci' } })
    const alerte = screen.getByRole('group', { name: 'Changer de type de lieu' })
    expect(alerte).toHaveTextContent('Passer à « Intercommunalités » retire les 2 lieux choisis.')
    // Annuler : rien ne bouge.
    fireEvent.click(within(alerte).getByRole('button', { name: 'Annuler' }))
    expect(obs()?.lieu?.codes).toEqual(['80001', '80021'])
    expect(select).toHaveValue('com')
    // Confirmer : les lieux partent, les autres axes restent, le nouveau type est choisi.
    fireEvent.change(select, { target: { value: 'epci' } })
    fireEvent.click(screen.getByRole('button', { name: 'Changer de type' }))
    expect(obs()).toEqual({ anneeMin: null, anneeMax: null, mois: [5], lieu: null })
    expect(select).toHaveValue('epci')
    await screen.findByRole('combobox', { name: 'Rechercher une intercommunalité' })
  })

  it('sans lieu posé, changer de type ne demande rien', () => {
    render(<FiltresPanel arbreFilterKeys={['lieu']} typesLieu={[...TYPES]} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Type de lieu' }), { target: { value: 'epci' } })
    expect(screen.queryByRole('group', { name: 'Changer de type de lieu' })).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Type de lieu' })).toHaveValue('epci')
  })
})

describe('AC4, pilules des lieux', () => {
  it('au plus trois lieux : une pilule nommée par lieu', async () => {
    poser({ anneeMin: null, anneeMax: null, mois: [], lieu: { type: 'com', codes: ['80001', '80021'] } })
    render(<FiltresPanel arbreFilterKeys={['lieu']} typesLieu={[...TYPES]} />)
    await screen.findByRole('button', { name: 'Retirer le lieu Abbeville' })
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le lieu Abbeville' }))
    expect(obs()?.lieu?.codes).toEqual(['80021'])
  })

  it('au-delà de trois : « Abbeville + 3 lieux », dépliable, chaque lieu retirable', async () => {
    poser({ anneeMin: null, anneeMax: null, mois: [], lieu: { type: 'com', codes: ['80001', '80021', '80016', '80050'] } })
    render(<FiltresPanel arbreFilterKeys={['lieu']} typesLieu={[...TYPES]} />)
    await waitFor(() => expect(screen.getByTitle('Abbeville + 3 lieux')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Retirer le lieu Amiens' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Afficher les 4 lieux' }))
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le lieu Amiens' }))
    expect(obs()?.lieu?.codes).toEqual(['80001', '80016', '80050'])
    // Revenu à trois : plus de condensation.
    expect(screen.queryByRole('button', { name: /Replier/ })).toBeNull()
  })

  it('la pilule condensée retire tous les lieux', async () => {
    poser({ anneeMin: 2010, anneeMax: null, mois: [], lieu: { type: 'com', codes: ['80001', '80021', '80016', '80050'] } })
    render(<FiltresPanel arbreFilterKeys={TOUT} typesLieu={[...TYPES]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Retirer les 4 lieux' }))
    expect(obs()).toEqual({ anneeMin: 2010, anneeMax: null, mois: [], lieu: null })
  })

  it('« Tout effacer » apparaît sous un seul filtre d’observation et le retire', () => {
    poser({ anneeMin: null, anneeMax: null, mois: [6], lieu: null })
    render(<FiltresPanel arbreFilterKeys={TOUT} typesLieu={[...TYPES]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tout effacer' }))
    expect(obs()).toBeNull()
  })
})

describe('AC5, plafond', () => {
  it('au plafond, un message le dit et l’ajout est refusé', async () => {
    const codes = Array.from({ length: MAX_CODES_LIEU }, (_, i) => `X${i}`)
    poser({ anneeMin: null, anneeMax: null, mois: [], lieu: { type: 'com', codes } })
    render(<FiltresPanel arbreFilterKeys={['lieu']} typesLieu={[...TYPES]} />)
    expect(screen.getByText(`${MAX_CODES_LIEU} lieux au plus : retirez-en un pour en ajouter un autre.`)).toBeInTheDocument()
    const champ = await screen.findByRole('combobox', { name: 'Rechercher une commune' })
    fireEvent.focus(champ)
    fireEvent.change(champ, { target: { value: 'amiens' } })
    fireEvent.click(screen.getByRole('option', { name: /Amiens/ }))
    expect(obs()?.lieu?.codes).toEqual(codes)
  })
})
