// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  // Vite 8 transforme par Oxc : l'ancienne option `esbuild` n'y est plus que convertie, et
  // dépréciée (guide de migration de Vite 8). Équivalent exact de
  // `esbuild: { jsx: 'automatic', jsxImportSource: 'react' }`.
  oxc: {
    jsx: { runtime: 'automatic', importSource: 'react' },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    // On exclut les specs PLAYWRIGHT (`e2e/**/*.spec.ts`) mais PAS les tests Vitest
    // `e2e/__meta__/*.test.ts` (sentinelle anti-orphelinage @depends-on, backlog-realign-tree-e2e)
    // qui DOIVENT tourner dans `npm run test` (le filet d'un dépôt solo sans branch protection).
    // Dossiers de la racine en `_` (archives, pilotage) et dossiers cachés (outillage, arbres de
    // travail annexes) : leurs tests visent un état passé du code ou un autre arbre, souvent non
    // suivis par git. Ils se lancent à la main, jamais dans la suite.
    exclude: ['e2e/**/*.spec.ts', '**/node_modules/**', '_*/**', '.*/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/utils/**', 'src/store/**', 'src/hooks/**'],
      // Depuis vitest 4, `coverage.exclude` vaut `[]` par défaut : tout fichier chargé sous
      // `include` est rapporté, tests et données de test compris (un JSON de
      // `src/store/__tests__/fixtures/` y entrait). On écarte explicitement ce que vitest 3
      // écartait, pour garder le périmètre d'avant (101 fichiers, mesuré le 2026-11-26).
      exclude: ['**/__tests__/**', '**/*.{test,spec}.?(c|m)[jt]s?(x)', '**/__mocks__/**', '**/*.d.ts'],
      // Story 7-10 AC3 : seuils anti-régression, règle : 1 point sous la mesure, pour absorber
      // les variations mineures. Première mesure le 2026-04-23 (stmts 58.24 / branches 83.78 /
      // funcs 67.85 / lines 58.24), seuils 57 / 82 / 66 / 57.
      // ⚠️ Recalés le 2026-11-26 (story backlog-publication-2) : vitest 4 a changé l'UNITÉ, pas la
      // couverture. Mêmes tests, même code : lignes comptées 7 698 → 4 000 (les lignes sans code ne
      // comptent plus), fonctions 483 → 1 126 (chaque fonction fléchée compte), branches 3 256 →
      // 3 006 (remappage par l'arbre syntaxique). Mesure vitest 3 : 90.49 / 91.27 / 92.13 / 90.49 ;
      // mesure vitest 5 : 86.82 / 81.2 / 90.85 / 89.27. Même règle appliquée à la nouvelle mesure.
      thresholds: {
        statements: 85,
        branches: 80,
        functions: 89,
        lines: 88,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
