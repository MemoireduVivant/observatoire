// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-09 (AC5) : `ToggleList` passe en deux colonnes seulement à partir de 6
 * interrupteurs à libellé court (règle de grille S3-D4, point 2).
 *
 * ⚠️ Les cas lisent `SEUIL_LIBELLE_COURT`, jamais un nombre écrit en dur : on peut régler
 * le seuil à la revue visuelle en ne changeant que la constante.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ToggleList, SEUIL_LIBELLE_COURT, type ElementToggleList } from '../ToggleList'

const court = (i: number) => `Option ${i}`
const auSeuil = 'x'.repeat(SEUIL_LIBELLE_COURT)
const long = 'x'.repeat(SEUIL_LIBELLE_COURT + 1)

function elements(libelles: string[]): ElementToggleList[] {
  return libelles.map((libelle, i) => ({ cle: `k${i}`, libelle, actif: i % 2 === 0 }))
}

function liste(libelles: string[]) {
  const { container } = render(<ToggleList elements={elements(libelles)} onChange={() => {}} />)
  return container.querySelector('ul') as HTMLUListElement
}

describe('ToggleList', () => {
  it('5 éléments courts : une colonne', () => {
    const ul = liste([1, 2, 3, 4, 5].map(court))
    expect(ul.className).not.toContain('lg:grid-cols-2')
  })

  it('6 éléments courts : deux colonnes à partir de lg', () => {
    const ul = liste([1, 2, 3, 4, 5, 6].map(court))
    expect(ul.className).toContain('lg:grid-cols-2')
    // Jamais en dessous de lg : la colonne unique reste la règle sur petit écran.
    expect(ul.className).not.toMatch(/(^|\s)grid-cols-2/)
  })

  it('6 éléments dont un libellé exactement au seuil : deux colonnes (le seuil est inclus)', () => {
    const ul = liste([court(1), court(2), court(3), court(4), court(5), auSeuil])
    expect(ul.className).toContain('lg:grid-cols-2')
  })

  it('6 éléments dont un long : une colonne', () => {
    const ul = liste([court(1), court(2), court(3), court(4), court(5), long])
    expect(ul.className).not.toContain('lg:grid-cols-2')
  })

  it('compte les caractères, pas les unités UTF-16 ni les accents décomposés', () => {
    // 40 « é » écrits en NFD font 80 unités UTF-16 : ils restent un libellé court.
    const accents = 'é'.repeat(SEUIL_LIBELLE_COURT)
    const ul = liste([court(1), court(2), court(3), court(4), court(5), accents])
    expect(ul.className).toContain('lg:grid-cols-2')
  })

  it('rend un AdminToggle par élément et transmet la clé et la valeur suivante', () => {
    const onChange = vi.fn()
    render(<ToggleList elements={elements(['Carte', 'Arbre'])} onChange={onChange} />)
    const interrupteurs = screen.getAllByRole('switch')
    expect(interrupteurs).toHaveLength(2)
    fireEvent.click(screen.getByRole('switch', { name: 'Arbre' }))
    expect(onChange).toHaveBeenCalledWith('k1', true)
  })
})
