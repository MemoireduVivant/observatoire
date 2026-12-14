// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — CollapsibleText (story 18-28, AC6).
 *
 * Vérifie le contrat du toggle « Lire la suite / Replier » du bloc « À propos » :
 *   (a) helper de seuil PUR (`longueurTexteBrut` / `depasseSeuil`) — ≤ 400 car → pas
 *       de toggle ; > 400 car → toggle ; normalisation des espaces déterministe ;
 *   (b) composant (@testing-library) — au-delà du seuil : bouton présent,
 *       `aria-expanded="false"` initial, clic → `aria-expanded="true"` + libellé
 *       « Replier » ; sous le seuil : AUCUN bouton ni `aria-expanded` (zéro chrome).
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

import CollapsibleText, {
  SEUIL_APROPOS,
  longueurTexteBrut,
  depasseSeuil,
} from '../CollapsibleText'

// Texte > 400 caractères (3 paragraphes), pour déclencher le repli.
const PARA_LONG = [
  'a'.repeat(160),
  'b'.repeat(160),
  'c'.repeat(160),
]
// Texte court (< 400 caractères) — zéro chrome attendu.
const PARA_COURT = ['Un papillon diurne commun des prairies fleuries.']

describe('CollapsibleText — helper de seuil (AC6a)', () => {
  it('SEUIL_APROPOS vaut 400 (constante figée)', () => {
    expect(SEUIL_APROPOS).toBe(400)
  })

  it('longueurTexteBrut concatène avec un espace et normalise les blancs', () => {
    expect(longueurTexteBrut(['ab', 'cd'])).toBe(5) // "ab cd"
    expect(longueurTexteBrut(['  ab \n\n cd  ', '   ef'])).toBe(8) // "ab cd ef"
    expect(longueurTexteBrut([])).toBe(0)
  })

  it('depasseSeuil = false quand longueur ≤ seuil', () => {
    expect(depasseSeuil(PARA_COURT)).toBe(false)
    expect(depasseSeuil(['x'.repeat(400)])).toBe(false) // pile au seuil → pas de toggle
  })

  it('depasseSeuil = true quand longueur > seuil', () => {
    expect(depasseSeuil(PARA_LONG)).toBe(true)
    expect(depasseSeuil(['x'.repeat(401)])).toBe(true)
  })

  it('respecte un seuil custom passé en argument', () => {
    expect(depasseSeuil(['x'.repeat(10)], 5)).toBe(true)
    expect(depasseSeuil(['x'.repeat(10)], 50)).toBe(false)
  })
})

describe('CollapsibleText — composant (AC6b)', () => {
  it('au-delà du seuil : bouton « Lire la suite » + aria-expanded=false initial', () => {
    render(<CollapsibleText paragraphs={PARA_LONG} />)
    const btn = screen.getByRole('button', { name: /lire la suite/i })
    expect(btn).toBeDefined()
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(btn.getAttribute('aria-controls')).toBeTruthy()
  })

  it('clic → aria-expanded=true + libellé « Replier »', () => {
    render(<CollapsibleText paragraphs={PARA_LONG} />)
    const btn = screen.getByRole('button', { name: /lire la suite/i })
    fireEvent.click(btn)
    const replier = screen.getByRole('button', { name: /replier/i })
    expect(replier.getAttribute('aria-expanded')).toBe('true')
    // Le focus reste sur le bouton (jamais déplacé) — l'élément persiste.
    fireEvent.click(replier)
    expect(screen.getByRole('button', { name: /lire la suite/i })).toBeDefined()
  })

  it('sous le seuil : AUCUN bouton ni aria-expanded (zéro chrome)', () => {
    const { container } = render(<CollapsibleText paragraphs={PARA_COURT} />)
    expect(screen.queryByRole('button')).toBeNull()
    expect(container.querySelector('[aria-expanded]')).toBeNull()
    // Le texte reste rendu, non clampé.
    expect(screen.getByText(PARA_COURT[0])).toBeDefined()
  })
})
