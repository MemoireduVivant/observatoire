// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { truncateFan, type FanChild } from '../treeFamilyFan'

const fam = (name: string, value: number): FanChild => ({ name, level: 5, value })

describe('treeFamilyFan — truncateFan', () => {
  it('renvoie tout sans agrégat quand children.length <= cap', () => {
    const children = [fam('A', 3), fam('B', 1)]
    const out = truncateFan(children, 5)
    expect(out.kept).toHaveLength(2)
    expect(out.restCount).toBe(0)
    expect(out.restValue).toBe(0)
  })

  it('garde les `cap` enfants de plus forte value et agrège le reste', () => {
    const children = [fam('A', 10), fam('B', 8), fam('C', 5), fam('D', 2), fam('E', 1)]
    const out = truncateFan(children, 2)
    expect(out.kept.map((c) => c.name)).toEqual(['A', 'B'])
    expect(out.restCount).toBe(3) // C, D, E
    expect(out.restValue).toBe(8) // 5 + 2 + 1
  })

  it('ne mute pas le tableau d’entrée', () => {
    const children = [fam('A', 1), fam('B', 9)]
    const snapshot = children.map((c) => c.name)
    truncateFan(children, 1)
    expect(children.map((c) => c.name)).toEqual(snapshot)
  })

  it('force la conservation des enfants satisfaisant `keep` (lignée jamais tronquée)', () => {
    // F est la moins observée mais focalisée (lignée) → doit survivre hors du top-cap.
    const children = [fam('A', 10), fam('B', 8), fam('C', 5), fam('F', 1)]
    const out = truncateFan(children, 2, (c) => c.name === 'F')
    expect(out.kept.map((c) => c.name).sort()).toEqual(['A', 'B', 'F'])
    expect(out.restCount).toBe(1) // seulement C est replié
    expect(out.restValue).toBe(5)
  })

  it('pas d’agrégat si `keep` absorbe tout le dépassement', () => {
    const children = [fam('A', 3), fam('B', 2), fam('C', 1)]
    // cap 1 mais keep garde B et C → restCount 0
    const out = truncateFan(children, 1, () => true)
    expect(out.kept).toHaveLength(3)
    expect(out.restCount).toBe(0)
  })

  it('cap négatif traité comme 0', () => {
    const children = [fam('A', 3), fam('B', 2)]
    const out = truncateFan(children, -5)
    expect(out.kept).toHaveLength(0)
    expect(out.restCount).toBe(2)
  })
})
