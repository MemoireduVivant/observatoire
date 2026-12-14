// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Story backlog-admin-34 (AC10) : `text-muted-text` compile comme le `text-gray-400` qu'il
 * remplace, au nom de variable près, et son jeton vaut le gris 400 de Tailwind.
 *
 * ⚠️ **Pourquoi c'est muet.** Un jeton dont le défaut a dérivé change, sur chaque instance qui n'a
 * rien réglé, la couleur de toutes les phrases d'aide, sources et crédits des fiches : rien ne
 * casse, aucun test de rendu ne le voit (jsdom ne lit pas la feuille). Ce test compile avec le
 * Tailwind du projet, comme celui de la bordure des champs (story 19).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { compile } from 'tailwindcss'

const RACINE = join(__dirname, '..', '..', '..')
const CSS = readFileSync(join(__dirname, '..', 'globals.css'), 'utf8')
const THEME_TAILWIND = readFileSync(join(RACINE, 'node_modules', 'tailwindcss', 'theme.css'), 'utf8')

/** La déclaration du jeton dans le bloc `@theme` de `globals.css`. */
function declarationJeton(): string {
  const debut = CSS.indexOf('@theme {')
  const bloc = CSS.slice(debut, CSS.indexOf('\n}', debut))
  const m = /--color-muted-text\s*:\s*([^;]+);/.exec(bloc)
  if (!m) throw new Error('`--color-muted-text` absent du bloc `@theme` de globals.css')
  return `--color-muted-text: ${m[1].trim()};`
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
  const selecteur = `.${classe} {`
  const debut = css.indexOf(selecteur)
  if (debut < 0) throw new Error(`${classe} absente du CSS compilé`)
  let profondeur = 0
  for (let i = debut; i < css.length; i++) {
    if (css[i] === '{') profondeur++
    if (css[i] === '}' && --profondeur === 0) return css.slice(debut + selecteur.length, i)
  }
  throw new Error(`règle de ${classe} non fermée`)
}

describe('AC10 : `text-muted-text` compile comme le gris 400 d’avant', () => {
  it('le jeton vaut le gris 400 de Tailwind dans `@theme` (D1, statu quo)', () => {
    expect(declarationJeton()).toBe('--color-muted-text: var(--color-gray-400);')
  })

  it('`color: var(--color-muted-text)`', async () => {
    const css = await compiler(['text-muted-text'])
    expect(regle(css, 'text-muted-text').trim()).toBe('color: var(--color-muted-text);')
  })

  it('compile comme `text-gray-400`, au nom de la variable près', async () => {
    const css = await compiler(['text-muted-text', 'text-gray-400'])
    expect(regle(css, 'text-muted-text').replaceAll('--color-muted-text', '--color-gray-400')).toBe(
      regle(css, 'text-gray-400'),
    )
  })

  it('le jeton est émis dans la couche `theme` et y pointe le gris 400', async () => {
    const css = await compiler(['text-muted-text'])
    expect(css).toContain('--color-muted-text: var(--color-gray-400);')
    expect(css).toContain('--color-gray-400: oklch(70.7% 0.022 261.325);')
  })
})
