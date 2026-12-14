// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-5` : filtres Liste rouge (F4) et statut réglementaire (F7) du
 * panneau Filtres de l'accueil Espèce. Store RÉEL, dérivation RÉELLE ; seul le chargement du
 * catalogue est stubé (même patron que `FiltresPanel.suggestions.test.tsx`).
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import type { EspeceCatalogue, LibellesPorteesLr, LrParPortee, StatutReglementaireCatalogue } from '@/types/espece-catalogue'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { useAppStore } from '@/store/useAppStore'
import { _viderCachesDerivation } from '@/lib/especes/catalogueDerivation'

const lr = (p: Partial<LrParPortee>): LrParPortee => ({ nationale: null, europeenne: null, mondiale: null, regionale: [], ...p })
const statut = (label: string): StatutReglementaireCatalogue => ({ cd_type_statut: label.slice(0, 3).toUpperCase(), label })

const ligne = (p: Partial<EspeceCatalogue>): EspeceCatalogue =>
  ({
    cd_ref: 1, cd_ref_sp: 1, nom_valide: 'x', nom_vern: null, group1_inpn: null, nb_obs: 10, nb_communes: 1,
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Paridae', group2_inpn: 'Oiseaux',
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
    lr_portees: null, statuts_regl: [],
    ...p,
  }) as EspeceCatalogue

const UNE_REGION = 'INSEER32'
const FIXTURE: EspeceCatalogue[] = [
  ligne({ cd_ref: 1, cd_ref_sp: 1, lr_portees: lr({ nationale: 'VU', europeenne: 'EN', regionale: [{ cd_sig: UNE_REGION, code: 'EN' }] }), statuts_regl: [statut('Protection nationale')] }),
  ligne({ cd_ref: 2, cd_ref_sp: 2, lr_portees: lr({ nationale: 'EN', europeenne: 'LC' }), statuts_regl: [statut('Directive Habitats')] }),
  ligne({ cd_ref: 3, cd_ref_sp: 3, lr_portees: lr({ nationale: 'LC' }), statuts_regl: [] }),
  ligne({ cd_ref: 4, cd_ref_sp: 4, classe: 'Insecta', ordre: 'Odonata', famille: 'Libellulidae', group2_inpn: 'Insectes', lr_portees: lr({ nationale: 'VU' }), statuts_regl: [] }),
]

const etat = { catalogue: FIXTURE as EspeceCatalogue[], loading: false, libellesLr: null as LibellesPorteesLr | null }
vi.mock('@/hooks/useCatalogueEspeces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCatalogueEspeces')>()
  return {
    ...actual,
    useCatalogueEspeces: () => ({ catalogue: etat.catalogue, loading: etat.loading, error: null, libellesLr: etat.libellesLr }),
  }
})

import FiltresPanel from '../FiltresPanel'

const TOUT: ArbreFilterKey[] = ['classe', 'lr_nationale', 'lr_europeenne', 'lr_regionale', 'statuts_regl']

beforeEach(() => {
  etat.catalogue = FIXTURE
  etat.loading = false
  etat.libellesLr = null
  _viderCachesDerivation()
  act(() => useAppStore.getState().clearFilters())
})

const pastilles = () => within(screen.getByRole('group', { name: /^Catégories de la Liste rouge/ })).getAllByRole('button')
const nomsPastilles = () => pastilles().map((b) => b.getAttribute('aria-label'))
const pastille = (re: RegExp) => within(screen.getByRole('group', { name: /^Catégories de la Liste rouge/ })).getByRole('button', { name: re })

describe('Liste rouge (F4)', () => {
  it('rien sans entrée Liste rouge activée par l’admin (défaut éteint)', () => {
    render(<FiltresPanel />)
    expect(screen.queryByRole('group', { name: /^Catégories de la Liste rouge/ })).toBeNull()
    expect(screen.queryByText('Statut réglementaire')).toBeNull()
  })

  it('AC1 : sélecteur des portées activées ET présentes, dans l’ordre du réglage', () => {
    render(<FiltresPanel arbreFilterKeys={[...TOUT, 'lr_mondiale']} />)
    const portees = within(screen.getByRole('radiogroup', { name: 'Portée de la Liste rouge' })).getAllByRole('radio')
    // Mondiale activée mais aucune espèce évaluée : pas proposée.
    expect(portees.map((r) => r.closest('label')?.textContent)).toEqual(['Nationale', 'Européenne', 'Régionale'])
    expect(portees[0]).toBeChecked()
  })

  it('AC1 : le sélecteur disparaît s’il ne reste qu’une portée, la portée reste dite', () => {
    render(<FiltresPanel arbreFilterKeys={['lr_nationale', 'lr_mondiale']} />)
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.getByText('Liste rouge nationale')).toBeInTheDocument()
  })

  it('AC2 : pastilles par gravité, multi-sélection, avec le nombre d’espèces', () => {
    render(<FiltresPanel arbreFilterKeys={TOUT} />)
    expect(nomsPastilles()).toEqual(['En danger (EN), 1 espèce', 'Vulnérable (VU), 2 espèces', 'Préoccupation mineure (LC), 1 espèce'])
    fireEvent.click(pastille(/Vulnérable/))
    fireEvent.click(pastille(/En danger/))
    const f = useAppStore.getState().filters
    expect(f.selectedLrPortee).toBe('nationale')
    expect(f.selectedRedListCategory).toEqual(['VU', 'EN'])
    expect(pastille(/Vulnérable/)).toHaveAttribute('aria-pressed', 'true')
  })

  it('AC2 : une pastille se compte sous les AUTRES filtres', () => {
    render(<FiltresPanel arbreFilterKeys={TOUT} />)
    act(() => useAppStore.getState().applyFilterEvent({ filterKey: 'selectedClasse', value: 'Insecta' }))
    expect(nomsPastilles()).toEqual(['En danger (EN), 0 espèce', 'Vulnérable (VU), 1 espèce', 'Préoccupation mineure (LC), 0 espèce'])
    // Une pastille à zéro ne se coche pas (elle viderait la liste).
    expect(pastille(/En danger/)).toBeDisabled()
  })

  it('AC3 : changer de portée garde les catégories qui existent dans la nouvelle', () => {
    render(<FiltresPanel arbreFilterKeys={TOUT} />)
    fireEvent.click(pastille(/Vulnérable/))
    fireEvent.click(pastille(/En danger/))
    fireEvent.click(screen.getByRole('radio', { name: 'Européenne' }))
    const f = useAppStore.getState().filters
    expect(f.selectedLrPortee).toBe('europeenne')
    expect(f.selectedRedListCategory).toBe('EN')
  })

  it('AC4 : régionale sur la région courante ; aucun sous-sélecteur avec une seule région', () => {
    render(<FiltresPanel arbreFilterKeys={TOUT} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Régionale' }))
    expect(screen.queryByRole('combobox', { name: 'Région' })).toBeNull()
    expect(nomsPastilles()).toEqual(['En danger (EN), 1 espèce'])
    expect(useAppStore.getState().filters.selectedLrRegion).toBeNull()
  })

  it('AC4 : un sous-sélecteur de région apparaît quand le tenant en porte plusieurs', () => {
    etat.catalogue = [
      ...FIXTURE,
      ligne({ cd_ref: 9, cd_ref_sp: 9, lr_portees: lr({ regionale: [{ cd_sig: 'BE-WAL', code: 'VU' }] }) }),
    ]
    render(<FiltresPanel arbreFilterKeys={TOUT} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Régionale' }))
    const select = screen.getByRole('combobox', { name: 'Région' })
    // Story `backlog-lr-regionale-noms-de-lieux` (AC3) : sans nom servi, « Région 32 », jamais le code.
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Région BE-WAL', 'Région 32'])
    expect(nomsPastilles()).toEqual(['Vulnérable (VU), 1 espèce'])
    fireEvent.change(select, { target: { value: UNE_REGION } })
    expect(useAppStore.getState().filters.selectedLrRegion).toBe(UNE_REGION)
    expect(nomsPastilles()).toEqual(['En danger (EN), 1 espèce'])
  })

  it('AC5 : pilule active lisible seule, retirable par ×', () => {
    render(<FiltresPanel arbreFilterKeys={TOUT} />)
    fireEvent.click(pastille(/Vulnérable/))
    fireEvent.click(pastille(/En danger/))
    const retirer = screen.getByRole('button', { name: 'Retirer le filtre LR nationale : EN, VU' })
    fireEvent.click(retirer)
    expect(useAppStore.getState().filters.selectedRedListCategory).toBeNull()
    expect(screen.queryByRole('button', { name: /^Retirer le filtre LR/ })).toBeNull()
  })
})

describe('Statut réglementaire (F7)', () => {
  it('AC6, AC7 : valeurs du tenant plus « Non réglementé », OU écrit dans le contrôle', () => {
    render(<FiltresPanel arbreFilterKeys={TOUT} />)
    expect(screen.getByText('Au moins un des statuts cochés.')).toBeInTheDocument()
    const groupe = screen.getByRole('group', { name: 'Statuts réglementaires' })
    expect(within(groupe).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Directive Habitats, 1 espèce',
      'Protection nationale, 1 espèce',
      'Non réglementé, 2 espèces',
    ])
    fireEvent.click(within(groupe).getByRole('button', { name: /^Protection nationale/ }))
    fireEvent.click(within(groupe).getByRole('button', { name: /^Non réglementé/ }))
    expect(useAppStore.getState().filters.selectedStatutReglementaire).toEqual(['Protection nationale', 'Non réglementé'])
    expect(screen.getByRole('button', { name: 'Retirer le filtre Réglementaire : Protection nationale ou Non réglementé' })).toBeInTheDocument()
  })

  it('AC6 : au-delà d’une douzaine de valeurs, champ à suggestions', () => {
    etat.catalogue = Array.from({ length: 14 }, (_, i) =>
      ligne({ cd_ref: 100 + i, cd_ref_sp: 100 + i, statuts_regl: [statut(`Statut ${String(i).padStart(2, '0')}`)] })
    )
    render(<FiltresPanel arbreFilterKeys={TOUT} />)
    expect(screen.queryByRole('group', { name: 'Statuts réglementaires' })).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Tous les statuts réglementaires' })).toBeInTheDocument()
  })

  it('AC9 : un réglementaire à une seule valeur n’est pas rendu', () => {
    etat.catalogue = FIXTURE.map((e) => ({ ...e, statuts_regl: [statut('Protection nationale')] }))
    render(<FiltresPanel arbreFilterKeys={TOUT} />)
    expect(screen.queryByText('Statut réglementaire')).toBeNull()
  })
})

describe('AC8 : colonnes de la story 3 absentes (VM non rafraîchie)', () => {
  it('les deux filtres sont masqués', () => {
    etat.catalogue = FIXTURE.map(({ lr_portees: _lr, statuts_regl: _regl, ...e }) => e as EspeceCatalogue)
    render(<FiltresPanel arbreFilterKeys={TOUT} />)
    expect(screen.queryByRole('group', { name: /^Catégories de la Liste rouge/ })).toBeNull()
    expect(screen.queryByText('Statut réglementaire')).toBeNull()
  })
})

describe('« Tout effacer »', () => {
  it('apparaît avec un seul filtre de statut, et l’emporte', () => {
    render(<FiltresPanel arbreFilterKeys={TOUT} />)
    expect(screen.queryByRole('button', { name: 'Tout effacer' })).toBeNull()
    fireEvent.click(pastille(/Vulnérable/))
    fireEvent.click(screen.getByRole('button', { name: 'Tout effacer' }))
    expect(useAppStore.getState().filters.selectedRedListCategory).toBeNull()
  })
})

/**
 * Story `backlog-lr-regionale-noms-de-lieux` (AC2, AC3) : des noms de lieux sur tous les boutons,
 * jamais un code.
 */
describe('Liste rouge : noms de lieux (AC2, AC3)', () => {
  const LIBELLES: LibellesPorteesLr = {
    nationale: 'France métropolitaine',
    europeenne: 'Europe',
    regions: { INSEER32: 'Hauts-de-France', INSEER22: 'Picardie' },
  }

  it('AC2 : le sélecteur lit des lieux, la portée reste dite aux lecteurs d’écran', () => {
    etat.libellesLr = LIBELLES
    render(<FiltresPanel arbreFilterKeys={['lr_regionale', 'lr_nationale', 'lr_europeenne']} />)
    const portees = within(screen.getByRole('radiogroup', { name: 'Portée de la Liste rouge' })).getAllByRole('radio')
    expect(portees.map((r) => r.closest('label')?.textContent)).toEqual(['Hauts-de-France', 'France métropolitaine', 'Europe'])
    expect(screen.getByRole('radio', { name: 'Liste rouge régionale, Hauts-de-France' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Liste rouge nationale, France métropolitaine' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Catégories de la Liste rouge Hauts-de-France' })).toBeInTheDocument()
    expect(screen.queryByText(/INSEER/)).toBeNull()
  })

  it('AC2 : la pilule du filtre actif nomme le lieu', () => {
    etat.libellesLr = LIBELLES
    render(<FiltresPanel arbreFilterKeys={['lr_regionale', 'lr_nationale']} />)
    fireEvent.click(pastille(/En danger/))
    expect(screen.getByRole('button', { name: 'Retirer le filtre Liste rouge Hauts-de-France : EN' })).toBeInTheDocument()
  })

  it('AC2 : deux régions servies, le sous-sélecteur les nomme', () => {
    etat.libellesLr = LIBELLES
    etat.catalogue = [...FIXTURE, ligne({ cd_ref: 9, cd_ref_sp: 9, lr_portees: lr({ regionale: [{ cd_sig: 'INSEER22', code: 'VU' }] }) })]
    render(<FiltresPanel arbreFilterKeys={TOUT} />)
    fireEvent.click(screen.getByRole('radio', { name: /Régionale/ }))
    expect(screen.getByRole('option', { name: 'Hauts-de-France' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Picardie' })).toBeInTheDocument()
    fireEvent.click(pastille(/Vulnérable/))
    expect(screen.getByRole('button', { name: 'Retirer le filtre Liste rouge Picardie : VU' })).toBeInTheDocument()
    expect(screen.queryByText(/INSEER/)).toBeNull()
  })

  it('AC3 : ancien payload (aucun nom), libellés génériques et aucun code à l’écran', () => {
    etat.catalogue = [...FIXTURE, ligne({ cd_ref: 9, cd_ref_sp: 9, lr_portees: lr({ regionale: [{ cd_sig: 'INSEER22', code: 'VU' }] }) })]
    render(<FiltresPanel arbreFilterKeys={TOUT} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Régionale' }))
    expect(within(screen.getByRole('combobox', { name: 'Région' })).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Région 22',
      'Région 32',
    ])
    fireEvent.click(pastille(/Vulnérable/))
    expect(screen.getByRole('button', { name: 'Retirer le filtre LR régionale (Région 22) : VU' })).toBeInTheDocument()
    expect(screen.queryByText(/INSEER/)).toBeNull()
  })
})
