// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La barre de filtres des fiches dans le menu de la page (story backlog-bandeau-3, AC10, AC11, T0) :
 * le résumé, l'écran « Filtres d'exploration » et, au niveau 3, l'écran de choix, sur le vrai store
 * de la fiche. Le nombre publié pour le badge du menu.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import FilterSheetFooter from '@/components/filters/FilterSheetFooter'
import { FeuilleEcranSuivant } from '@/components/filters/FeuilleEcranSuivant'
import type { EtatFiltresActifs } from '@/components/filters/ResumeFiltresMenu'
import type { Gabarit } from '@/hooks/useGabarit'
import type { AvailableTerritoire } from '@/lib/fiches/selectors'

let gabaritCourant: Gabarit | null = 'petit'
vi.mock('@/hooks/useGabarit', () => ({ useGabarit: () => gabaritCourant }))

import FicheFiltres from '../FicheFiltres'

const TERRITOIRES: AvailableTerritoire[] = [
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Antrain' },
  { type_territoire: 'znieff', code_zone: 'Z001', nom_zone: 'Marais de Berck' },
]

const PROPS = {
  availableTerritoires: TERRITOIRES,
  availableMonths: [3, 6, 9],
  availableYears: [2010, 2025],
  availableListeRouge: ['LC', 'VU'],
}

/** Le menu de la page : une feuille positionnée, son pied publie le nombre (variante `menu`). */
function rendreMenu(publier?: (e: EtatFiltresActifs) => void) {
  return render(
    <FicheStoreProvider>
      <FicheFiltres {...PROPS} onEtatFiltres={publier} />
      <div className="fixed inset-0 flex flex-col" data-testid="menu">
        <FeuilleEcranSuivant>
          <FicheFiltres {...PROPS} rendu="menu" />
          <FilterSheetFooter variante="menu" nbObs={87} onClose={() => {}} />
        </FeuilleEcranSuivant>
      </div>
    </FicheStoreProvider>,
  )
}

const menu = () => screen.getByTestId('menu')

beforeEach(() => {
  gabaritCourant = 'petit'
})

describe('backlog-bandeau-3 · les filtres de la fiche dans le menu', () => {
  it('le résumé : « Filtres », « Modifier les filtres », ni bouton « Filtres » ni feuille dans le menu', () => {
    rendreMenu()
    const resume = within(menu()).getByTestId('menu-filtres-resume')
    expect(within(resume).getByRole('heading', { level: 3 })).toHaveTextContent('Filtres')
    expect(within(resume).getByTestId('menu-filtres-modifier')).toBeTruthy()
    expect(within(menu()).queryByTestId('filter-sheet-trigger')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('niveau 3 : Filtres d’exploration, puis l’écran de choix des mois ; le nombre du pied suit ; la pastille arrive au résumé', () => {
    const publier = vi.fn<(e: EtatFiltresActifs) => void>()
    rendreMenu(publier)
    expect(publier).toHaveBeenLastCalledWith({ nb: 0, effacable: false })
    fireEvent.click(within(menu()).getByTestId('menu-filtres-modifier'))
    const filtres = within(menu()).getByTestId('menu-filtres-ecran')
    expect(within(menu()).getByRole('region', { name: "Filtres d'exploration" })).toBe(filtres)
    expect(within(filtres).queryAllByRole('combobox')).toHaveLength(0)
    const ligne = within(filtres).getByRole('button', { name: "Mois d'observation : Tous" })
    ligne.focus()
    fireEvent.click(ligne)
    const choix = screen.getByTestId('ecran-de-choix')
    // Le niveau 3 est rendu DANS l'écran « Filtres », qui devient inerte.
    expect(filtres.contains(choix)).toBe(true)
    expect(filtres.querySelector('[data-testid="feuille-premier-niveau"]')!.hasAttribute('inert')).toBe(true)
    fireEvent.click(within(choix).getByRole('option', { name: 'Juin' }))
    fireEvent.click(within(choix).getByRole('button', { name: 'Retour · 87 observations' }))
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
    expect(within(filtres).getByRole('button', { name: "Mois d'observation : Juin" })).toBeTruthy()
    // Le pied de l'écran « Filtres » : un second Retour, avec le même nombre.
    fireEvent.click(within(filtres).getByRole('button', { name: 'Retour · 87 observations' }))
    expect(within(menu()).queryByTestId('menu-filtres-ecran')).toBeNull()
    const resume = within(menu()).getByTestId('menu-filtres-resume')
    expect(within(resume).getByRole('button', { name: /^Retirer le filtre mois/ })).toBeTruthy()
    expect(within(resume).getByRole('button', { name: 'Tout effacer les filtres' })).toBeTruthy()
    // La barre de la PAGE publie le nouveau nombre (un seul store pour les deux barres).
    expect(publier).toHaveBeenLastCalledWith({ nb: 1, effacable: true })
  })

  it('« Tout effacer » du résumé remet la fiche à zéro', () => {
    const publier = vi.fn<(e: EtatFiltresActifs) => void>()
    rendreMenu(publier)
    fireEvent.click(within(menu()).getByTestId('menu-filtres-modifier'))
    fireEvent.click(within(menu()).getByRole('button', { name: "Mois d'observation : Tous" }))
    fireEvent.click(within(screen.getByTestId('ecran-de-choix')).getByRole('option', { name: 'Juin' }))
    fireEvent.click(within(screen.getByTestId('ecran-de-choix')).getByRole('button', { name: 'Retour · 87 observations' }))
    fireEvent.click(within(menu()).getByTestId('menu-filtres-ecran').querySelector('button')!)
    fireEvent.click(within(within(menu()).getByTestId('menu-filtres-resume')).getByRole('button', { name: 'Tout effacer les filtres' }))
    expect(publier).toHaveBeenLastCalledWith({ nb: 0, effacable: false })
  })

  it('matière non filtrable : pas de « Modifier », jamais un écran « Filtres » vide', () => {
    render(
      <FicheStoreProvider>
        <div className="fixed inset-0 flex flex-col" data-testid="menu">
          <FeuilleEcranSuivant>
            <FicheFiltres {...PROPS} filterable={false} lieuIndisponible="Lieu indisponible" rendu="menu" />
          </FeuilleEcranSuivant>
        </div>
      </FicheStoreProvider>,
    )
    expect(within(menu()).queryByTestId('menu-filtres-modifier')).toBeNull()
  })
})
