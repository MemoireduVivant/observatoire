// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Story backlog-admin-19 (AC4) : les classes `border-field-border/NN` compilent comme les
 * `border-amber-200/NN` qu'elles remplacent, au nom de variable près.
 *
 * ⚠️ **Pourquoi c'est muet.** Un contour de champ dont l'alpha a sauté (`/50` perdu) devient opaque,
 * un jeton dont le défaut a dérivé change la couleur de tous les champs : rien ne casse, aucun test
 * de rendu ne le voit (jsdom ne lit pas la feuille). Ce test compile avec le Tailwind du projet,
 * comme la sonde de la story, et lit le défaut du jeton dans `globals.css`.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { compile } from 'tailwindcss'

const RACINE = join(__dirname, '..', '..', '..')
const CSS = readFileSync(join(__dirname, '..', 'globals.css'), 'utf8')
const THEME_TAILWIND = readFileSync(join(RACINE, 'node_modules', 'tailwindcss', 'theme.css'), 'utf8')

/** La déclaration du jeton dans le bloc `@theme` de `globals.css`. */
function declarationJeton(): string {
  const debut = CSS.indexOf('@theme {')
  const bloc = CSS.slice(debut, CSS.indexOf('\n}', debut))
  const m = /--color-field-border\s*:\s*([^;]+);/.exec(bloc)
  if (!m) throw new Error('`--color-field-border` absent du bloc `@theme` de globals.css')
  return `--color-field-border: ${m[1].trim()};`
}

async function compiler(candidats: string[]): Promise<string> {
  const entree = [
    '@layer theme, base, components, utilities;',
    '@import "tailwindcss/theme.css" layer(theme);',
    `@theme { ${declarationJeton()} }`,
    '@tailwind utilities;',
  ].join('\n')
  const compilateur = await compile(entree, {
    base: RACINE,
    loadStylesheet: async (id, base) => ({ path: id, base, content: THEME_TAILWIND }),
  })
  return compilateur.build(candidats)
}

/** La règle d'une classe dans le CSS compilé. */
function regle(css: string, classe: string): string {
  const selecteur = `.${classe.replace('/', '\\/')} {`
  const debut = css.indexOf(selecteur)
  if (debut < 0) throw new Error(`${classe} absente du CSS compilé`)
  let profondeur = 0
  for (let i = debut; i < css.length; i++) {
    if (css[i] === '{') profondeur++
    if (css[i] === '}' && --profondeur === 0) return css.slice(debut + selecteur.length, i)
  }
  throw new Error(`règle de ${classe} non fermée`)
}

/** Les classes `border-field-border*` écrites dans les composants de `src/`, hors tests. */
function classesUtilisees(): string[] {
  const vues = new Set<string>()
  const parcourir = (dossier: string) => {
    for (const e of readdirSync(dossier, { withFileTypes: true })) {
      const chemin = join(dossier, e.name)
      if (e.isDirectory()) {
        if (e.name !== '__tests__') parcourir(chemin)
      } else if (e.name.endsWith('.tsx') && !e.name.includes('.test.')) {
        for (const m of readFileSync(chemin, 'utf8').matchAll(/(?<![\w-])border-(?:[trblxy]-)?field-border(?:\/\d+)?(?![\w-])/g)) {
          vues.add(m[0])
        }
      }
    }
  }
  parcourir(join(RACINE, 'src'))
  return [...vues].sort()
}

describe('AC4 : `border-field-border` compile comme le contour doré d’avant', () => {
  it('le jeton vaut l’ambre 200 de Tailwind dans `@theme`', () => {
    expect(declarationJeton()).toBe('--color-field-border: var(--color-amber-200);')
  })

  it('anti-vide : les alphas de l’inventaire sont tous utilisés (/20, /30, /40, /50, /60)', () => {
    const alphas = new Set(classesUtilisees().map((c) => c.split('/')[1]).filter(Boolean))
    expect([...alphas].sort()).toEqual(['20', '30', '40', '50', '60'])
  })

  it.each([20, 30, 40, 50, 60])('`/%i` : `color-mix` en oklab sur `var(--color-field-border)`', async (alpha) => {
    const css = await compiler([`border-field-border/${alpha}`])
    expect(regle(css, `border-field-border/${alpha}`)).toContain(
      `border-color: color-mix(in oklab, var(--color-field-border) ${alpha}%, transparent);`,
    )
  })

  it('plein : `border-color: var(--color-field-border)`', async () => {
    const css = await compiler(['border-field-border'])
    expect(regle(css, 'border-field-border').trim()).toBe('border-color: var(--color-field-border);')
  })

  it('chaque classe utilisée compile comme son ancêtre doré, au nom de la variable près', async () => {
    const classes = classesUtilisees()
    const anciennes = classes.map((c) => c.replace('field-border', 'amber-200'))
    const css = await compiler([...classes, ...anciennes])
    for (const [i, classe] of classes.entries()) {
      expect(regle(css, classe).replaceAll('--color-field-border', '--color-amber-200'), classe).toBe(
        regle(css, anciennes[i]),
      )
    }
  })

  it('le repli des navigateurs sans `color-mix` fige l’ambre du build (documenté, pas la couleur du tenant)', async () => {
    const css = await compiler(['border-field-border/50'])
    expect(regle(css, 'border-field-border/50')).toContain(
      'border-color: color-mix(in srgb, oklch(92.4% 0.12 95.746) 50%, transparent);',
    )
  })

  it('le jeton est émis dans la couche `theme` (lu par les utilitaires)', async () => {
    const css = await compiler(['border-field-border/50'])
    expect(css).toContain('--color-field-border: var(--color-amber-200);')
    expect(css).toContain('--color-amber-200: oklch(92.4% 0.12 95.746);')
  })
})
