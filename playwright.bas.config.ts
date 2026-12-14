// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { defineConfig, devices } from '@playwright/test'

/**
 * Config Playwright DÉDIÉE à l'E2E de fumée du **bac à sable admin** (story
 * `backlog-admin-01-bas-e2e-smoke`, décision S3-B0, AC-BAS-5).
 *
 * Le bac à sable est une **env de processus serveur** (`SANDBOX_ADMIN_ENABLED`, lue par
 * `src/proxy.ts`) : le `webServer` de la suite principale, qui ne la pose pas et redirige
 * `/admin` vers `/admin/login`, ne peut pas servir aussi ces tests. Serveur Next dédié, patron de
 * `playwright.garde-mode.config.ts`, avec la précaution « sans base » de `playwright.halo.config.ts`.
 *
 * Pourquoi chaque valeur de `webServer.env` existe :
 *  - `SANDBOX_ADMIN_ENABLED: 'true'` : ouvre les 10 écrans de configuration au visiteur anonyme,
 *    écritures refusées en 403 `sandbox_lecture_seule`. C'est l'objet même de la suite.
 *  - `PORT` : `3400` par défaut, surchargeable par `BAS_PORT`. Ports déjà pris : 3100 (garde-mode),
 *    3200 (beta-on), 3300 (halo), 3000 (suite principale et serveur de dev habituel).
 *  - `DB_HOST: '127.0.0.1'` + `DB_PORT: '9'` : une base INJOIGNABLE, comme en CI. Sans elles, le
 *    serveur lirait `.env.local` et atteindrait la vraie base par le tunnel SSH : la suite verte en
 *    local deviendrait rouge en CI, ou l'inverse. Chaque lecture d'`admin_config` replie alors sur
 *    `DEFAULT_ADMIN_CONFIG`.
 *  - `NEXT_DIST_DIR: '.next-bas'` : un `distDir` à part, sans quoi ce serveur relirait la config de
 *    la vraie base dans le cache `unstable_cache` du serveur de dev habituel (cf. `next.config.js`).
 *
 * ⛔ PAS d'`OBS_E2E_BYPASS_SECRET` : la suite ne sert aucune fiche espèce ou taxon. La preuve de la
 *    story 03 (année de début des fiches) est tranchée en test unitaire, pas ici.
 * ⛔ PAS `PLAYWRIGHT_BASE_URL` (variable de la suite principale) : posée dans le shell, elle ferait
 *    réutiliser un serveur branché sur la vraie base, sans bac à sable, et l'`env` ci-dessous ne
 *    s'appliquerait jamais. Un serveur externe se désigne explicitement par `BAS_BASE_URL`.
 *
 * ⚠️ `e2e/bas/**` est exclu de la suite principale par `HORS_SUITE` (`playwright.config.ts`).
 *
 * CI : job `e2e-bas` SÉPARÉ dans `.github/workflows/e2e.yml` (pas une étape du job `e2e`, dont les
 * étapes finales ne tournent jamais). En local, la commande est la gate des stories admin :
 * `npm run test:e2e:bas`.
 */
const BAS_PORT = process.env.BAS_PORT ?? '3400'
const BASE = process.env.BAS_BASE_URL ?? `http://localhost:${BAS_PORT}`

export default defineConfig({
  testDir: './e2e/bas',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: BASE,
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    launchOptions: { args: ['--disable-gpu'] },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: BASE,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      SANDBOX_ADMIN_ENABLED: 'true',
      PORT: BAS_PORT,
      DB_HOST: '127.0.0.1',
      DB_PORT: '9',
      NEXT_DIST_DIR: '.next-bas',
    },
  },
})
