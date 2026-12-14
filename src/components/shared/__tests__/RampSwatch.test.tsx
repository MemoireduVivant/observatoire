// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `RampSwatch` (story backlog-couches-panneau-cosmetique, T1).
 *
 * ⚠️ L'assertion qui COMPTE est celle du mode `continuous` : c'est la seule qui aurait
 * attrapé le bug d'origine (`linear-gradient(color_start, color_end)`, 2 stops, sans
 * jamais passer par `ramp[1..n-2]`). Celle du mode `discrete` verrouille le rendu voulu,
 * mais elle serait restée verte sur le code fautif — il ne rendait pas de blocs du tout.
 *
 * ⚠️ jsdom NORMALISE les couleurs hexadécimales en `rgb(r, g, b)` dès qu'elles passent
 * par `style.background`. On compare donc à travers `rgb()` — asserter l'hex brut serait
 * rouge sur du code juste.
 */
import React from 'react'
import { render } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import RampSwatch from '../RampSwatch'

/** `#edf8e9` → `rgb(237, 248, 233)` — la forme que jsdom rend réellement. */
function rgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}

const GREENS = ['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c']

const stopsOf = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('[data-swatch-stop]'))

describe('RampSwatch — mode discrete (défaut)', () => {
  it('rend exactement un bloc par stop, dans l\'ordre exact de la rampe', () => {
    const { container } = render(<RampSwatch stops={GREENS} />)
    const blocs = stopsOf(container)
    expect(blocs).toHaveLength(5)
    expect(blocs.map((b) => b.style.background)).toEqual(GREENS.map(rgb))
  })

  it('n\'interpole RIEN : aucun gradient dans le rendu discret', () => {
    const { container } = render(<RampSwatch stops={GREENS} />)
    expect(container.innerHTML).not.toContain('linear-gradient')
    expect(container.querySelector('[data-swatch-gradient]')).toBeNull() // témoin de forme
  })

  it('est décoratif pour les lecteurs d\'écran (aria-hidden)', () => {
    const { container } = render(<RampSwatch stops={GREENS} />)
    expect(container.querySelector('[data-testid="ramp-swatch"]')!.getAttribute('aria-hidden')).toBe('true')
  })
})

describe('RampSwatch — mode continuous', () => {
  it('liste TOUS les stops dans le gradient, jamais seulement les deux extrêmes', () => {
    // ⚠️ Assertion centrale de la story : c'est elle, et elle seule, qui rougirait sur
    // le `linear-gradient(color_start, color_end)` que cette story supprime.
    const { container } = render(<RampSwatch stops={GREENS} mode="continuous" />)
    const grad = container.querySelector<HTMLElement>('[data-swatch-gradient]')!
    const css = grad.style.background
    for (const stop of GREENS) expect(css).toContain(rgb(stop))
    // …et les stops INTERMÉDIAIRES sont bien là (le témoin explicite du bug d'origine).
    expect(css).toContain(rgb(GREENS[2]))
  })

  it('ne rend pas de blocs discrets', () => {
    const { container } = render(<RampSwatch stops={GREENS} mode="continuous" />)
    expect(stopsOf(container)).toHaveLength(0)
  })
})

describe('RampSwatch — rampes dégénérées (jamais de crash, jamais de NaN)', () => {
  it('1 seul stop ⇒ 1 bloc plein de cette couleur, sans throw', () => {
    const { container } = render(<RampSwatch stops={['#abc123']} />)
    const blocs = stopsOf(container)
    expect(blocs).toHaveLength(1)
    expect(blocs[0].style.background).toBe(rgb('#abc123'))
  })

  it('1 seul stop en mode continuous ⇒ bloc plein AUSSI (jamais un gradient à 1 stop)', () => {
    // Un `linear-gradient(to right, #abc123)` est invalide : le navigateur le jette et
    // le swatch devient transparent. Le repli doit donc être commun aux deux modes.
    const { container } = render(<RampSwatch stops={['#abc123']} mode="continuous" />)
    expect(container.querySelector('[data-swatch-gradient]')).toBeNull()
    expect(stopsOf(container)).toHaveLength(1)
  })

  it('rampe VIDE ⇒ 1 bloc gris neutre, sans throw', () => {
    const { container } = render(<RampSwatch stops={[]} />)
    const blocs = stopsOf(container)
    expect(blocs).toHaveLength(1)
    expect(blocs[0].style.background).toBe(rgb('#cccccc'))
  })
})

describe('RampSwatch — className', () => {
  it('fusionne la classe passée avec les classes de base (jamais de remplacement)', () => {
    const { container } = render(<RampSwatch stops={GREENS} className="h-4" />)
    const root = container.querySelector<HTMLElement>('[data-testid="ramp-swatch"]')!
    expect(root.className).toContain('h-4')
    expect(root.className).toContain('flex') // base conservée
  })
})
