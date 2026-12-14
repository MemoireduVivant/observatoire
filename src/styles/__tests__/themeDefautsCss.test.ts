// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de parité — story `backlog-admin-07-theme-anatomie` (AC6) : chaque variable qu'émet le
 * noyau du thème a un défaut CSS, ÉGAL à celui du noyau.
 *
 * ⚠️ **Pourquoi c'est muet.** `layout.tsx` pose les variables inline sur `<html>` ; tout rendu
 * qui ne passe pas par lui (une capture, un test de rendu, un futur gabarit racine) ne voit que la
 * feuille. Une variable sans défaut y vaut « rien » : couleur
 * transparente, aucune erreur. Un défaut CSS différent de celui du noyau donne une autre couleur
 * hors layout que dans le site, tout aussi silencieusement.
 *
 * Emplacement (tranché le 2026-10-02) : le bloc `:root` de `@layer utilities`, où une
 * entrée ne génère aucun utilitaire Tailwind. Les jetons que le noyau n'émet pas (couleurs
 * d'interface, stories 18 à 20 et 34 ; jetons du sommaire, story backlog-sommaire-3a) vont dans
 * `@theme` : seconde partie du fichier.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  COULEURS_INTERFACE,
  resolveTheme,
  resolveThemeVars,
  VARIABLES_EMISES,
  VARIABLES_ENCRES,
  VARIABLES_ENCRES_SITE,
} from '@/lib/themeResolve'
import { oklchToHex } from '@/utils/oklch'

const CSS = readFileSync(join(__dirname, '..', 'globals.css'), 'utf8')

/** Le premier bloc `:root { … }` qui suit `@layer utilities {`. */
function blocRootUtilities(css: string): string {
  const debutCouche = css.indexOf('@layer utilities {')
  if (debutCouche < 0) throw new Error('`@layer utilities` introuvable dans globals.css')
  const debut = css.indexOf(':root {', debutCouche)
  const fin = css.indexOf('}', debut)
  if (debut < 0 || fin < 0) throw new Error('bloc `:root` introuvable dans `@layer utilities`')
  return css.slice(debut, fin)
}

function defautCss(bloc: string, variable: string): string | undefined {
  const echappe = variable.replace(/[-]/g, '\\-')
  const m = new RegExp(`(?:^|[\\s;{])${echappe}\\s*:\\s*([^;]+);`).exec(bloc)
  return m?.[1].trim().toLowerCase()
}

describe('AC6 — défauts CSS des variables du thème', () => {
  const bloc = blocRootUtilities(CSS)
  const duNoyau = resolveThemeVars(resolveTheme(undefined))

  it.each([...VARIABLES_EMISES])('%s a un défaut dans `:root`, égal à celui du noyau', (variable) => {
    expect(defautCss(bloc, variable), `${variable} sans défaut CSS`).toBeDefined()
    expect(defautCss(bloc, variable)).toBe(duNoyau[variable].toLowerCase())
  })

  it('les quatre encres de la story 08 sont couvertes (émises, donc dans la boucle ci-dessus)', () => {
    expect(VARIABLES_ENCRES).toHaveLength(5)
    for (const v of VARIABLES_ENCRES) expect(VARIABLES_EMISES).toContain(v)
    expect(defautCss(bloc, '--color-accent-ink')).toBe('#a46225')
  })

  it('les trois encres du site (story 24) sont couvertes, chacune égale à sa couleur brute', () => {
    expect(VARIABLES_ENCRES_SITE).toHaveLength(3)
    for (const v of VARIABLES_ENCRES_SITE) expect(VARIABLES_EMISES).toContain(v)
    expect(defautCss(bloc, '--color-accent-ink-site')).toBe(defautCss(bloc, '--color-accent'))
    expect(defautCss(bloc, '--color-primary-ink-site')).toBe(defautCss(bloc, '--color-primary'))
    expect(defautCss(bloc, '--color-icon-ink-site')).toBe(defautCss(bloc, '--color-icon'))
  })

  it('aucune variable émise n’est déclarée dans `@theme` (elle y générerait un utilitaire Tailwind)', () => {
    const theme = blocTheme(CSS)
    for (const variable of VARIABLES_EMISES) {
      expect(defautCss(theme, variable), `${variable} dans @theme`).toBeUndefined()
    }
  })
})

/** Le bloc `@theme { … }`. */
function blocTheme(css: string): string {
  const debut = css.indexOf('@theme {')
  const fin = css.indexOf('\n}', debut)
  if (debut < 0 || fin < 0) throw new Error('bloc `@theme` introuvable dans globals.css')
  return css.slice(debut, fin)
}

/**
 * Couleurs d'interface (lot des stories 20, 18, 19) : le noyau ne les émet que si l'admin les a
 * réglées. Hors réglage, la page n'a que le défaut CSS : une variable sans défaut y vaudrait
 * « rien » (fond transparent, libellé blanc sur le fond de page), un défaut différent de la table
 * donnerait une autre couleur que celle que l'aperçu de l'admin annonce.
 */
/**
 * Story backlog-sommaire-3b (AC1) : les jetons du sommaire sont des couleurs d'interface comme les
 * autres (la table sœur de la 3a a disparu). La conversion `oklch` de `defautHex` ne vaut que pour
 * un défaut tiré de la palette Tailwind (`suit: null`) ; un défaut qui suit une encre se vérifie
 * contre la sortie du noyau.
 */
const JETONS_NON_EMIS = COULEURS_INTERFACE

describe('Couleurs d’interface, sommaire compris : défaut dans `@theme`, égal à la table du noyau', () => {
  it('anti-vide : la table porte les couleurs du lot (stories 20, 18, 19), le texte secondaire (story 34) et le sommaire (3a, 3b)', () => {
    expect(JETONS_NON_EMIS.map((c) => c.variable)).toEqual(
      expect.arrayContaining([
        '--color-stat-inactive',
        '--color-spinner',
        '--color-field-border',
        '--color-muted-text',
        '--color-toc-text',
        '--color-toc-accent',
      ]),
    )
  })

  it.each(JETONS_NON_EMIS.map((c) => [c.variable, c.defaut]))('%s vaut %s dans `@theme`', (variable, defaut) => {
    expect(defautCss(blocTheme(CSS), variable), `${variable} sans défaut dans @theme`).toBe(defaut.toLowerCase())
  })

  it.each(JETONS_NON_EMIS.map((c) => [c.variable]))('%s n’est pas redéclarée dans `:root`', (variable) => {
    expect(defautCss(blocRootUtilities(CSS), variable)).toBeUndefined()
  })

  /**
   * ⚠️ Tailwind 4 n'émet une variable de `@theme` que si une source la lit (mesuré le 2026-10-04
   * sur 4.2.4). Une variable construite par concaténation (`var(--color-${nom})`) disparaîtrait de
   * la feuille servie : défaut perdu, fond transparent, alors que les tests de rendu, qui lisent le
   * style en ligne, resteraient verts. Lire en clair, c'est écrire `var(--color-x)` ou l'utilitaire
   * qu'en tire Tailwind (`border-spinner`, story 18 ; `border-field-border/50`, story 19).
   */
  it.each(JETONS_NON_EMIS.map((c) => [c.variable]))('%s est lue en clair par un composant de `src/` ou une règle de `globals.css`', (variable) => {
    const lecteurs = fichiersSource(join(__dirname, '..', '..')).filter((f) => litEnClair(readFileSync(f, 'utf8'), variable))
    expect(
      lecteurs.length + (litEnClairCss(CSS, variable) ? 1 : 0),
      `aucun composant n’écrit var(${variable}) ni son utilitaire en clair, aucune règle CSS ne le lit`,
    ).toBeGreaterThan(0)
  })

  it('anti-tautologie (3a) : une règle CSS hors `@theme` est une lecture ; un commentaire ou une déclaration de `@theme` ne l’est pas', () => {
    expect(litEnClairCss('@theme {\n  --color-toc-text: #000;\n}\n.sommaire-entree { color: var(--color-toc-text); }', '--color-toc-text')).toBe(true)
    expect(litEnClairCss('@theme {\n  --color-toc-text: #000;\n}\n/* .x { color: var(--color-toc-text); } */', '--color-toc-text')).toBe(false)
    expect(litEnClairCss('@theme {\n  --color-toc-text: #000;\n  --color-x: var(--color-toc-text);\n}\n', '--color-toc-text')).toBe(false)
  })

  it('anti-tautologie : la lecture en clair refuse une concaténation et un nom voisin', () => {
    expect(litEnClair('className="h-8 border-b-2 border-spinner"', '--color-spinner')).toBe(true)
    expect(litEnClair("style={{ color: 'var(--color-spinner)' }}", '--color-spinner')).toBe(true)
    expect(litEnClair('className="border-field-border/50"', '--color-field-border')).toBe(true)
    expect(litEnClair('`border-${nom}`', '--color-spinner')).toBe(false)
    expect(litEnClair('`var(--color-${nom})`', '--color-spinner')).toBe(false)
    expect(litEnClair('className="border-spinner-lent"', '--color-spinner')).toBe(false)
  })

  /**
   * Un défaut qui n'est pas un hex (`var(--color-amber-600)`, story 18) ne s'affiche pas dans
   * `<input type="color">` : le sélecteur part de `defautHex`. S'il ne suivait pas l'ambre de la
   * version de Tailwind installée, l'admin verrait une autre couleur que celle des roues servies.
   */
  it.each(JETONS_NON_EMIS.filter((c) => c.suit === null && c.defaut.startsWith('var(')).map((c) => [c.variable, c.defaut, c.defautHex]))(
    '%s : `defautHex` est la conversion de %s dans `tailwindcss/theme.css`',
    (_variable, defaut, defautHex) => {
      const nom = /^var\((--color-[a-z0-9-]+)\)$/.exec(defaut)?.[1]
      expect(nom, defaut).toBeDefined()
      const m = new RegExp(`${nom}:\\s*oklch\\(([\\d.]+)%\\s+([\\d.]+)\\s+([\\d.]+)\\)`).exec(THEME_TAILWIND)
      expect(m, `${nom} introuvable dans tailwindcss/theme.css`).not.toBeNull()
      const [, l, c, h] = m!.map(Number)
      expect(oklchToHex(l / 100, c, h)).toBe(defautHex)
    },
  )

  it.each(JETONS_NON_EMIS.filter((c) => c.suit !== null).map((c) => [c.variable, c.suit, c.defautHex]))(
    '%s : `defautHex` est la sortie du noyau pour %s sur le thème par défaut',
    (_variable, suit, defautHex) => {
      expect(resolveThemeVars(resolveTheme(undefined))[suit as (typeof VARIABLES_EMISES)[number]]).toBe(defautHex)
    },
  )

  it('le noyau ne les émet pas sur le défaut (le défaut CSS s’applique)', () => {
    const duNoyau = Object.keys(resolveThemeVars(resolveTheme(undefined)))
    for (const c of JETONS_NON_EMIS) expect(duNoyau).not.toContain(c.variable)
  })

  it('la table sœur `JETONS_SOMMAIRE` a disparu du noyau (story 3b)', async () => {
    expect(Object.keys(await import('@/lib/themeResolve'))).not.toContain('JETONS_SOMMAIRE')
  })
})

const THEME_TAILWIND = readFileSync(join(__dirname, '..', '..', '..', 'node_modules', 'tailwindcss', 'theme.css'), 'utf8')

/** `var(--color-x)` écrit tel quel, ou un utilitaire Tailwind de couleur tiré du jeton (alpha permis). */
function litEnClair(source: string, variable: string): boolean {
  if (source.includes(`var(${variable})`)) return true
  const nom = variable.replace(/^--color-/, '')
  return new RegExp(`(?<![\\w-])(?:border(?:-[trblxy])?|bg|text|ring|outline|fill|stroke)-${nom}(?![\\w-])`).test(source)
}

/**
 * Une règle de `globals.css` qui écrit `var(<variable>)` : commentaires retirés, bloc `@theme` exclu
 * (une déclaration de jeton n'est pas une lecture). Story backlog-sommaire-3a : les jetons du
 * sommaire ne sont lus que par les classes `.sommaire-*`, aucun composant ne les écrit.
 */
function litEnClairCss(css: string, variable: string): boolean {
  const sansCommentaires = css.replace(/\/\*[\s\S]*?\*\//g, ' ')
  const debut = sansCommentaires.indexOf('@theme {')
  const horsTheme = debut < 0 ? sansCommentaires : sansCommentaires.slice(0, debut) + sansCommentaires.slice(sansCommentaires.indexOf('\n}', debut) + 2)
  return horsTheme.includes(`var(${variable})`)
}

/** Les `.tsx` de `src/`, hors tests. */
function fichiersSource(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name)
    if (e.isDirectory()) return e.name === '__tests__' || e.name === 'node_modules' ? [] : fichiersSource(chemin)
    return e.name.endsWith('.tsx') && !e.name.includes('.test.') ? [chemin] : []
  })
}
