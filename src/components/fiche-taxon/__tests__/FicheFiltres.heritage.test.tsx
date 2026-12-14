// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` (AC4) : une fiche ouverte depuis l'accueil filtré
 * montre les filtres hérités en pastilles retirables, et un bouton « Voir toutes les observations »
 * les retire d'un geste. Ouverte autrement, le bouton garde son nom d'avant (« Tout effacer »).
 */
import React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FicheFiltres from '../FicheFiltres'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { heritageRecu } from '@/lib/especes/accueilVersFiche'
import type { AvailableTerritoire } from '@/lib/fiches/selectors'

const TERRITOIRES: AvailableTerritoire[] = [
  { type_territoire: 'com', code_zone: '80001', nom_zone: 'Abbeville' },
  { type_territoire: 'com', code_zone: '80002', nom_zone: 'Amiens' },
]

function ouvrir(search: string) {
  window.history.replaceState(null, '', `/espece/999${search}`)
  return render(
    <FicheStoreProvider ordreFiche={[]} context="espece" restoreFromUrl>
      <FicheFiltres availableTerritoires={TERRITOIRES} availableMonths={[4, 5, 6]} availableYears={[2010, 2025]} />
    </FicheStoreProvider>,
  )
}

const DEPUIS_ACCUEIL = `?annee_min=2015&mois=5&type_lieu=com&lieu=80001,80002&from=${encodeURIComponent('/especes?mois=5&annee_min=2015&type_lieu=com&lieu=80001,80002')}`

afterEach(() => window.history.replaceState(null, '', '/'))

describe('heritageRecu', () => {
  it('vrai seulement pour une adresse de fiche qui porte des filtres ET une provenance d’accueil filtré', () => {
    expect(heritageRecu(DEPUIS_ACCUEIL)).toBe(true)
    expect(heritageRecu('?from=%2Fespeces')).toBe(false)
    expect(heritageRecu(`?from=${encodeURIComponent('/especes?mois=5')}`)).toBe(false)
    expect(heritageRecu('?mois=5')).toBe(false)
    expect(heritageRecu('?mois=5&from=%2Fterritoire%2Fcom%2F80001')).toBe(false)
  })
})

describe('FicheFiltres : filtres hérités de l’accueil (AC4)', () => {
  it('les filtres hérités sont des pastilles retirables', () => {
    ouvrir(DEPUIS_ACCUEIL)
    expect(screen.getByRole('button', { name: /Retirer le filtre territoire Abbeville/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Retirer le filtre territoire Amiens/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retirer le filtre mois' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retirer le filtre à partir de 2015' })).toBeInTheDocument()
  })

  it('« Voir toutes les observations » retire tout d’un geste', () => {
    ouvrir(DEPUIS_ACCUEIL)
    fireEvent.click(screen.getByRole('button', { name: 'Voir toutes les observations' }))
    expect(screen.queryByRole('button', { name: /Retirer le filtre/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Voir toutes les observations' })).not.toBeInTheDocument()
  })

  it('lien partagé sans provenance d’accueil : le bouton garde son nom d’avant', () => {
    ouvrir('?mois=5')
    expect(screen.queryByRole('button', { name: 'Voir toutes les observations' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Effacer tous les filtres' })).toBeInTheDocument()
  })
})
