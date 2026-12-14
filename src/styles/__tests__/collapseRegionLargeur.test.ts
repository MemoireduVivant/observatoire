// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * La région repliable des cards de sidebar (`.collapse-region`) borne sa colonne à la largeur
 * de son conteneur.
 *
 * ⚠️ **Pourquoi c'est muet.** Sans `grid-template-columns: minmax(0, 1fr)`, la colonne implicite
 * du grid prend le `min-content` de son contenu : un libellé en `truncate` y pèse sa largeur
 * entière. Sur l'accueil territoire, un type au libellé long (« Sites des Conservatoires
 * d'espaces naturels ») élargissait alors le corps de la card Territoires au-delà de la card,
 * et le chevron du sélecteur sortait du cadre. Aucun test vitest ne le voit (jsdom ne calcule
 * aucun layout) : ce test lit la règle dans `globals.css`, commentaires retirés.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** `globals.css` sans ses commentaires : une déclaration commentée ne compte pas. */
const CSS = readFileSync(join(__dirname, '..', 'globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** Toutes les règles dont un sélecteur vise `.collapse-region`, avec leur corps. */
function reglesCollapseRegion(): { selecteur: string; corps: string }[] {
  return [...CSS.matchAll(/([^{}]*\.collapse-region\b[^{}]*)\{([^}]*)\}/g)].map((m) => ({
    selecteur: m[1].trim(),
    corps: m[2],
  }))
}

describe('.collapse-region : largeur bornée', () => {
  it('la règle de base est un grid à colonne `minmax(0, 1fr)`', () => {
    const base = reglesCollapseRegion().find((r) => r.selecteur === '.collapse-region')
    if (!base) throw new Error('règle `.collapse-region { … }` absente de globals.css')
    expect(base.corps).toMatch(/display\s*:\s*grid\s*;/)
    expect(base.corps).toMatch(/grid-template-columns\s*:\s*minmax\(\s*0\s*,\s*1fr\s*\)\s*;?/)
  })

  it("aucune autre règle sur `.collapse-region` ne redéclare la colonne ni l'affichage", () => {
    const autres = reglesCollapseRegion().filter((r) => r.selecteur !== '.collapse-region')
    const fautives = autres
      .filter((r) => /(?:^|[;\s])(?:grid-template-columns|grid-template|display)\s*:/.test(r.corps))
      .map((r) => r.selecteur)
    expect(fautives).toEqual([])
  })
})
