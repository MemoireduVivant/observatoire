// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Story backlog-cliquables-2 (AC6) : les quatre règles `jsx-a11y` des interactions sont
 * actives en `error` dans la configuration ESLint RÉSOLUE.
 *
 * Le mode d'échec : un futur `extends`, une remise à plat de `eslint.config.mjs` ou un bloc
 * placé après le nôtre éteint une règle, et `lint:style` reste vert sans un bruit. Ce test lit
 * la configuration telle qu'ESLint la calcule pour un fichier, pas le texte du fichier de config.
 */
import { describe, it, expect } from 'vitest'
import path from 'node:path'
import { ESLint } from 'eslint'

const RACINE = path.resolve(__dirname, '..', '..', '..')

const REGLES = [
  'jsx-a11y/no-static-element-interactions',
  'jsx-a11y/no-noninteractive-element-interactions',
  'jsx-a11y/click-events-have-key-events',
  'jsx-a11y/interactive-supports-focus',
] as const

const niveau = (valeur: unknown): unknown => (Array.isArray(valeur) ? valeur[0] : valeur)

describe('lint des interactions : configuration résolue', () => {
  const eslint = new ESLint({ cwd: RACINE })

  for (const fichier of ['src/components/Foo.tsx', 'src/app/admin/page.tsx', 'src/lib/foo.ts']) {
    it(`les quatre règles sont à error pour ${fichier}`, async () => {
      const config = await eslint.calculateConfigForFile(path.join(RACINE, fichier))
      for (const regle of REGLES) {
        expect(niveau(config?.rules?.[regle]), regle).toBe(2)
      }
    })
  }

  it('`no-noninteractive-element-interactions` garde `onClick` dans ses handlers, exempte seulement le chargement des médias', async () => {
    const config = await eslint.calculateConfigForFile(path.join(RACINE, 'src/components/Foo.tsx'))
    const [, options] = config?.rules?.['jsx-a11y/no-noninteractive-element-interactions'] as [number, Record<string, string[]>]
    expect(options.handlers).toContain('onClick')
    expect(options.img).toEqual(['onError', 'onLoad'])
    expect(options.iframe).toEqual(['onError', 'onLoad'])
    for (const [element, permis] of Object.entries(options)) {
      if (element !== 'handlers') expect(permis, element).not.toContain('onClick')
    }
  })

  it('les fichiers de test restent hors du bloc (bancs d’essai à `div onClick`)', async () => {
    const config = await eslint.calculateConfigForFile(
      path.join(RACINE, 'src/components/__tests__/Foo.test.tsx'),
    )
    // Sans configuration, le fichier n'est plus vérifié du tout : le contrôle passerait à vide.
    expect(config, 'ESLint ne rend aucune configuration pour un fichier de test').toBeDefined()
    for (const regle of REGLES) {
      expect(niveau(config?.rules?.[regle]) ?? 0, regle).not.toBe(2)
    }
  })
})
