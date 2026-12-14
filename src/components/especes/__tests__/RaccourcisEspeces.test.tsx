// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-12-raccourcis-admin` : la rangée de raccourcis (AC1, AC2, AC4) et
 * leurs pilules dans le panneau Filtres. Store RÉEL ; horloge fixée au 15 octobre 2026.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { useAppStore } from '@/store/useAppStore'
import { DEFINITION_PATRIMONIALE_DEFAUT } from '@/lib/patrimoniale'
import { _viderCachesDerivation } from '@/lib/especes/catalogueDerivation'
import { __viderSurcouche } from '@/hooks/useSurcoucheObservations'

const ligne = (p: Partial<EspeceCatalogue>): EspeceCatalogue =>
  ({
    cd_ref: 1, cd_ref_sp: 1, nom_valide: 'x', nom_vern: null, group1_inpn: null, nb_obs: 10, nb_communes: 1,
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Paridae', group2_inpn: 'Oiseaux',
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
    lr_categorie: null, lr_portees: null, statuts_regl: [], premiere_annee: 1990, derniere_annee: 2020,
    ...p,
  }) as EspeceCatalogue

// Une patrimoniale, une espèce non revue depuis 2010 ; aucune exotique envahissante, aucune nouvelle.
const CATALOGUE = [
  ligne({ cd_ref: 1, cd_ref_sp: 1, lr_categorie: 'VU' }),
  ligne({ cd_ref: 2, cd_ref_sp: 2, derniere_annee: 2010 }),
]
const TOUS: ArbreFilterKey[] = [
  'raccourci_patrimoniales', 'raccourci_eee', 'raccourci_non_revues', 'raccourci_nouvelles', 'raccourci_en_ce_moment',
]

vi.mock('@/hooks/useCatalogueEspeces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCatalogueEspeces')>()
  return { ...actual, useCatalogueEspeces: () => ({ catalogue: CATALOGUE, loading: false, error: null }) }
})

import RaccourcisEspeces from '../RaccourcisEspeces'
import FiltresPanel from '../FiltresPanel'

const filtres = () => useAppStore.getState().filters

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 9, 15))
  _viderCachesDerivation()
  __viderSurcouche()
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
  act(() => useAppStore.getState().clearFilters())
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('rangée (AC1, AC4)', () => {
  it('aucun raccourci activé : la rangée n’existe pas', () => {
    render(<RaccourcisEspeces catalogue={CATALOGUE} arbreFilterKeys={['classe']} />)
    expect(screen.queryByRole('group', { name: 'Raccourcis' })).toBeNull()
  })

  it('une pastille par raccourci activé ET pourvu de données, dans l’ordre de l’admin', () => {
    render(<RaccourcisEspeces catalogue={CATALOGUE} arbreFilterKeys={TOUS} />)
    const pastilles = screen.getAllByRole('button').map((b) => b.textContent)
    // Raccourci sans donnée (aucune EEE, aucune nouvelle) : non rendu.
    expect(pastilles).toEqual(['Patrimoniales', 'Non revues', 'En ce moment'])
  })

  it('le N de l’admin déplace le seuil : avec N = 20, plus aucune « non revue » (2010 ≥ 2006)', () => {
    render(<RaccourcisEspeces catalogue={CATALOGUE} arbreFilterKeys={TOUS} parametres={{ nNonRevues: 20, nNouvelles: 2, patrimoniale: DEFINITION_PATRIMONIALE_DEFAUT }} />)
    expect(screen.queryByRole('button', { name: 'Non revues' })).toBeNull()
  })
})

describe('pose puis retrait (AC2)', () => {
  it('un raccourci-filtre se pose et se retire ; les filtres posés à la main avant le clic restent', () => {
    act(() => {
      useAppStore.getState().setFilter('selectedClasse', 'Aves')
      useAppStore.getState().setFilter('selectedStatutReglementaire', 'Protection nationale')
    })
    render(<RaccourcisEspeces catalogue={CATALOGUE} arbreFilterKeys={TOUS} />)
    const patri = screen.getByRole('button', { name: 'Patrimoniales' })
    expect(patri.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(patri)
    expect(filtres().selectedRaccourcisEspeces).toEqual({
      ids: ['patrimoniales'],
      derniereAvant: 2016,
      premiereDepuis: 2024,
      patrimoniale: DEFINITION_PATRIMONIALE_DEFAUT,
    })
    expect(patri.getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Non revues' }))
    expect(filtres().selectedRaccourcisEspeces?.ids).toEqual(['patrimoniales', 'non_revues'])

    fireEvent.click(patri)
    expect(filtres().selectedRaccourcisEspeces?.ids).toEqual(['non_revues'])
    expect(filtres().selectedClasse).toBe('Aves')
    expect(filtres().selectedStatutReglementaire).toBe('Protection nationale')
  })

  it('« En ce moment » pose le mois courant à côté des mois déjà posés, et le retire seul', () => {
    act(() => useAppStore.getState().setFilter('selectedObservationEspeces', { anneeMin: 2015, anneeMax: null, mois: [4], lieu: null }))
    render(<RaccourcisEspeces catalogue={CATALOGUE} arbreFilterKeys={TOUS} />)
    const moment = screen.getByRole('button', { name: 'En ce moment' })

    fireEvent.click(moment)
    expect(filtres().selectedObservationEspeces).toEqual({ anneeMin: 2015, anneeMax: null, mois: [4, 10], lieu: null })
    expect(moment.getAttribute('aria-pressed')).toBe('true')
    expect(filtres().selectedRaccourcisEspeces).toBeNull()

    fireEvent.click(moment)
    expect(filtres().selectedObservationEspeces).toEqual({ anneeMin: 2015, anneeMax: null, mois: [4], lieu: null })
  })
})

describe('pilules du panneau Filtres (AC2)', () => {
  it('une pilule par raccourci posé, qui énonce sa définition ; son × ne retire qu’elle', () => {
    act(() =>
      useAppStore.getState().setFilter('selectedRaccourcisEspeces', {
        ids: ['patrimoniales', 'non_revues'],
        derniereAvant: 2016,
        premiereDepuis: 2024,
        patrimoniale: DEFINITION_PATRIMONIALE_DEFAUT,
      })
    )
    render(<FiltresPanel arbreFilterKeys={['classe']} />)
    expect(screen.getByText('Patrimoniales : Liste rouge CR, EN, VU, NT ou disparue (EX, EW, RE, CR*), ou protégée')).toBeTruthy()
    expect(screen.getByText('Non revues : dernière observation avant 2016')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Retirer le filtre Patrimoniales : Liste rouge CR, EN, VU, NT ou disparue (EX, EW, RE, CR*), ou protégée' }))
    expect(filtres().selectedRaccourcisEspeces?.ids).toEqual(['non_revues'])
    // « Tout effacer » est offert tant qu'un raccourci filtre.
    fireEvent.click(screen.getByRole('button', { name: 'Tout effacer' }))
    expect(filtres().selectedRaccourcisEspeces).toBeNull()
  })
})

// Story `backlog-filtres-especes-13` (AC3) : la rangée vit dans le panneau Filtres, en tête des
// champs, et plus au-dessus de la liste (garde du retrait : `Zone5Especes.test.tsx`).
describe('rangée dans le panneau Filtres (story backlog-filtres-especes-13, AC3)', () => {
  it('raccourcis activés : la rangée est rendue dans le panneau, avant les champs', () => {
    render(<FiltresPanel arbreFilterKeys={['raccourci_en_ce_moment', 'raccourci_patrimoniales', 'mois']} />)
    const rangee = screen.getByTestId('raccourcis-especes')
    expect(screen.getByRole('button', { name: 'En ce moment' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Patrimoniales' })).toBeTruthy()
    // En tête : la rangée précède le groupe des mois.
    const mois = screen.getByRole('group', { name: 'Mois d’observation' })
    expect(rangee.compareDocumentPosition(mois) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('aucun raccourci activé : pas de rangée dans le panneau', () => {
    render(<FiltresPanel arbreFilterKeys={['classe', 'mois']} />)
    expect(screen.queryByTestId('raccourcis-especes')).toBeNull()
  })

  it('l’état enfoncé suit le filtre posé : retirer le mois éteint « En ce moment »', () => {
    render(<FiltresPanel arbreFilterKeys={['raccourci_en_ce_moment', 'mois']} />)
    const moment = screen.getByRole('button', { name: 'En ce moment' })
    fireEvent.click(moment)
    expect(moment.getAttribute('aria-pressed')).toBe('true')
    act(() => useAppStore.getState().setFilter('selectedObservationEspeces', null))
    expect(screen.getByRole('button', { name: 'En ce moment' }).getAttribute('aria-pressed')).toBe('false')
  })
})
