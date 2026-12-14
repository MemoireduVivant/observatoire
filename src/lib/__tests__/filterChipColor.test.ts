// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { chipColorAt } from '@/lib/filterChipColor'

/**
 * Helper d'extraction du pourcentage `--color-primary` de la chaîne color-mix retournée,
 * pour asserter sur la valeur numérique (la formule) plutôt que sur le formatage exact.
 */
function primaryPctOf(css: string): number {
  const m = css.match(/var\(--color-primary\)\s+(\d+)%/)
  if (!m) throw new Error(`Format color-mix inattendu: ${css}`)
  return Number(m[1])
}

describe('chipColorAt — rampe positionnelle vert→or (parité fiche↔territoire)', () => {
  it('total = 1 ⇒ ratio 0.5 ⇒ primary 50% (pastille unique au milieu de la rampe)', () => {
    expect(primaryPctOf(chipColorAt(0, 1))).toBe(50)
  })

  it('total = 0 (garde-fou) ⇒ traité comme ≤ 1 ⇒ primary 50%', () => {
    expect(primaryPctOf(chipColorAt(0, 0))).toBe(50)
  })

  it('1ʳᵉ pastille (index 0) ⇒ vert plein (primary 100%)', () => {
    expect(primaryPctOf(chipColorAt(0, 4))).toBe(100)
  })

  it('dernière pastille (index total-1) ⇒ or plein (primary 0%)', () => {
    expect(primaryPctOf(chipColorAt(3, 4))).toBe(0)
  })

  it('valeur intermédiaire : strictement monotone décroissante de l\'index 0 à total-1', () => {
    const total = 5
    const pcts = Array.from({ length: total }, (_, i) => primaryPctOf(chipColorAt(i, total)))
    // 100, 75, 50, 25, 0
    expect(pcts).toEqual([100, 75, 50, 25, 0])
    for (let i = 1; i < pcts.length; i++) {
      expect(pcts[i]).toBeLessThan(pcts[i - 1])
    }
  })

  it('retourne une chaîne color-mix CSS valide ciblant primary et accent', () => {
    const css = chipColorAt(1, 3)
    expect(css).toMatch(/^color-mix\(in srgb, var\(--color-primary\) \d+%, var\(--color-accent\)\)$/)
  })

  it('parité byte-identique avec la formule inline historique de FilterBar (toutes positions)', () => {
    // Reproduit la formule territoire d'origine (FilterBar.tsx) pour verrouiller l'iso-comportement.
    const inlineFormula = (index: number, length: number) => {
      const ratio = length === 1 ? 0.5 : index / (length - 1)
      const primaryPct = Math.round((1 - ratio) * 100)
      return `color-mix(in srgb, var(--color-primary) ${primaryPct}%, var(--color-accent))`
    }
    for (let total = 1; total <= 8; total++) {
      for (let i = 0; i < total; i++) {
        expect(chipColorAt(i, total)).toBe(inlineFormula(i, total))
      }
    }
  })
})
