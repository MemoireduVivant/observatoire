// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — message éditorial cas dégradé `tooLarge` (Epic 15, story 15-10b — D5 / AC2bis).
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import FicheTropLargeNotice from '../FicheTropLargeNotice'

describe('FicheTropLargeNotice', () => {
  it('affiche le message éditorial « taxon trop large » (jamais un graphe blanc)', () => {
    render(<FicheTropLargeNotice />)
    expect(
      screen.getByRole('heading', { name: /trop large pour le filtrage interactif/i }),
    ).toBeInTheDocument()
  })

  it('copy au registre du RECENSEMENT (glissement sémantique supra D4)', () => {
    render(<FicheTropLargeNotice />)
    expect(screen.getByTestId('fiche-trop-large')).toHaveTextContent(/recensement/i)
  })

  it('affiche le nombre de combinaisons quand `count` est fourni', () => {
    render(<FicheTropLargeNotice count={277000} />)
    // Formaté fr-FR (espace insécable comme séparateur de milliers).
    expect(screen.getByTestId('fiche-trop-large')).toHaveTextContent(/277[\s  ]?000/)
  })

  it('zone live polie (aria-live) pour annoncer l\'état nominal aux lecteurs d\'écran', () => {
    render(<FicheTropLargeNotice />)
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite')
  })
})
