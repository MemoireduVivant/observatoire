// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { defineConfig, devices } from '@playwright/test'

/**
 * Config Playwright DÉDIÉE aux E2E « garde des mondes désactivés » (story 12-1, W-5).
 *
 * `APP_MODE` est une **env de processus serveur** : le `webServer` de la suite
 * bypass (playwright.config.ts, mode `dual` implicite) ne peut PAS servir aussi
 * ces tests. On démarre donc un serveur Next dédié sur un port distinct, avec
 * `APP_MODE=territoire` figé — le monde Espèces est désactivé.
 *
 * La garde `assertMondeActif` redirige (307) AVANT tout accès DB (override env
 * court-circuite `getAppMode`) → ces tests tournent SANS base ni bypass.
 *
 * CI : step séparé `npx playwright test --config playwright.garde-mode.config.ts`.
 */
const GARDE_MODE_PORT = process.env.GARDE_MODE_PORT ?? '3100'
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${GARDE_MODE_PORT}`

export default defineConfig({
  testDir: './e2e/garde-mode',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: BASE,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: BASE,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // APP_MODE figé + PORT distinct (Next dev honore PORT).
    env: { APP_MODE: 'territoire', PORT: GARDE_MODE_PORT },
  },
})
