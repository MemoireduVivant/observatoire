// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { defineConfig, devices } from '@playwright/test'

/**
 * Config Playwright DÉDIÉE au harnais du halo des labels (story
 * `backlog-halo-labels-zoom-trois-moteurs`, AC1 à AC4).
 *
 * ⭐ **Pourquoi une config à part, et pas trois projets de plus dans `playwright.config.ts`.** Le
 * défaut que ce harnais mesure est PROPRE À CHAQUE MOTEUR (spike P1 : Firefox grossit toujours,
 * WebKit fige au premier changement d'échelle, Chromium fige après une transition). Il doit donc
 * tourner dans Chromium, WebKit ET Firefox. Ajouter ces deux moteurs à la config principale
 * rejouerait ses ~360 tests trois fois, et la CI n'installe que Chromium (`e2e.yml`). Ici, les
 * trois moteurs ne voient que `e2e/halo/**`.
 *
 * ⚠️ `e2e/halo/**` est exclu de la suite principale par `HORS_SUITE` (`playwright.config.ts`) :
 * sans cela, le projet `chromium` de la suite principale jouerait ces specs contre SON serveur,
 * et le projet `mobile` les ignorerait : deux exécutions divergentes du même fichier.
 *
 * ⚠️ **Hors CI à ce jour, et c'est une décision nommée, pas un oubli** : le job E2E frôle déjà son
 * `timeout-minutes: 30`, et WebKit + Firefox demandent ~300 Mo de navigateurs en plus. Lancement :
 * `npm run test:e2e:halo` (installer une fois `npx playwright install webkit firefox`).
 *
 * Sans base : le catalogue est mocké (`page.route`), comme les autres specs `/especes`.
 */
const HALO_PORT = process.env.HALO_PORT ?? '3300'
// ⛔ PAS `PLAYWRIGHT_BASE_URL` (variable de la suite principale) : posée dans le shell, elle ferait
// réutiliser un serveur branché sur la vraie base, et l'`env` sans base ci-dessous ne s'appliquerait
// jamais. Un serveur externe se désigne explicitement par `HALO_BASE_URL`.
const BASE = process.env.HALO_BASE_URL ?? `http://localhost:${HALO_PORT}`

export default defineConfig({
  testDir: './e2e/halo',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: BASE,
    viewport: { width: 1440, height: 900 },
    // Mesure en PIXELS ÉCRAN : un pixel de capture = un pixel CSS. Un `deviceScaleFactor` de 2
    // doublerait toutes les grandeurs mesurées et rendrait les seuils faux d'un facteur deux.
    deviceScaleFactor: 1,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  ],
  webServer: {
    command: 'npm run dev',
    url: BASE,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    // ⛔ SANS BASE, comme la CI : un port de base injoignable ⇒ chaque lecture de config replie sur
    // ses défauts (pas de porte `site_access`, catalogue servi par le mock). Et un `distDir` À PART,
    // sans quoi ce serveur lirait la config de la vraie base dans le cache `unstable_cache` du
    // serveur de dev habituel (cf. `next.config.js`).
    env: { PORT: HALO_PORT, DB_HOST: '127.0.0.1', DB_PORT: '9', NEXT_DIST_DIR: '.next-halo' },
  },
})
