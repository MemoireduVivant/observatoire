// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` (AC7) : l'état vide nomme la cause et offre une
 * sortie par filtre posé, câblée sur le store de la fiche.
 */
import React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FicheEtatVideFiltres from '../FicheEtatVideFiltres'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import type { AvailableTerritoire } from '@/lib/fiches/selectors'

const TERRITOIRES: AvailableTerritoire[] = [{ type_territoire: 'epci', code_zone: '200070', nom_zone: 'Vimeu' }]

function Sonde() {
  const { filters } = useFicheFilters()
  return <output data-testid="etat">{JSON.stringify({ g: filters.geographic, m: filters.temporal, a: filters.annee ?? null })}</output>
}

function monter(search: string, sortie: 'lieu' | 'tout' = 'tout') {
  window.history.replaceState(null, '', `/espece/1${search}`)
  return render(
    <FicheStoreProvider ordreFiche={[]} context="espece" restoreFromUrl>
      <FicheEtatVideFiltres nom="Leucorrhinia rubicunda" sortie={sortie} availableTerritoires={TERRITOIRES} />
      <Sonde />
    </FicheStoreProvider>,
  )
}
const etat = () => JSON.parse(screen.getByTestId('etat').textContent!)

afterEach(() => window.history.replaceState(null, '', '/'))

describe('FicheEtatVideFiltres (AC7)', () => {
  it('nomme la cause : lieu, mois, période', () => {
    monter('?type_lieu=epci&lieu=200070&mois=5&annee_min=2015&annee_max=2025')
    expect(screen.getByTestId('fiche-etat-vide')).toHaveTextContent(
      'Aucune observation de Leucorrhinia rubicunda rencontrée dans Vimeu en mai, de 2015 à 2025.'
    )
  })

  it('une sortie par filtre, chacune ne retire que le sien', () => {
    monter('?type_lieu=epci&lieu=200070&mois=5&annee_min=2015&annee_max=2025')
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le mois' }))
    expect(etat()).toEqual({ g: '200070', m: null, a: { min: 2015, max: 2025 } })
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la période' }))
    expect(etat()).toEqual({ g: '200070', m: null, a: null })
  })

  it('un seul filtre : pas de liste de sorties, le bouton principal suffit', () => {
    monter('?type_lieu=epci&lieu=200070', 'lieu')
    expect(screen.queryByRole('list', { name: 'Retirer un filtre' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Réinitialiser le lieu' }))
    expect(etat().g).toBeNull()
  })
})
