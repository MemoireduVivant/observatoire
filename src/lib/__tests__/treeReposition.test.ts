// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { computeFocusFraming, type ReposNode } from '../treeReposition'

// Arbre : Vivant → {Animalia → {Mollusca → {Gastropoda → [O1, O2, O3]}}, Plantae}
const tree: ReposNode = {
  name: 'Vivant',
  children: [
    {
      name: 'Animalia',
      children: [
        {
          name: 'Mollusca',
          children: [{ name: 'Gastropoda', children: [{ name: 'O1' }, { name: 'O2' }, { name: 'O3' }] }],
        },
      ],
    },
    { name: 'Plantae' },
  ],
}

describe('treeReposition — computeFocusFraming', () => {
  it('cadre un nœud interne (Gastropoda) : point fini + boîte de l’éventail (h > 0)', () => {
    const f = computeFocusFraming(tree, ['Vivant', 'Animalia', 'Mollusca', 'Gastropoda'], 1000, 800, 100, 50)
    expect(f).not.toBeNull()
    expect(Number.isFinite(f!.cx)).toBe(true)
    expect(Number.isFinite(f!.cy)).toBe(true)
    // 3 ordres empilés → hauteur d'éventail > 0
    expect(f!.h).toBeGreaterThan(0)
    // largeur ≈ une colonne (Gastropoda → ordres)
    expect(f!.w).toBeGreaterThan(0)
  })

  it('cy du parent ≈ centre vertical de ses enfants (centrage Y symétrique)', () => {
    const f = computeFocusFraming(tree, ['Vivant', 'Animalia', 'Mollusca', 'Gastropoda'], 1000, 800, 100, 50)!
    // Gastropoda centré sur O1..O3 → cy proche du centre de la boîte verticale [minY, maxY]
    // (la boîte couvre les 3 ordres ; le centre = cy à mi-hauteur)
    // On vérifie au moins que cy est dans la plage projetée.
    expect(f.cy).toBeGreaterThanOrEqual(50)
    expect(f.cy).toBeLessThanOrEqual(850)
  })

  it('feuille ⇒ ancrage X + éventail (w/h) du parent, MAIS centrage Y sur la feuille elle-même', () => {
    const parent = computeFocusFraming(tree, ['Vivant', 'Animalia', 'Mollusca', 'Gastropoda'], 1000, 800, 100, 50)!
    const o1 = computeFocusFraming(tree, ['Vivant', 'Animalia', 'Mollusca', 'Gastropoda', 'O1'], 1000, 800, 100, 50)!
    const o3 = computeFocusFraming(tree, ['Vivant', 'Animalia', 'Mollusca', 'Gastropoda', 'O3'], 1000, 800, 100, 50)!
    // cx (colonne de lignée) et w/h (éventail des sœurs) restent ceux du parent, quelle que
    // soit la feuille focalisée.
    expect(o1.cx).toBeCloseTo(parent.cx, 5)
    expect(o3.cx).toBeCloseTo(parent.cx, 5)
    expect(o1.h).toBeCloseTo(parent.h, 5)
    expect(o1.w).toBeCloseTo(parent.w, 5)
    // cy vise la feuille RÉELLE : O1 et O3 (sœurs extrêmes) sont sur des Y distincts,
    // symétriques autour du centre de l'éventail parent.
    expect(o1.cy).not.toBeCloseTo(o3.cy, 1)
    expect((o1.cy + o3.cy) / 2).toBeCloseTo(parent.cy, 5)
  })

  it('feuille centrale (O2) ⇒ cy coïncide avec le centre de l’éventail parent (symétrie)', () => {
    // O2 = enfant du milieu → son Y égale celui du parent (le fix ne régresse pas le cas symétrique).
    const leaf = computeFocusFraming(tree, ['Vivant', 'Animalia', 'Mollusca', 'Gastropoda', 'O2'], 1000, 800, 100, 50)!
    const parent = computeFocusFraming(tree, ['Vivant', 'Animalia', 'Mollusca', 'Gastropoda'], 1000, 800, 100, 50)!
    expect(leaf.cy).toBeCloseTo(parent.cy, 5)
  })

  it('retourne null si le chemin ne se résout pas', () => {
    expect(computeFocusFraming(tree, ['Vivant', 'Fungi'], 1000, 800, 100, 50)).toBeNull()
    expect(computeFocusFraming(tree, [], 1000, 800, 100, 50)).toBeNull()
  })
})
