// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Verrou du découpage de commentaires partagé par les gardes statiques.
 *
 * ⚠️ Chaque cas ci-dessous est une silhouette **mesurée sur du code réel du dépôt** pendant la
 * revue adverse de `backlog-statuts-c3`, pas une hypothèse. Leur point commun : ils rendaient
 * un scan VIDE sur des régions entières, donc une garde VERTE par aveuglement. Un faux négatif
 * de garde statique ne fait aucun bruit — c'est la seule raison pour laquelle ces trous ont
 * vécu.
 */
import { describe, it, expect } from 'vitest'
import { stripComments } from '../stripComments'

/** Le motif interdit sert de traceur : s'il survit au découpage, la garde qui l'appelle le voit. */
const TRACEUR = 'web.observatoire_commune'
const voit = (src: string): boolean => stripComments(src).includes(TRACEUR)

describe('stripComments partagé — les commentaires partent, le code reste', () => {
  it('retire les commentaires de ligne et de bloc', () => {
    expect(voit(`// ${TRACEUR}`)).toBe(false)
    expect(voit(`/* ${TRACEUR} */`)).toBe(false)
    expect(voit(`/**\n * ${TRACEUR}\n */`)).toBe(false)
    expect(voit(`const q = '${TRACEUR}'`)).toBe(true)
    expect(voit(`const q = '${TRACEUR}' // note`)).toBe(true)
  })

  it('préserve la numérotation des lignes, y compris à travers un bloc multi-lignes', () => {
    const src = ['const a = 1', '/* bloc', ' * suite', ' */', `const q = '${TRACEUR}'`].join('\n')
    const strippe = stripComments(src).split('\n')
    expect(strippe).toHaveLength(5)
    expect(strippe[4]).toContain(TRACEUR)
    // Une garde qui rapporte `ligne: i + 1` doit désigner la bonne ligne, sinon elle accuse un innocent.
    expect(stripComments(src).split('\n').length).toBe(src.split('\n').length)
  })

  /**
   * ⚠️ LE cas qui justifie ce module. Sept découpages maison partageaient cet angle mort ;
   * celui du gardien d'INV-003 (graine) laissait échapper un hardcode `web.` sur 89 lignes
   * de `src/**`, dont 3 dans un fichier de production.
   */
  it('un marqueur de commentaire DANS une chaîne n’ouvre pas de commentaire', () => {
    const piege = [
      `const motif = 'le token /* ouvre un bloc'`,
      `const q = '${TRACEUR}'`,
      '/** docstring',
      ' * fin */',
    ].join('\n')
    expect(voit(piege)).toBe(true)
    // Symétrique : un `//` en littéral n'ampute pas la fin de sa ligne.
    expect(voit(`const s = 'a // ${TRACEUR}'`)).toBe(true)
  })

  it('distingue les FAMILLES de quotes (backtick dans une chaîne simple)', () => {
    // Silhouette verbatim de `lrSelectionSourceUnique.test.ts:133` — un comptage de parité
    // globale y voyait « hors chaîne » et ouvrait un bloc fantôme sur 39 lignes.
    const src = [
      "  it('ne trouve AUCUN `ORDER BY` dans `scripts/**` ni `src/**`', () => {",
      `    const q = '${TRACEUR}'`,
      '  })',
    ].join('\n')
    expect(voit(src)).toBe(true)
  })

  it('une apostrophe française ne fait pas basculer la lecture de sa ligne', () => {
    // Faux négatif : la parité basculait, le `//` passait pour un vrai commentaire.
    expect(voit(`const s = "aujourd'hui // ${TRACEUR}"`)).toBe(true)
    // Faux positif symétrique : le commentaire doit rester retiré malgré l'apostrophe.
    expect(voit(`const s = "l'état" // ${TRACEUR}`)).toBe(false)
    // JSX : l'apostrophe hors chaîne ne doit pas ouvrir de chaîne fantôme sur la suite.
    expect(voit([`<p>l'encart</p>`, `// ${TRACEUR}`].join('\n'))).toBe(false)
  })

  it('l’état de chaîne traverse le saut de ligne pour un template, et pour lui seul', () => {
    // Template : un `/*` écrit dedans n'est pas un commentaire.
    expect(voit(['const t = `', '  barème /* provisoire', '`', `const q = '${TRACEUR}'`].join('\n'))).toBe(true)
    // …et un `//` dedans n'en est pas un non plus.
    expect(voit(['const t = `', `  // ${TRACEUR}`, '`'].join('\n'))).toBe(true)
    // Quote simple : PAS de traversée — sinon une apostrophe orpheline avalerait le fichier.
    expect(voit([`const s = 'non fermée`, `// ${TRACEUR}`].join('\n'))).toBe(false)
  })

  it('une URL en littéral n’est pas prise pour un commentaire', () => {
    expect(voit(`const u = 'https://example.org' + '${TRACEUR}'`)).toBe(true)
  })

  /**
   * Contrôle ANTI-TAUTOLOGIE : sans lui, un `stripComments` qui rendrait `''` (ou la source
   * intacte) laisserait la moitié des assertions ci-dessus vertes par accident.
   */
  it('ne vide pas la source et ne la rend pas non plus intacte', () => {
    const src = `const a = 1 // ${TRACEUR}\nconst b = 2`
    const out = stripComments(src)
    expect(out).not.toBe(src)
    expect(out).toContain('const a = 1')
    expect(out).toContain('const b = 2')
  })
})
