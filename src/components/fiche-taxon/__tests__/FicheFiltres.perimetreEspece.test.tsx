// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-fiche-espece-perimetre-sous-especes` (D2, AC14) : la pastille du périmètre dans la
 * barre « Filtres », sur le VRAI store fiche : le choix « avec ses sous-espèces » est visible,
 * retirable par sa pastille ET par « Tout effacer », et son libellé s'accorde au nombre de
 * sous-espèces. Son contrôle vit ailleurs (bloc « Observations ») : la pastille n'en dépend pas.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FicheFiltres from '../FicheFiltres'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { EMPTY_FICHE_FILTERS } from '@/lib/fiches/filterEngine'

function PerimetreSonde() {
  const { filters } = useFicheFilters()
  return <span data-testid="perimetre">{filters.perimetreEspece ?? 'absent'}</span>
}

function PoserGroupe() {
  const { applyFilterEvent } = useFicheFilters()
  return (
    <button type="button" onClick={() => applyFilterEvent({ axis: 'perimetreEspece', value: 'avec_sous_especes', source: 'test' })}>
      poser-groupe
    </button>
  )
}

function monter(nbSousEspeces: number, initial = EMPTY_FICHE_FILTERS) {
  return render(
    <FicheStoreProvider filters={initial}>
      <PoserGroupe />
      <PerimetreSonde />
      <FicheFiltres
        availableTerritoires={[{ code_zone: '80021', nom_zone: 'Amiens' }]}
        availableMonths={[1, 2]}
        availableYears={[2000, 2024]}
        context="espece"
        nbSousEspeces={nbSousEspeces}
      />
    </FicheStoreProvider>,
  )
}

describe('FicheFiltres : pastille du périmètre espèce', () => {
  it('« Espèce seule » (défaut) : aucune pastille, pas de « Tout effacer »', () => {
    monter(5)
    expect(screen.queryByText('Avec ses sous-espèces')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Effacer tous les filtres/i })).not.toBeInTheDocument()
  })

  it('choix posé : pastille « Avec ses sous-espèces », sans terme « : »', () => {
    monter(5)
    fireEvent.click(screen.getByText('poser-groupe'))
    const valeur = screen.getByText('Avec ses sous-espèces')
    expect(valeur).toBeInTheDocument()
    expect(valeur.parentElement?.textContent).not.toMatch(/:/)
    expect(screen.getByRole('button', { name: /Effacer tous les filtres/i })).toBeInTheDocument()
  })

  it('une seule sous-espèce : « Avec sa sous-espèce »', () => {
    monter(1)
    fireEvent.click(screen.getByText('poser-groupe'))
    expect(screen.getByText('Avec sa sous-espèce')).toBeInTheDocument()
  })

  it('la croix de la pastille revient à « Espèce seule »', () => {
    monter(5)
    fireEvent.click(screen.getByText('poser-groupe'))
    fireEvent.click(screen.getByRole('button', { name: /Retirer le filtre « Avec ses sous-espèces »/ }))
    expect(screen.getByTestId('perimetre').textContent).toBe('seule')
    expect(screen.queryByText('Avec ses sous-espèces')).not.toBeInTheDocument()
  })

  it('« Tout effacer » revient à « Espèce seule »', () => {
    monter(5)
    fireEvent.click(screen.getByText('poser-groupe'))
    fireEvent.click(screen.getByRole('button', { name: /Effacer tous les filtres/i }))
    expect(screen.getByTestId('perimetre').textContent).toBe('seule')
  })

  it('état restauré avec le seul choix (lien « Vue filtrée ») : la barre reste montée et montre la pastille', () => {
    render(
      <FicheStoreProvider filters={{ ...EMPTY_FICHE_FILTERS, perimetreEspece: 'avec_sous_especes' }}>
        <FicheFiltres availableTerritoires={[]} availableMonths={[]} availableYears={[]} context="espece" nbSousEspeces={2} />
      </FicheStoreProvider>,
    )
    expect(screen.getByText('Avec ses sous-espèces')).toBeInTheDocument()
  })
})
