// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-4 : dans une feuille plein écran, les filtres du menu Espèce sont des
 * LIGNES qui ouvrent un écran de choix (AC2, AC5, AC6, AC9 ; D3, D4). Store RÉEL, dérivation
 * RÉELLE ; seuls le catalogue, l'annuaire des zones et le réseau de la surcouche sont stubés
 * (patrons de `FiltresStatutsEspeces.test.tsx` et `FiltresPanel.observation.test.tsx`).
 *
 * Sans feuille, rien ne change : ce sont les tests voisins, restés tels quels, qui le prouvent.
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react'
import type { EspeceCatalogue, LrParPortee, StatutReglementaireCatalogue } from '@/types/espece-catalogue'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { useAppStore } from '@/store/useAppStore'
import { _viderCachesDerivation } from '@/lib/especes/catalogueDerivation'
import { __viderZonesLieu } from '@/hooks/useZonesLieu'
import { __viderSurcouche } from '@/hooks/useSurcoucheObservations'
import { FeuilleEcranSuivant } from '@/components/filters/FeuilleEcranSuivant'
import { libelleValeurFiltre } from '@/lib/filterConfig'
import { auditA11y } from '@/test/axe'

const lr = (p: Partial<LrParPortee>): LrParPortee => ({ nationale: null, europeenne: null, mondiale: null, regionale: [], ...p })
const statut = (label: string): StatutReglementaireCatalogue => ({ cd_type_statut: label.slice(0, 3).toUpperCase(), label })

const ligne = (p: Partial<EspeceCatalogue>): EspeceCatalogue =>
  ({
    cd_ref: 1, cd_ref_sp: 1, nom_valide: 'x', nom_vern: null, group1_inpn: null, nb_obs: 10, nb_communes: 1,
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Paridae', group2_inpn: 'Oiseaux',
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
    lr_portees: null, statuts_regl: [], premiere_annee: 1990, derniere_annee: 2020,
    ...p,
  }) as EspeceCatalogue

const FIXTURE: EspeceCatalogue[] = [
  ligne({ cd_ref: 1, cd_ref_sp: 1, lr_portees: lr({ nationale: 'VU', europeenne: 'EN' }), statuts_regl: [statut('Protection nationale')] }),
  ligne({ cd_ref: 2, cd_ref_sp: 2, lr_portees: lr({ nationale: 'EN', europeenne: 'LC' }), statuts_regl: [statut('Directive Habitats')] }),
  ligne({ cd_ref: 3, cd_ref_sp: 3, lr_portees: lr({ nationale: 'LC' }) }),
  ligne({ cd_ref: 4, cd_ref_sp: 4, classe: 'Insecta', ordre: 'Odonata', famille: 'Libellulidae', group2_inpn: 'Insectes', lr_portees: lr({ nationale: 'VU' }) }),
]

const etat = { catalogue: FIXTURE }
vi.mock('@/hooks/useCatalogueEspeces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCatalogueEspeces')>()
  return { ...actual, useCatalogueEspeces: () => ({ catalogue: etat.catalogue, loading: false, error: null }) }
})

const ZONES: Record<string, { code: string; nom: string; nb_obs: number; nb_esp: number }[]> = {
  com: [
    { code: '80001', nom: 'Abbeville', nb_obs: 100, nb_esp: 40 },
    { code: '80021', nom: 'Amiens', nb_obs: 900, nb_esp: 300 },
  ],
  epci: [{ code: '200071', nom: 'CC du Vimeu', nb_obs: 500, nb_esp: 200 }],
}
vi.mock('@/utils/csvLoader', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/csvLoader')>()
  return { ...actual, loadTerritoireStats: async (type: string) => ZONES[type] ?? [] }
})

import FiltresPanel from '../FiltresPanel'

const TOUT: ArbreFilterKey[] = ['classe', 'ordre', 'famille', 'lr_nationale', 'lr_europeenne', 'statuts_regl', 'annees', 'mois', 'lieu']

function EnFeuille({ compteEspeces = '4 espèces' }: { compteEspeces?: string | null }) {
  return (
    <div className="fixed inset-0 flex flex-col" data-testid="feuille">
      <FeuilleEcranSuivant>
        <FiltresPanel arbreFilterKeys={TOUT} typesLieu={['com', 'epci']} compteEspeces={compteEspeces} />
      </FeuilleEcranSuivant>
    </div>
  )
}

const menu = () => screen.getByTestId('feuille-premier-niveau')
const ligneDe = (re: RegExp) => within(menu()).getByRole('button', { name: re })
const ecran = () => screen.getByTestId('ecran-de-choix')
const ouvrir = (re: RegExp) => act(() => fireEvent.click(ligneDe(re)))
const retour = () => act(() => fireEvent.click(within(ecran()).getAllByRole('button', { name: /^Retour/ })[0]))
const filtres = () => useAppStore.getState().filters

beforeEach(() => {
  etat.catalogue = FIXTURE
  _viderCachesDerivation()
  __viderZonesLieu()
  __viderSurcouche()
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
  act(() => useAppStore.getState().clearFilters())
})

describe('AC2 · dans la feuille, une ligne par filtre activé', () => {
  it('lignes nommées par leur texte visible, 44 px, chevron décoratif ; plus de combobox ni de pastille', async () => {
    render(<EnFeuille />)
    await waitFor(() => expect(ligneDe(/^Lieux :/)).toBeTruthy())
    const noms = within(menu())
      .getAllByRole('button')
      .filter((b) => b.querySelector('svg.lucide-chevron-right'))
      .map((b) => b.textContent)
    expect(noms).toEqual([
      'Classe : Toutes',
      'Ordre : Tous',
      'Famille : Toutes',
      'Portée : Nationale',
      'Catégories : Toutes',
      'Statut réglementaire : Tous',
      'Mois d’observation : Tous',
      'Type de lieu : Communes',
      'Lieux : Tous',
    ])
    for (const nom of noms) {
      const b = ligneDe(new RegExp(`^${nom!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))
      expect(b.className).toMatch(/\bmin-h-11\b/)
      expect(b.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
    }
    expect(within(menu()).queryAllByRole('combobox')).toHaveLength(0)
    expect(within(menu()).queryAllByRole('radiogroup')).toHaveLength(0)
    expect(menu().querySelectorAll('[aria-pressed]')).toHaveLength(0)
    expect(menu().querySelectorAll('select')).toHaveLength(0)
    // Les années restent deux champs (« Écarté » de la story).
    expect(within(menu()).getByRole('spinbutton', { name: "Depuis l'année" })).toBeTruthy()
  })

  it('sans feuille, le DOM d’aujourd’hui : champs, pastilles, select', async () => {
    render(<FiltresPanel arbreFilterKeys={TOUT} typesLieu={['com', 'epci']} />)
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Rechercher une commune' })).toBeTruthy())
    expect(screen.getByRole('combobox', { name: 'Toutes les familles' })).toBeTruthy()
    expect(screen.getByRole('radiogroup', { name: 'Portée de la Liste rouge' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Mars', pressed: false })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Famille :/ })).toBeNull()
  })
})

describe('AC6 · multiple reste : les rangs', () => {
  it('Famille : chercher, cocher par `applyFilterEvent` dans la clé du rang, rester ; retour ⇒ ligne à jour', () => {
    const applyFilterEvent = vi.spyOn(useAppStore.getState(), 'applyFilterEvent')
    render(<EnFeuille />)
    ouvrir(/^Famille :/)
    const champ = within(ecran()).getByRole('combobox', { name: 'Toutes les familles' })
    expect(document.activeElement).toBe(champ)
    fireEvent.change(champ, { target: { value: 'libell' } })
    const libelle = libelleValeurFiltre('selectedFamille', 'Libellulidae')
    const option = within(ecran()).getByRole('option', { name: new RegExp(libelle) })
    act(() => fireEvent.click(option))
    expect(applyFilterEvent).toHaveBeenCalledWith({ filterKey: 'selectedFamille', value: 'Libellulidae', source: 'CatalogueFiltres' })
    expect(filtres().selectedFamille).toBe('Libellulidae')
    expect(within(ecran()).getByRole('option', { name: new RegExp(libelle) }).getAttribute('aria-selected')).toBe('true')
    expect(within(ecran()).getByRole('button', { name: 'Retour · 4 espèces' })).toBeTruthy()
    retour()
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
    expect(document.activeElement).toBe(ligneDe(/^Famille :/))
    expect(ligneDe(/^Famille :/).textContent).toBe(`Famille : ${libelle}`)
  })

  it('pied sans chiffre quand la page n’en a pas (D7)', () => {
    render(<EnFeuille compteEspeces={null} />)
    ouvrir(/^Famille :/)
    expect(within(ecran()).getAllByRole('button', { name: /^Retour/ }).map((b) => b.textContent)).toEqual(['Retour', 'Retour'])
  })
})

describe('AC6 · simple revient : la portée de la Liste rouge', () => {
  it('choisir « Européenne » écrit la portée, revient au menu, focus sur la ligne mise à jour', () => {
    render(<EnFeuille />)
    ouvrir(/^Portée :/)
    expect(within(ecran()).getByRole('heading', { level: 2, name: 'Portée de la Liste rouge' })).toBeTruthy()
    expect(within(ecran()).queryByRole('combobox')).toBeNull()
    expect(within(ecran()).getByRole('listbox').hasAttribute('aria-multiselectable')).toBe(false)
    act(() => fireEvent.click(within(ecran()).getByRole('option', { name: /Européenne/ })))
    expect(filtres().selectedLrPortee).toBe('europeenne')
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
    expect(document.activeElement).toBe(ligneDe(/^Portée :/))
    expect(ligneDe(/^Portée :/).textContent).toBe('Portée : Européenne')
  })
})

describe('AC5 · coches sans recherche : catégories, statuts, mois', () => {
  it('catégories : coches à pastille UICN, comptes, `applyFilterEvent` ; l’écran reste', () => {
    render(<EnFeuille />)
    ouvrir(/^Catégories :/)
    expect(within(ecran()).getByRole('heading', { level: 2, name: 'Catégories de la Liste rouge nationale' })).toBeTruthy()
    expect(within(ecran()).queryByRole('combobox')).toBeNull()
    const vu = within(ecran()).getByRole('option', { name: /Vulnérable \(VU\)/ })
    expect(vu.querySelector('span[style]')).not.toBeNull()
    act(() => fireEvent.click(vu))
    expect(filtres().selectedRedListCategory).toBe('VU')
    expect(filtres().selectedLrPortee).toBe('nationale')
    expect(within(ecran()).getByRole('option', { name: /Vulnérable/ }).getAttribute('aria-selected')).toBe('true')
    retour()
    expect(ligneDe(/^Catégories :/).textContent).toBe('Catégories : VU')
  })

  it('statut réglementaire (2 valeurs, sous le seuil) : coches, la sémantique dite dans l’écran', () => {
    render(<EnFeuille />)
    ouvrir(/^Statut réglementaire :/)
    expect(within(ecran()).getByText('Au moins un des statuts cochés.')).toBeTruthy()
    expect(within(ecran()).queryByRole('combobox')).toBeNull()
    act(() => fireEvent.click(within(ecran()).getByRole('option', { name: /Directive Habitats/ })))
    expect(filtres().selectedStatutReglementaire).toBe('Directive Habitats')
  })

  it('mois : douze coches, l’écriture du noyau pur ; la ligne dit le mois', () => {
    render(<EnFeuille />)
    ouvrir(/^Mois d’observation :/)
    expect(within(ecran()).getAllByRole('option')).toHaveLength(12)
    act(() => fireEvent.click(within(ecran()).getByRole('option', { name: /Mars/ })))
    expect(filtres().selectedObservationEspeces?.mois).toEqual([3])
    retour()
    expect(ligneDe(/^Mois d’observation :/).textContent).toBe('Mois d’observation : Mars')
  })
})

describe('D4 · le réglementaire passe en recherche au-delà de 12 valeurs', () => {
  it('13 statuts : l’écran porte un champ de recherche focalisé, et cherche', () => {
    etat.catalogue = Array.from({ length: 13 }, (_, i) =>
      ligne({ cd_ref: 100 + i, cd_ref_sp: 100 + i, statuts_regl: [statut(`Statut ${String.fromCharCode(65 + i)}`)] }),
    )
    render(<EnFeuille />)
    ouvrir(/^Statut réglementaire :/)
    const champ = within(ecran()).getByRole('combobox', { name: 'Tous les statuts réglementaires' })
    expect(document.activeElement).toBe(champ)
    expect(within(ecran()).getByText('Au moins un des statuts cochés.')).toBeTruthy()
    fireEvent.change(champ, { target: { value: 'statut m' } })
    act(() => fireEvent.click(within(ecran()).getByRole('option', { name: /Statut M/ })))
    expect(filtres().selectedStatutReglementaire).toBe('Statut M')
  })
})

describe('AC6 · lieux : type simple avec confirmation dans l’écran, lieux avec recherche', () => {
  it('cocher un lieu, puis changer de type : l’écran attend « Changer de type » et revient', async () => {
    render(<EnFeuille />)
    await waitFor(() => expect(ligneDe(/^Lieux :/)).toBeTruthy())
    ouvrir(/^Lieux :/)
    const champ = within(ecran()).getByRole('combobox', { name: 'Rechercher une commune' })
    await waitFor(() => expect(within(ecran()).getAllByRole('option').length).toBe(2))
    fireEvent.change(champ, { target: { value: 'ami' } })
    act(() => fireEvent.click(within(ecran()).getByRole('option', { name: /Amiens/ })))
    expect(filtres().selectedObservationEspeces?.lieu).toEqual({ type: 'com', codes: ['80021'] })
    retour()
    expect(ligneDe(/^Lieux :/).textContent).toBe('Lieux : Amiens')

    ouvrir(/^Type de lieu :/)
    act(() => fireEvent.click(within(ecran()).getByRole('option', { name: /Intercommunalités/ })))
    // Des lieux posés : l'écran attend la confirmation, rien n'est encore retiré.
    expect(within(ecran()).getByRole('group', { name: 'Changer de type de lieu' })).toBeTruthy()
    expect(filtres().selectedObservationEspeces?.lieu?.codes).toEqual(['80021'])
    act(() => fireEvent.click(within(ecran()).getByRole('button', { name: 'Changer de type' })))
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
    expect(filtres().selectedObservationEspeces?.lieu ?? null).toBeNull()
    expect(ligneDe(/^Type de lieu :/).textContent).toBe('Type de lieu : Intercommunalités')
  })
})

describe('AC9 · axe-core', () => {
  it('0 violation : le menu en lignes, un écran à recherche, un écran à coches, un écran simple', async () => {
    render(<EnFeuille />)
    await waitFor(() => expect(ligneDe(/^Lieux :/)).toBeTruthy())
    expect(await auditA11y(menu())).toEqual([])
    ouvrir(/^Famille :/)
    expect(await auditA11y(ecran())).toEqual([])
    retour()
    ouvrir(/^Catégories :/)
    expect(await auditA11y(ecran())).toEqual([])
    retour()
    ouvrir(/^Portée :/)
    expect(await auditA11y(ecran())).toEqual([])
  })
})
