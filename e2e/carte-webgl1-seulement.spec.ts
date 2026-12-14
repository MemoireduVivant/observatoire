// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Un appareil limité à WebGL1, que MapLibre 6 refuse, voit un message à la place de la carte, et
 * l'accueil répond. WebGL2 est coupé au lancement de Chromium ; le test vérifie d'abord dans la
 * page que WebGL1 reste et que WebGL2 manque. Piège : `launchOptions` posé ici remplace celui de
 * la configuration, d'où `--disable-gpu` reposé. Sans base, sous `next dev`.
 */
import { test } from '@playwright/test'
import {
  DELAI_TEST_MS,
  MESSAGE_NAVIGATEUR,
  ouvrirAccueil,
  verifierAccueilRepond,
  verifierCarteIndisponible,
  verifierPrecondition,
} from './helpers/carteIndisponible'

const ARGS = ['--disable-gpu', '--disable-webgl2']

test.use({ launchOptions: { args: ARGS } })

test.describe('Carte avec WebGL1 seulement', () => {
  test.describe.configure({ timeout: DELAI_TEST_MS })

  test('accueil des territoires avec WebGL1 seulement : message à la place de la carte, le choix du type répond', async ({ page }) => {
    await verifierPrecondition(page, { webgl: true, webgl2: false }, ARGS.join(' '))
    const cadre = await ouvrirAccueil(page)
    if (!cadre) return
    await verifierCarteIndisponible(page, cadre, MESSAGE_NAVIGATEUR)
    await verifierAccueilRepond(page)
  })
})
