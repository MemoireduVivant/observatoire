// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le rang du dégradé, calculé une fois (story `backlog-sommaire-17`, AC1, consensus 5) : la case
 * cochée du chipset et la pilule enfoncée d'une même statistique ont la même couleur.
 *
 * ⛔ **L'oracle est la formule de `CaseActive` recopiée ici, figée** (`ChipsetSections.tsx:496-497`
 * au HEAD `7e884e21`) : elle ne vit plus dans le code, et ce test dit que la rampe n'a pas bougé d'un
 * caractère en partant.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chipColorAt } from '@/lib/filterChipColor'
import { fondDuRang, rangsDuDegrade } from '../degradeDesStatistiques'

/** La formule de `CaseActive` avant la story, mot pour mot (`position` à partir de 1). */
function oracleCaseActive(position: number, total: number): string {
  const ratio = total <= 1 ? 0.5 : (position - 1) / (total - 1)
  const primaryPct = Math.round((1 - ratio) * 100)
  return `color-mix(in srgb, var(--color-primary) ${primaryPct}%, var(--color-accent))`
}

describe('rangsDuDegrade', () => {
  it('liste vide : carte vide', () => {
    expect(rangsDuDegrade([]).size).toBe(0)
  })

  it('l’index part de 0, dans l’ordre reçu ; le total est le nombre de clés', () => {
    const rangs = rangsDuDegrade(['a', 'b', 'c'])
    expect([...rangs]).toEqual([
      ['a', { index: 0, total: 3 }],
      ['b', { index: 1, total: 3 }],
      ['c', { index: 2, total: 3 }],
    ])
  })

  it('une clé répétée garde sa première place et ne compte qu’une fois', () => {
    const rangs = rangsDuDegrade(['a', 'b', 'a', 'c', 'b'])
    expect(rangs.get('a')).toEqual({ index: 0, total: 3 })
    expect(rangs.get('b')).toEqual({ index: 1, total: 3 })
    expect(rangs.get('c')).toEqual({ index: 2, total: 3 })
  })
})

describe('fondDuRang', () => {
  for (const n of [1, 2, 3, 5, 31]) {
    it(`${n} clé(s) : chaque position rend la chaîne de l’ancienne formule de CaseActive`, () => {
      const cles = Array.from({ length: n }, (_, i) => `k${i}`)
      const rangs = rangsDuDegrade(cles)
      cles.forEach((cle, i) => {
        expect(fondDuRang(rangs.get(cle))).toBe(oracleCaseActive(i + 1, n))
      })
    })
  }

  it('sans rang : le milieu du dégradé (`chipColorAt(0, 1)`)', () => {
    expect(fondDuRang(undefined)).toBe(chipColorAt(0, 1))
    expect(fondDuRang(undefined)).toBe(oracleCaseActive(1, 1))
  })

  it('module feuille : aucun import React, store ni composant', () => {
    const source = readFileSync(join(__dirname, '..', 'degradeDesStatistiques.ts'), 'utf8')
    const imports = [...source.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1])
    expect(imports).toEqual(['@/lib/filterChipColor'])
  })
})
