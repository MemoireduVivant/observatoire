// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Story backlog-cliquables-1 (AC1, AC2, AC3, AC6) : la main sur tout ce qui se clique vient d'UNE
 * règle de `globals.css`, en couche `base`, et rien hors couche ne l'écrase.
 *
 * ⚠️ **Pourquoi c'est muet.** Tailwind 4 a retiré du preflight le `cursor: pointer` des boutons : si
 * la règle disparaissait, ou glissait hors de `@layer base`, aucun test de rendu ne le verrait (jsdom
 * ne lit pas la feuille). Hors couche, elle battrait les utilitaires : la poignée `cursor-grab` de
 * l'admin et l'entrée `cursor-default` du sommaire passeraient en main, sans un rouge.
 *
 * La règle est EXTRAITE de `globals.css` (patron `sommaireCouleursCompilation.test.ts`), jamais
 * recopiée ici. La liste attendue vit dans `curseurSocle.ts`, partagée avec la spec navigateur
 * `e2e/curseur-socle-cliquables-1.spec.ts`, qui prouve que la règle mord dans Chromium.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { compile } from 'tailwindcss'
import { optimize } from '@tailwindcss/node'
import { SELECTEURS_SOCLE, PSEUDO_FICHIER } from './curseurSocle'

const RACINE = join(__dirname, '..', '..', '..')
const CSS_BRUT = readFileSync(join(__dirname, '..', 'globals.css'), 'utf8')
/** CSS n'a qu'une forme de commentaire ; `stripComments` (JS) lirait `//` d'une URL comme un commentaire. */
const CSS = CSS_BRUT.replace(/\/\*[\s\S]*?\*\//g, ' ')

/** L'indice de l'accolade (ou de la parenthèse) qui ferme celle ouverte en `ouverture`. */
function fermeture(texte: string, ouverture: number): number {
  const [o, f] = texte[ouverture] === '(' ? ['(', ')'] : ['{', '}']
  let profondeur = 0
  for (let i = ouverture; i < texte.length; i++) {
    if (texte[i] === o) profondeur++
    else if (texte[i] === f && --profondeur === 0) return i
  }
  throw new Error(`\`${o}\` ouverte en ${ouverture} jamais fermée`)
}

/** Les blocs `@layer <nom> { … }` (contenu seul), dans l'ordre du fichier. */
function blocsCouche(css: string, nom: string): string[] {
  return [...css.matchAll(new RegExp(`@layer\\s+${nom}\\s*\\{`, 'g'))].map((m) => {
    const ouverture = m.index! + m[0].length - 1
    return css.slice(ouverture + 1, fermeture(css, ouverture))
  })
}

/** La feuille privée de tous ses blocs `@layer … { … }` : ce qui reste est hors couche. */
function horsCouche(css: string): string {
  let reste = css
  for (let m = /@layer\s+[\w-]+\s*\{/.exec(reste); m; m = /@layer\s+[\w-]+\s*\{/.exec(reste)) {
    const ouverture = m.index + m[0].length - 1
    reste = reste.slice(0, m.index) + reste.slice(fermeture(reste, ouverture) + 1)
  }
  return reste
}

/** Les déclarations `cursor` d'un texte CSS (jamais un `--cursor-…` ni un `-webkit-…` voisin). */
function declarationsCurseur(css: string): string[] {
  return [...css.matchAll(/(?<![\w-])cursor\s*:\s*([^;}]+)/g)].map((m) => m[0].trim())
}

/** Les règles les plus internes (sans accolade imbriquée) d'un texte CSS. */
function regles(css: string): { selecteur: string; corps: string }[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selecteur: m[1].trim(), corps: m[2] }))
}

/** Les arguments de premier niveau d'un `:where(…)` qui ouvre en `debut` (virgules hors parenthèses). */
function argumentsWhere(selecteur: string, debut: number): string[] {
  const ouverture = selecteur.indexOf('(', debut)
  const interieur = selecteur.slice(ouverture + 1, fermeture(selecteur, ouverture))
  const args: string[] = []
  let profondeur = 0
  let courant = ''
  for (const c of interieur) {
    if (c === ',' && profondeur === 0) {
      args.push(courant)
      courant = ''
      continue
    }
    if (c === '(') profondeur++
    if (c === ')') profondeur--
    courant += c
  }
  args.push(courant)
  return args.map((a) => a.replace(/\s+/g, ' ').trim())
}

/**
 * Les quatre règles du socle, extraites des blocs `@layer base`, dans l'ordre du fichier ; échoue
 * bruyamment si l'une manque. Le bouton de fichier a ses deux règles à part : un pseudo-élément dans
 * une liste l'invaliderait tout entière là où il est inconnu (Lightning CSS les sépare de lui-même).
 */
function socle(css: string) {
  const base = regles(blocsCouche(css, 'base').join('\n'))
  const curseur = (r: { corps: string }, valeur: string) => new RegExp(`cursor\\s*:\\s*${valeur}`).test(r.corps)
  const main = base.find((r) => curseur(r, 'pointer') && r.selecteur.startsWith(':where('))
  const fichier = base.find((r) => curseur(r, 'pointer') && r.selecteur === PSEUDO_FICHIER.selecteur)
  const fichierDesactive = base.find((r) => curseur(r, 'not-allowed') && r.selecteur.endsWith(PSEUDO_FICHIER.selecteur))
  const desactive = base.find((r) => curseur(r, 'not-allowed') && /^:where\(\s*button/.test(r.selecteur))
  if (!main || !fichier || !fichierDesactive || !desactive) {
    throw new Error('règle du socle du curseur absente de `@layer base` dans globals.css')
  }
  return { base, main, fichier, fichierDesactive, desactive, toutes: [main, fichier, fichierDesactive, desactive] }
}

const ATTENDUS = SELECTEURS_SOCLE.filter((s) => s !== PSEUDO_FICHIER.selecteur)
/** Espaces réduits, et retirés au bord intérieur des parenthèses (Lightning CSS les retire). */
const normalise = (s: string) => s.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').trim()
/** Ce qui suit le premier `:where(…)` d'un sélecteur. */
const suite = (selecteur: string) => normalise(selecteur.slice(fermeture(selecteur, selecteur.indexOf('(')) + 1))

describe('AC1, AC2 : la règle du socle, en couche base', () => {
  it('anti-vide : la liste partagée nomme les contrôles natifs et les dix rôles', () => {
    expect(ATTENDUS).toContain('button')
    expect(ATTENDUS.filter((s) => s.startsWith('[role='))).toHaveLength(10)
    expect(SELECTEURS_SOCLE).toContain('::file-selector-button')
  })

  it('la main : chaque sélecteur de la liste, hors désactivé, et rien d’autre', () => {
    const { main } = socle(CSS)
    expect(argumentsWhere(main.selecteur, 0).sort()).toEqual([...ATTENDUS].map(normalise).sort())
    expect(suite(main.selecteur)).toBe(':where(:not(:disabled, [aria-disabled="true"]))')
  })

  it('le désactivé : la même liste en `:disabled` ou `aria-disabled`, le label d’une case désactivée, le bouton de fichier', () => {
    const { desactive, fichierDesactive } = socle(CSS)
    // Deux sélecteurs dans la règle : la liste désactivée, puis le label d'une case désactivée.
    const [liste, label, ...reste] = argumentsWhere(`:where(${desactive.selecteur})`, 0)
    expect(reste).toEqual([])
    expect(argumentsWhere(liste, 0).sort()).toEqual([...ATTENDUS].map(normalise).sort())
    expect(suite(liste)).toBe(':where(:disabled, [aria-disabled="true"])')
    expect(label).toBe(':where(label:has(input:is([type="checkbox"], [type="radio"]):disabled))')
    expect(fichierDesactive.selecteur).toBe(':where(input:disabled)::file-selector-button')
  })

  it('chaque désactivé vient après sa main (spécificité nulle ou égale : l’ordre tranche)', () => {
    const { base, main, fichier, fichierDesactive, desactive } = socle(CSS)
    expect(base.indexOf(desactive)).toBeGreaterThan(base.indexOf(main))
    expect(base.indexOf(fichierDesactive)).toBeGreaterThan(base.indexOf(fichier))
  })
})

describe('AC3 : rien hors couche ne pose un curseur', () => {
  it('aucune déclaration `cursor` hors `@layer` dans globals.css', () => {
    expect(declarationsCurseur(horsCouche(CSS))).toEqual([])
  })

  it('anti-tautologie : le détecteur mord sur une déclaration hors couche, ignore celles des couches', () => {
    const fautif = '@layer base { button { cursor: pointer; } } @media (hover: hover) { .x { cursor: grab; } } .y { --cursor-z: 1; }'
    expect(declarationsCurseur(horsCouche(fautif))).toEqual(['cursor: grab'])
    expect(declarationsCurseur(horsCouche('@layer components { .a { cursor: pointer } }'))).toEqual([])
  })

  it('anti-tautologie : l’extraction échoue bruyamment si la règle disparaît ou sort de la couche base', () => {
    const { main } = socle(CSS)
    const compacte = CSS.replace(/\s*\{/g, '{')
    expect(() => socle(compacte.replace(`${main.selecteur}{${main.corps}}`, ''))).toThrow(/absente/)
    const horsBase = `@layer base { html { height: 100%; } } ${main.selecteur} {${main.corps}}`
    expect(() => socle(horsBase)).toThrow(/absente/)
  })
})

describe('AC6 : la feuille compilée sort la règle dans la couche base, sous les utilitaires', () => {
  async function compiler(): Promise<string> {
    const entree = [
      '@layer theme, base, components, utilities;',
      `@layer base { ${socle(CSS).toutes.map((r) => `${r.selecteur} {${r.corps}}`).join('\n')} }`,
      '@layer utilities { @tailwind utilities; }',
    ].join('\n')
    const compilateur = await compile(entree, { base: RACINE })
    // `optimize` : la passe Lightning CSS de `@tailwindcss/postcss`, celle de la feuille servie.
    return optimize(compilateur.build(['cursor-grab', 'cursor-default'])).code
  }

  it('chaque sélecteur survit à la compilation, dans `@layer base` ; les utilitaires restent dans `utilities`', async () => {
    const css = await compiler()
    // Lightning CSS scinde la déclaration d'ordre des couches ; l'ordre, lui, reste : base avant utilities.
    expect(css.search(/@layer\s+base\s*\{/)).toBeGreaterThan(-1)
    expect(css.search(/@layer\s+base\s*\{/)).toBeLessThan(css.search(/@layer\s+utilities\s*\{/))
    const [base] = blocsCouche(css, 'base')
    // Rien de réécrit ni de fusionné : les quatre règles, dans le même ordre, avec les mêmes sélecteurs.
    expect(regles(base).map((r) => normalise(r.selecteur))).toEqual(socle(CSS).toutes.map((r) => normalise(r.selecteur)))
    const sortie = normalise(base)
    for (const s of SELECTEURS_SOCLE) expect(sortie, s).toContain(normalise(s))
    expect(declarationsCurseur(base)).toEqual([
      'cursor: pointer',
      'cursor: pointer',
      'cursor: not-allowed',
      'cursor: not-allowed',
    ])
    const [utilitaires] = blocsCouche(css, 'utilities')
    expect(normalise(utilitaires)).toContain('.cursor-grab { cursor: grab; }')
    expect(normalise(utilitaires)).toContain('.cursor-default { cursor: default; }')
  })
})
