// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Garde : le serveur de Next attend la reprise du corps de la requête avant de passer la main à
 * la route, quand le proxy (runtime Node) est passé devant. Sans l'`await`, un corps de plusieurs
 * morceaux (un logo lourd enregistré dans l'admin) arrive entamé à la route : 500 « Response body
 * object should not be disturbed or locked », sans autre signe. Next 15.5 n'avait pas la ligne
 * (correctif local), Next 16 la porte. Lit le `node_modules` installé : à relire à chaque montée.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, it, expect } from 'vitest'

const RACINE_NEXT = dirname(createRequire(import.meta.url).resolve('next/package.json'))

describe('serveur de Next : corps de requête repris après un proxy Node', () => {
  it.each([
    ['CJS', join('dist', 'server', 'next-server.js')],
    ['ESM', join('dist', 'esm', 'server', 'next-server.js')],
  ])('%s : le serveur attend la reprise du corps avant de passer la main à la route', (_, chemin) => {
    const source = readFileSync(join(RACINE_NEXT, chemin), 'utf8')
    expect(
      source,
      'ligne absente du serveur de Next : un logo lourd enregistré dans l’admin rendrait un 500 ; ' +
        'rétablir la ligne (correctif par patch-package) avant de livrer cette version de Next',
    ).toContain('await requestData.body.finalize();')
  })
})
