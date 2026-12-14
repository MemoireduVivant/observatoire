// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Story `backlog-sommaire-17` (AC6, AC7, AC12, AC13, D17-4) : les classes neuves de la pilule, de la
 * case cochée et du pied de section compilent en la règle attendue.
 *
 * ⚠️ **Pourquoi c'est muet.** Une classe que Tailwind ne reconnaît pas ne produit AUCUNE règle, sans
 * erreur : l'anneau suivrait `currentColor`, blanc sur un fond clair, invisible. jsdom ne lit pas la
 * feuille ; seul le compilateur le voit.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { compile } from 'tailwindcss'

const RACINE = join(__dirname, '..', '..', '..')
const THEME_TAILWIND = readFileSync(join(RACINE, 'node_modules', 'tailwindcss', 'theme.css'), 'utf8')

async function compiler(candidats: string[]): Promise<string> {
  const entree = ['@layer theme, base, components, utilities;', '@import "tailwindcss/theme.css" layer(theme);', '@tailwind utilities;'].join('\n')
  const compilateur = await compile(entree, {
    base: RACINE,
    loadStylesheet: async (id, base) => ({ path: id, base, content: THEME_TAILWIND }),
  })
  return compilateur.build(candidats)
}

/**
 * Le bloc de premier niveau qui porte la règle d'une classe, `@media` englobante comprise.
 *
 * Tailwind 4.2 imbriquait les variantes (`.c { &:focus-visible { … } }`, `.c { @media … { … } }`) ;
 * 4.3 les émet à plat (`.c:focus-visible { … }`, `@media … { .c { … } }`), même CSS appliqué
 * (`backlog-publication-1-securite`). Ce lecteur rend le bloc dans les deux formes, et les motifs
 * d'`ATTENDUS` lisent l'une comme l'autre.
 */
function regle(css: string, classe: string): string {
  const cible = `.${classe.replace(/[^\w-]/g, (c) => `\\${c}`)}`
  let position = -1
  for (let i = css.indexOf(cible); i >= 0; i = css.indexOf(cible, i + 1)) {
    if (/[\s:{]/.test(css[i + cible.length] ?? '')) {
      position = i
      break
    }
  }
  if (position < 0) throw new Error(`${classe} absente du CSS compilé`)
  let profondeur = 0
  let debut = 0
  for (let i = 0; i < position; i++) {
    if (css[i] === '{') profondeur++
    else if (css[i] === '}' && --profondeur === 0) debut = i + 1
    else if (css[i] === ';' && profondeur === 0) debut = i + 1
  }
  for (let i = position; i < css.length; i++) {
    if (css[i] === '{') profondeur++
    if (css[i] === '}' && --profondeur === 0) return css.slice(debut, i + 1).trim()
  }
  throw new Error(`règle de ${classe} non fermée`)
}

const ATTENDUS: Record<string, RegExp> = {
  'focus-visible:outline-[color:var(--pilule-accent,var(--color-toc-accent))]': /:focus-visible\s*\{\s*outline-color:\s*var\(--pilule-accent,\s*var\(--color-toc-accent\)\);/,
  'focus-visible:outline-(--color-accent-ink-site)': /:focus-visible\s*\{\s*outline-color:\s*var\(--color-accent-ink-site\);/,
  'text-(--color-on-degrade)': /color:\s*var\(--color-on-degrade\);/,
  'text-(--color-on-degrade)/80': /color:\s*color-mix\(in (?:oklab|srgb), var\(--color-on-degrade\) 80%, transparent\);/,
  'text-(--color-on-accent)': /color:\s*var\(--color-on-accent\);/,
  'border-(--color-accent-ink-site)': /border-color:\s*var\(--color-accent-ink-site\);/,
  'transition-[box-shadow,scale]': /transition-property:\s*box-shadow,\s*scale;/,
  'min-h-9': /min-height:\s*calc\(var\(--spacing\) \* 9\);/,
  'lg:min-h-7': /@media \(width >= 64rem\)\s*\{[^{}]*?(?:\{\s*)?min-height:\s*calc\(var\(--spacing\) \* 7\);/,
}

describe('AC7 et suivants : les classes neuves compilent en leur règle', () => {
  it.each(Object.entries(ATTENDUS))('%s', async (classe, attendu) => {
    const css = await compiler([classe])
    expect(regle(css, classe)).toMatch(attendu)
  })

  it('TÉMOIN : une classe inconnue ne produit aucune règle, et le détecteur le voit', async () => {
    const classe = 'focus-visible:outline-couleur-pilule'
    expect(() => regle('', classe)).toThrow(/absente/)
    await expect(compiler([classe]).then((css) => regle(css, classe))).rejects.toThrow(/absente/)
  })
})
