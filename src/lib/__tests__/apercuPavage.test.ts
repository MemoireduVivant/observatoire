// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-26-epaisseur-contours-accueil`, AC9 : le pavage dense de l'aperçu « De loin ».
 */
import { describe, it, expect } from 'vitest'
import { pavageDense } from '../apercuPavage'

const sommets = (d: string) =>
  d
    .replace(/[MZ]/g, '')
    .split('L')
    .map((p) => p.trim().split(',').map(Number) as [number, number])

describe('pavageDense', () => {
  const cellules = pavageDense(9, 5, 204, 128)

  it('au moins 20 polygones, un par cellule de la grille', () => {
    expect(cellules.length).toBe(45)
    expect(cellules.length).toBeGreaterThanOrEqual(20)
  })

  it('déterministe : deux appels rendent le même pavage', () => {
    expect(pavageDense(9, 5, 204, 128)).toEqual(cellules)
  })

  it('chaque cellule est un quadrilatère tenu dans le cadre', () => {
    for (const c of cellules) {
      const pts = sommets(c.d)
      expect(pts).toHaveLength(4)
      for (const [x, y] of pts) {
        expect(x).toBeGreaterThanOrEqual(0)
        expect(x).toBeLessThanOrEqual(204)
        expect(y).toBeGreaterThanOrEqual(0)
        expect(y).toBeLessThanOrEqual(128)
      }
    }
  })

  it('irrégulier : les sommets intérieurs ne sont pas sur la grille (pas un damier)', () => {
    // Coin bas droit de la première cellule = sommet intérieur (1, 1).
    const [x, y] = sommets(cellules[0].d)[2]
    expect([x, y]).not.toEqual([204 / 9, 128 / 5].map((v) => Math.round(v * 10) / 10))
  })

  it('sans trou : deux cellules voisines partagent leur arête', () => {
    const a = sommets(cellules[0].d)
    const b = sommets(cellules[1].d)
    // Arête droite de la cellule 0 = arête gauche de la cellule 1.
    expect(a[1]).toEqual(b[0])
    expect(a[2]).toEqual(b[3])
  })

  it('niveaux dans [0, 1], le coin haut gauche à 0, et le champ va du clair au foncé', () => {
    for (const c of cellules) {
      expect(c.niveau).toBeGreaterThanOrEqual(0)
      expect(c.niveau).toBeLessThanOrEqual(1)
    }
    expect(cellules[0].niveau).toBe(0)
    const moyenne = (cs: typeof cellules) => cs.reduce((s, c) => s + c.niveau, 0) / cs.length
    expect(moyenne(cellules.slice(0, 9))).toBeLessThan(moyenne(cellules.slice(-9)))
  })
})
