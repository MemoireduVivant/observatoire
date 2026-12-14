// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-fiche-espece-perimetre-sous-especes` (D6, AC1, AC2, AC5, AC6) : bloc « Observations »
 * sur le VRAI store de fiche : titre, choix segmenté, pastilles (ordre, atténuation, zéros, liens),
 * et bascule du périmètre de TOUTE la fiche par le contrôle.
 *
 * Remplace `SousEspecesObservees.test.tsx` (bloc retiré de la fiche : plus de phrase, plus de communes).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

vi.mock('@/hooks/useFicheSousEspecesFlux', () => ({
  useFluxSousEspecesLieu: () => null,
  useFluxSousEspecesReference: () => undefined,
}))

import BlocObservationsPerimetre from '../sections/BlocObservationsPerimetre'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { EMPTY_FICHE_FILTERS } from '@/lib/fiches/filterEngine'
import { ZONE_ABSENTE } from '@/lib/fiches/selectors'
import type { ObservationFiltrableRow } from '@/lib/fiches/observationsFiltrablesQuery'

function l(cd_ref: string, nb_obs: number, nom_valide: string, nom_vern: string | null = null, an_obs = 2020): ObservationFiltrableRow {
  return {
    type_territoire: ZONE_ABSENTE, code_zone: ZONE_ABSENTE, nom_zone: ZONE_ABSENTE, an_obs, mois_obs: 5,
    cd_ref, cd_ref_sp: '3741', nom_valide, nom_vern, group1_inpn: null, group2_inpn: null,
    ordre: null, famille: null, classe: null, phylum: null, regne: 'Animalia', nb_obs,
  }
}

// La Bergeronnette et ses cinq sous-espèces (chiffres de la base au 2026-09-30).
const FLUX = [
  l('3741', 13442, 'Motacilla flava', 'Bergeronnette printanière'),
  l('3745', 672, 'Motacilla flava flavissima', 'Bergeronnette flavéole'),
  l('3744', 513, 'Motacilla flava flava'),
  l('3751', 99, 'Motacilla flava thunbergi', 'Bergeronnette nordique'),
  l('3747', 4, 'Motacilla flava iberiae'),
  l('3749', 2, 'Motacilla flava feldegg', null, 1995),
]

function Sonde() {
  const { filters } = useFicheFilters()
  return <span data-testid="perimetre">{filters.perimetreEspece}</span>
}

function monter(props: Partial<React.ComponentProps<typeof BlocObservationsPerimetre>> = {}, filters = EMPTY_FICHE_FILTERS) {
  return render(
    <FicheStoreProvider filters={{ ...filters, excludeIncompleteYear: false }}>
      <Sonde />
      <BlocObservationsPerimetre
        cdRef={3741}
        fromHref="/espece/3741/"
        nbSousEspeces={5}
        fluxReference={FLUX}
        lieu={null}
        rafraichissement={false}
        erreur={false}
        {...props}
      />
    </FicheStoreProvider>,
  )
}

const pastilles = () => screen.getByRole('list', { name: /Espèce et sous-espèces/ }).querySelectorAll('li')

describe('bloc « Observations » : défaut (AC1)', () => {
  it('titre, segmenté sur « Espèce seule », 6 pastilles, ni phrase ni communes', () => {
    const { container } = monter()
    expect(screen.getByRole('heading', { level: 2, name: 'Observations' })).toBeInTheDocument()
    const groupe = screen.getByRole('radiogroup', { name: 'Périmètre de la fiche' })
    expect(within(groupe).getByRole('radio', { name: 'Espèce seule' })).toHaveAttribute('aria-checked', 'true')
    expect(within(groupe).getByRole('radio', { name: 'Avec ses sous-espèces' })).toHaveAttribute('aria-checked', 'false')
    expect(pastilles()).toHaveLength(6)
    expect(container.textContent).not.toMatch(/com\.|communes|totalise|chiffre de la liste/)
  })

  it('l’espèce pleine et en tête, les 5 sous-espèces atténuées', () => {
    monter()
    const li = [...pastilles()]
    expect(li[0].dataset.pastille).toBe('espece')
    expect(li[0].dataset.attenuee).toBe('false')
    expect(li.slice(1).every((x) => x.dataset.attenuee === 'true')).toBe(true)
  })

  it('libellés : vernaculaire puis scientifique en italique, chiffre ENTIER à espace fine (AC6)', () => {
    monter()
    const premiere = pastilles()[0]
    expect(premiere.textContent).toContain('Bergeronnette printanière')
    expect(premiere.querySelector('.italic')?.textContent).toBe('Motacilla flava')
    // `formatNumberFull` : 13 442 (espace insécable fine), jamais « 13.4k ».
    expect(premiere.textContent).toMatch(/13\s442 obs\./)
    expect(premiere.textContent).not.toMatch(/k/)
  })

  it('sous-espèces cliquables vers leur fiche, l’espèce courante non (AC6)', () => {
    monter()
    const li = [...pastilles()]
    expect(li[0].querySelector('a')).toBeNull()
    const lien = li[1].querySelector('a')!
    expect(lien.getAttribute('href')).toContain('/espece/3745')
    expect(lien.getAttribute('href')).toContain('from=')
  })

  it('ordre des sous-espèces par nombre décroissant', () => {
    monter()
    const noms = [...pastilles()].slice(1).map((x) => x.querySelector('.italic')?.textContent)
    expect(noms).toEqual([
      'Motacilla flava flavissima', 'Motacilla flava flava', 'Motacilla flava thunbergi',
      'Motacilla flava iberiae', 'Motacilla flava feldegg',
    ])
  })
})

describe('bloc « Observations » : le choix agit sur la fiche (D1, AC14)', () => {
  it('cliquer « Avec ses sous-espèces » pose le périmètre du store et remplit les pastilles', () => {
    monter()
    fireEvent.click(screen.getByRole('radio', { name: 'Avec ses sous-espèces' }))
    expect(screen.getByTestId('perimetre').textContent).toBe('avec_sous_especes')
    expect(screen.getByRole('radio', { name: 'Avec ses sous-espèces' })).toHaveAttribute('aria-checked', 'true')
    expect([...pastilles()].every((x) => x.dataset.attenuee === 'false')).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: 'Espèce seule' }))
    expect(screen.getByTestId('perimetre').textContent).toBe('seule')
  })

  it('une seule sous-espèce : « Avec sa sous-espèce » (AC2)', () => {
    monter({ nbSousEspeces: 1, fluxReference: FLUX.slice(0, 2) })
    expect(screen.getByRole('radio', { name: 'Avec sa sous-espèce' })).toBeInTheDocument()
  })
})

describe('bloc « Observations » : sous filtre (AC5)', () => {
  it('« depuis 2000 » : sous-espèce tombée à 0 gardée, atténuée, « 0 obs. », bloc présent', () => {
    monter({}, { ...EMPTY_FICHE_FILTERS, annee: { min: 2000, max: null }, perimetreEspece: 'avec_sous_especes' })
    const li = [...pastilles()]
    expect(li).toHaveLength(6)
    const feldegg = li.find((x) => x.textContent?.includes('feldegg'))!
    expect(feldegg.textContent).toMatch(/0 obs\./)
    expect(feldegg.dataset.attenuee).toBe('true')
    // L'ordre est recalculé sous le filtre : la sous-espèce à 0 passe en dernier.
    expect(li[li.length - 1]).toBe(feldegg)
  })

  it('toutes les sous-espèces à 0 : le bloc reste, ses pastilles aussi', () => {
    monter({}, { ...EMPTY_FICHE_FILTERS, annee: { min: 2030, max: null } })
    expect(pastilles()).toHaveLength(6)
  })

  it('flux en cours : squelette ; flux indisponible : pas de pastilles, le choix reste', () => {
    const { unmount } = monter({ fluxReference: undefined })
    expect(screen.queryByRole('list', { name: /Espèce et sous-espèces/ })).toBeNull()
    unmount()
    monter({ fluxReference: null })
    expect(screen.queryByRole('list', { name: /Espèce et sous-espèces/ })).toBeNull()
    expect(screen.getByRole('radiogroup', { name: 'Périmètre de la fiche' })).toBeInTheDocument()
  })

  it('rafraîchissement annoncé, erreur dite', () => {
    const { unmount } = monter({ rafraichissement: true })
    expect(screen.getByRole('status').textContent).toMatch(/Mise à jour/)
    unmount()
    monter({ erreur: true })
    expect(screen.getByRole('alert').textContent).toMatch(/reste sur l’espèce seule/)
  })
})
