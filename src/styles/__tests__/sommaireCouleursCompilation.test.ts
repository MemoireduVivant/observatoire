// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Story backlog-sommaire-3a (AC3, AC4, AC10) : les jetons du sommaire sont émis par Tailwind parce
 * que les classes `.sommaire-*` de `globals.css` les lisent, et les proportions de leurs mélanges
 * sont celles du noyau.
 *
 * ⚠️ **Pourquoi c'est muet.** Tailwind 4 n'émet une variable de `@theme` que si une source la lit.
 * Aucun composant n'écrit `var(--color-toc-*)` : si les règles `.sommaire-*` disparaissaient ou
 * cessaient de lire les jetons, la feuille servie n'aurait plus de défaut, le sommaire repasserait
 * au noir hérité, et aucun test de rendu ne le verrait (jsdom ne lit pas la feuille). De même, un
 * pourcentage changé d'un seul côté (CSS ou `MELANGE_SOMMAIRE`) ferait mesurer au noyau une autre
 * surface que celle qui est peinte.
 *
 * ⛔ **Aucun utilitaire `*-toc-*`** : mesuré sur Tailwind 4.2.4, `bg-toc-accent/12` compile en
 * `var(--color-toc-accent)` PLEIN avant son `color-mix` sous `@supports` ; un navigateur sans
 * `color-mix` peindrait la ligne courante en aplat d'accent, texte posé dessus.
 *
 * Les déclarations et les règles sont EXTRAITES de `globals.css` (patron
 * `bordureChampsCompilation.test.ts`), jamais recopiées ici.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { compile } from 'tailwindcss'
import { COULEURS_INTERFACE, MELANGE_SOMMAIRE } from '@/lib/themeResolve'

/** Les jetons du sommaire, lignes de `COULEURS_INTERFACE` depuis la story 3b. */
const JETONS_SOMMAIRE = COULEURS_INTERFACE.filter((c) => c.variable.startsWith('--color-toc-'))

const RACINE = join(__dirname, '..', '..', '..')
const CSS_BRUT = readFileSync(join(__dirname, '..', 'globals.css'), 'utf8')
/** CSS n'a qu'une forme de commentaire ; `stripComments` (JS) lirait `//` d'une URL comme un commentaire. */
const CSS = CSS_BRUT.replace(/\/\*[\s\S]*?\*\//g, ' ')
const THEME_TAILWIND = readFileSync(join(RACINE, 'node_modules', 'tailwindcss', 'theme.css'), 'utf8')

/** Le bloc `@theme { … }` (commentaires retirés). */
function blocTheme(): string {
  const debut = CSS.indexOf('@theme {')
  return CSS.slice(debut, CSS.indexOf('\n}', debut))
}

/** La vraie déclaration d'un jeton dans `@theme`. */
function declarationJeton(variable: string): string {
  const m = new RegExp(`${variable}\\s*:\\s*([^;]+);`).exec(blocTheme())
  if (!m) throw new Error(`\`${variable}\` absent du bloc \`@theme\` de globals.css`)
  return `${variable}: ${m[1].trim()};`
}

/** Les règles les plus internes (sans accolade imbriquée) dont le sélecteur nomme une classe `.sommaire-`. */
function reglesSommaire(): { selecteur: string; corps: string }[] {
  return [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map((m) => ({ selecteur: m[1].trim(), corps: m[2] }))
    .filter((r) => /\.sommaire-/.test(r.selecteur))
}

/** Le corps de la règle dont le sélecteur est exactement `selecteur`. */
function corps(selecteur: string): string {
  const r = reglesSommaire().find((x) => x.selecteur === selecteur)
  if (!r) throw new Error(`règle \`${selecteur}\` absente de globals.css`)
  return r.corps
}

async function compiler(avecRegles: boolean): Promise<string> {
  const regles = avecRegles ? reglesSommaire().map((r) => `${r.selecteur} {${r.corps}}`).join('\n') : ''
  const entree = [
    '@layer theme, base, components, utilities;',
    '@import "tailwindcss/theme.css" layer(theme);',
    `@theme { ${JETONS_SOMMAIRE.map((j) => declarationJeton(j.variable)).join(' ')} }`,
    `@layer components { ${regles} }`,
    '@tailwind utilities;',
  ].join('\n')
  const compilateur = await compile(entree, {
    base: RACINE,
    loadStylesheet: async (id, base) => ({ path: id, base, content: THEME_TAILWIND }),
  })
  return compilateur.build([])
}

/** Les `.ts` et `.tsx` de `src/`, hors tests. */
function fichiersSource(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name)
    if (e.isDirectory()) return e.name === '__tests__' || e.name === 'node_modules' ? [] : fichiersSource(chemin)
    return /\.tsx?$/.test(e.name) && !e.name.includes('.test.') ? [chemin] : []
  })
}

const UTILITAIRE_TOC =
  /(?<![\w-])(?:bg|text|border(?:-[trblxy])?|ring|outline|fill|stroke|from|via|to|shadow|decoration)-toc-[\w/-]*/g

describe('AC3 : les jetons du sommaire sont émis par les seules règles `.sommaire-*`', () => {
  it('anti-vide : les règles `.sommaire-*` existent dans globals.css, et les deux jetons dans la table', () => {
    expect(reglesSommaire().length).toBeGreaterThanOrEqual(8)
    expect(JETONS_SOMMAIRE.map((j) => j.variable)).toEqual(['--color-toc-text', '--color-toc-accent'])
  })

  it('avec les vraies règles, les deux jetons sont émis avec leur défaut `var(suit)`', async () => {
    const css = await compiler(true)
    for (const j of JETONS_SOMMAIRE) expect(css, j.variable).toContain(`${j.variable}: ${j.defaut};`)
  })

  it('TÉMOIN : sans les règles, aucun des deux n’est émis', async () => {
    const css = await compiler(false)
    for (const j of JETONS_SOMMAIRE) expect(css, j.variable).not.toContain(`${j.variable}:`)
  })

  it('aucun utilitaire `*-toc-*` n’est écrit dans `src/` (repli opaque des navigateurs sans `color-mix`)', () => {
    const coupables = fichiersSource(join(RACINE, 'src')).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(UTILITAIRE_TOC)].map((m) => `${f}: ${m[0]}`),
    )
    expect(coupables).toEqual([])
  })

  it('anti-tautologie : le détecteur voit un utilitaire `*-toc-*`, pas un identifiant voisin', () => {
    const vus = (s: string) => [...s.matchAll(UTILITAIRE_TOC)].map((m) => m[0])
    expect(vus('className="bg-toc-accent/12 hover:text-toc-text"')).toEqual(['bg-toc-accent/12', 'text-toc-text'])
    expect(vus('data-testid="section-toc-trigger"')).toEqual([])
  })
})

describe('AC4 : une seule source des proportions, `MELANGE_SOMMAIRE`', () => {
  it('`.sidebar-overlay-solid` mêle accent et primaire au blanc aux proportions de `panneau`', () => {
    const m = /\.sidebar-overlay-solid\s*\{([^}]*)\}/.exec(CSS)
    expect(m, '.sidebar-overlay-solid absente').not.toBeNull()
    const { accent, primaire } = MELANGE_SOMMAIRE.panneau
    expect(m![1]).toContain(`var(--color-accent) ${accent}%, white`)
    expect(m![1]).toContain(`var(--color-primary) ${primaire}%, white`)
  })

  it('chaque mélange de l’accent du sommaire vaut une proportion de `sommaire`, chacune utilisée, aucune autre', () => {
    const proportions = reglesSommaire().flatMap((r) =>
      // Story backlog-sommaire-13a (AC6) : la pilule lit l'accent par sa propriété locale, qui vaut
      // l'accent du sommaire hors de la page (`var(--pilule-accent, var(--color-toc-accent))`).
      [...r.corps.matchAll(/color-mix\(\s*in srgb,\s*var\((?:--pilule-accent,\s*var\()?--color-toc-accent\)\)?\s+(\d+)%,\s*transparent\s*\)/g)].map((m) => Number(m[1])),
    )
    const tousLesMelanges = reglesSommaire().flatMap((r) => [...r.corps.matchAll(/color-mix\(/g)])
    expect(proportions.length, 'un `color-mix` du sommaire n’a pas la forme `in srgb, var(--color-toc-accent) N%, transparent`').toBe(
      tousLesMelanges.length,
    )
    const attendues = Object.values(MELANGE_SOMMAIRE.sommaire)
    for (const p of proportions) expect(attendues, `${p} % n’est pas une proportion de MELANGE_SOMMAIRE.sommaire`).toContain(p)
    for (const p of attendues) expect(proportions, `${p} % n’est utilisée par aucune règle`).toContain(p)
  })
})

describe('AC7, AC8, AC10 : états et anneau de focus, en règles nommées', () => {
  it('l’anneau de focus est à l’accent du sommaire sur les trois éléments interactifs (jamais le noir hérité)', () => {
    // La pilule de la story backlog-sommaire-12 en est le quatrième (AC18 : aucun anneau noir sur une pilule).
    for (const s of ['.sommaire-declencheur', '.sommaire-fermer', '.sommaire-entree', '.sommaire-pilule']) {
      // La pilule passe par sa propriété locale (story backlog-sommaire-13a, AC6), repli sur l'accent du sommaire.
      expect(corps(s), s).toMatch(/outline-color:\s*var\((?:--pilule-accent,\s*var\()?--color-toc-accent\)/)
    }
  })

  it('les survols sont écrits sous `@media (hover: hover)` (un `:hover` brut colle au tap tactile)', () => {
    const survols = reglesSommaire().filter((r) => /:hover/.test(r.selecteur))
    expect(survols.length).toBeGreaterThanOrEqual(2)
    for (const r of survols) {
      const avant = CSS.slice(0, CSS.indexOf(`${r.selecteur} {`))
      const media = avant.lastIndexOf('@media (hover: hover)')
      const fermeture = avant.lastIndexOf('}')
      expect(media, `${r.selecteur} hors @media (hover: hover)`).toBeGreaterThan(fermeture)
    }
  })

  it('le survol d’une entrée est réservé aux entrées actives non courantes', () => {
    const survol = reglesSommaire().find((r) => /\.sommaire-entree.*:hover/.test(r.selecteur))
    expect(survol?.selecteur).toBe('.sommaire-entree:not([aria-disabled="true"]):not([aria-current="true"]):hover')
  })

  it('seule la ligne courante porte la barre, peinte par `--sommaire-barre` (défaut : l’accent du sommaire)', () => {
    const barres = reglesSommaire().filter((r) => /--sommaire-barre/.test(r.corps))
    expect(barres.map((r) => r.selecteur)).toEqual(['.sommaire-entree[aria-current="true"]::before'])
    expect(barres[0].corps).toMatch(/var\(--sommaire-barre,\s*var\(--color-toc-accent\)\)/)
    expect(barres[0].corps).toMatch(/position:\s*absolute/)
    expect(barres[0].corps).toMatch(/width:\s*3px/)
    // Jamais une bordure, qui pousserait le libellé.
    expect(reglesSommaire().every((r) => !/border-left/.test(r.corps))).toBe(true)
  })
})
