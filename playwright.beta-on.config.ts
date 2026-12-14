// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { defineConfig, devices } from '@playwright/test'

/**
 * Config Playwright DÉDIÉE aux E2E « beta ON par override env » (story 14-4, AC10).
 *
 * `BETA_*` est une **env de processus serveur** : le `webServer` de la suite principale
 * (playwright.config.ts, aucun `BETA_*` ⇒ défaut OFF) ne peut PAS servir aussi ces tests. On
 * démarre donc un serveur Next dédié sur un port distinct, avec `BETA_PDF=1` figé. Patron repris
 * de `playwright.garde-mode.config.ts` (story 12-1, W-5) — même contrainte, même forme.
 *
 * Ce que ces tests exercent, et pourquoi c'est possible : `npm run dev` ⇒ `NODE_ENV=development`
 * ⇒ l'override env est ACTIF. C'est un effet de bord VOULU de D8 : la garde qui rend `BETA_*`
 * inerte teste `NODE_ENV === 'production'`, donc la prod est protégée et l'E2E reste exerçable.
 *
 * Sans DB : le résolveur part en fail-open (OFF), puis l'override env repose `pdf` à ON par-dessus
 * — ce qui teste la cascade elle-même, pas seulement son étage DB.
 *
 * `SANDBOX_ADMIN_ENABLED: 'true'` (story `backlog-e2e-reprise-1-preview-inerte`, 2026-10-05) : les
 * specs ouvrent la modale Partager, qui n'existe que si le partage est activé. `withCleanPreview`
 * l'active par `?preview=`, opérant seulement en bac à sable depuis BAS-1 (2026-09-03). Sans ce
 * drapeau, les trois tests rougissaient et le job entier ne prouvait plus rien.
 *
 * CI : job `e2e-beta-on` (`npx playwright test --config playwright.beta-on.config.ts`).
 */
const BETA_ON_PORT = process.env.BETA_ON_PORT ?? '3200'
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${BETA_ON_PORT}`

export default defineConfig({
  testDir: './e2e/beta-on',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: BASE,
    // Pas de mouvement réduit ici, comme dans `playwright.config.ts` et `garde-mode`. Jusqu'à
    // Playwright 1.62, la clé `use.reducedMotion` n'existait pas (`tsc` la rejetait dans ce fichier,
    // qui est typé) ; elle existe depuis 1.63. La suite principale ne la pose pas non plus : décision
    // D3 de la story backlog-publication-3b-playwright-e2e, item `E2E-REDUCED-MOTION-INERTE`.
    trace: 'on-first-retry',
    launchOptions: { args: ['--disable-gpu'] },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: BASE,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // BETA_PDF figé + PORT distinct (Next dev honore PORT).
    // ⚠️ `BETA_FICHE_SYNTHESE` est volontairement ABSENT : l'AC10 exige que l'override soit PAR
    // FLAG (« un override sur `pdf` ne dit rien de `presentation` »). Poser les 3 rendrait le
    // test aveugle à un override qui contaminerait ses voisins.
    env: { BETA_PDF: '1', SANDBOX_ADMIN_ENABLED: 'true', PORT: BETA_ON_PORT },
  },
})
