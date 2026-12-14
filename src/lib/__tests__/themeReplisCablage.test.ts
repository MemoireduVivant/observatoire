// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique — story `backlog-admin-07-theme-anatomie` (AC5) : une seule source des replis du
 * thème, le noyau `themeResolve.ts`.
 *
 * ⚠️ **Ce test existe parce que l'échec est MUET.** Avant la story, l'algorithme du thème vivait
 * trois fois (`layout.tsx`, une copie « qui reproduit la logique de layout.tsx » dans la route du
 * badge, un troisième repli dans `/api/site-info`). Une règle changée dans l'une ne l'était pas
 * dans les autres : le badge partagé d'un tenant montrait d'autres couleurs que son site, sans
 * qu'aucun test ne rougisse. Le jour où un repli réapparaît en littéral dans l'un de ces trois
 * fichiers, la divergence recommence.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const RACINE = join(__dirname, '..', '..', '..')

const LECTEURS = [
  'src/app/layout.tsx',
  'src/app/api/territoires/badge/route.ts',
  'src/app/api/site-info/route.ts',
]

const REPLIS_INTERDITS = ['#a76528', '#22c55e', '#4a7c59', '#8fbc8f', '#2d5016']

describe('AC5 — les lecteurs du thème ne portent aucun repli en dur', () => {
  it.each(LECTEURS)('%s lit le noyau et ne porte aucun des cinq replis', (fichier) => {
    const source = readFileSync(join(RACINE, fichier), 'utf8')
    for (const repli of REPLIS_INTERDITS) {
      expect(source.toLowerCase(), `${fichier} porte ${repli}`).not.toContain(repli)
    }
    expect(source).toMatch(/from '@\/lib\/themeResolve'/)
  })

  it('la copie `resolveThemeColors` du badge est supprimée', () => {
    const source = readFileSync(join(RACINE, 'src/app/api/territoires/badge/route.ts'), 'utf8')
    expect(source).not.toMatch(/function resolveThemeColors/)
  })
})
