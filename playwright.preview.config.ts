// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { defineConfig, devices } from '@playwright/test'

/**
 * Config Playwright DÉDIÉE aux specs qui configurent l'instance par `?preview=` (story
 * `backlog-e2e-reprise-1-preview-inerte`, remède 2 retenu le 2026-10-05).
 *
 * Ces specs exercent des fonctions activables (partage, téléchargement, menus de graphiques) que
 * `DEFAULT_ADMIN_CONFIG` coupe. Faute de base, elles les allument par `withCleanPreview`
 * (`e2e/helpers/mock-api.ts`). Or depuis BAS-1 (2026-09-03), le middleware ne transmet
 * `?preview=` que si `SANDBOX_ADMIN_ENABLED` est posé : sur le serveur de la suite principale, la
 * configuration passée est INERTE et les boutons attendus n'existent pas. Ces specs ont rougi en
 * silence de septembre à octobre 2026, la CI ne démarrant plus.
 *
 * Pourquoi un serveur À PART plutôt que la suite principale en bac à sable : le bac à sable
 * propage `?preview=` dans les liens et ouvre `/admin` sans authentification. La suite principale
 * cesserait de représenter un tenant réel (mesuré le 2026-10-05 : `territoire.spec.ts`, « le
 * bouton retour », rougit sur un serveur bac à sable). Ici, au contraire, le bac à sable est la
 * condition de la preuve, et rien d'autre n'y tourne.
 *
 * Pourquoi chaque valeur de `webServer.env` existe :
 *  - `SANDBOX_ADMIN_ENABLED: 'true'` : rend `?preview=` opérant. C'est l'objet même de la config.
 *  - `PORT` : `3500` par défaut, surchargeable par `PREVIEW_PORT`. Ports déjà pris : 3000 (suite
 *    principale), 3100 (garde-mode), 3200 (beta-on), 3300 (halo), 3400 (bac à sable admin).
 *  - `DB_HOST: '127.0.0.1'` + `DB_PORT: '9'` : une base INJOIGNABLE, comme en CI. Sans elles, le
 *    serveur lirait `.env.local` et atteindrait la vraie base par le tunnel SSH.
 *  - `NEXT_DIST_DIR: '.next-preview'` : un `distDir` à part, sans quoi ce serveur relirait la
 *    config de la vraie base dans le cache `unstable_cache` du serveur de dev habituel.
 *
 * ⛔ PAS d'`OBS_E2E_BYPASS_SECRET` : aucune spec de `e2e/preview/` ne sert de fiche espèce ou
 *    taxon. Le pendant fiche de la modale Partager (`e2e/partage-modale-fiche-14-3.spec.ts`)
 *    reste dans la suite principale, sur un tenant réel.
 * ⛔ PAS `PLAYWRIGHT_BASE_URL` (variable de la suite principale) : posée dans le shell, elle ferait
 *    réutiliser un serveur sans bac à sable, et l'`env` ci-dessous ne s'appliquerait jamais. Un
 *    serveur externe se désigne explicitement par `PREVIEW_BASE_URL`.
 *
 * ⚠️ `e2e/preview/**` est exclu de la suite principale par `HORS_SUITE` (`playwright.config.ts`).
 * ⚠️ N'ajouter ici qu'une spec qui a BESOIN d'une configuration d'instance. Une spec qui passe sans
 *    `?preview=` appartient à la suite principale, qui seule représente un tenant réel.
 *
 * CI : job `e2e-preview` dans `.github/workflows/e2e.yml`. En local : `npm run test:e2e:preview`.
 */
const PREVIEW_PORT = process.env.PREVIEW_PORT ?? '3500'
const BASE = process.env.PREVIEW_BASE_URL ?? `http://localhost:${PREVIEW_PORT}`

export default defineConfig({
  testDir: './e2e/preview',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: BASE,
    // Forme de `playwright.bas.config.ts`, posée quand `reducedMotion` n'était pas une clé de `use`
    // (Playwright 1.62 et avant : `npm run typecheck`, qui type ce fichier, la rejetait). Depuis 1.63,
    // `use.reducedMotion` existe et reprend par défaut celle de `contextOptions` : celle-ci reste en
    // vigueur, inchangée (story backlog-publication-3b-playwright-e2e).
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
    timeout: 120_000,
    env: {
      SANDBOX_ADMIN_ENABLED: 'true',
      PORT: PREVIEW_PORT,
      DB_HOST: '127.0.0.1',
      DB_PORT: '9',
      NEXT_DIST_DIR: '.next-preview',
    },
  },
})
