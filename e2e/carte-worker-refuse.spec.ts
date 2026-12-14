// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Une page restée ouverte pendant une mise à jour du site ne trouve plus le fichier du worker de
 * MapLibre : la carte dit qu'elle n'a pas pu se charger, et l'accueil répond. Le fichier est
 * refusé par le contexte du navigateur. Préconditions vérifiées avant toute assertion de la page :
 * le navigateur dessine (WebGL2), et le fichier a bien été demandé, sinon le test ne prouverait
 * rien. Sans base, sous `next dev`. Détail : docs/data-loading.md.
 */
import { test, expect } from '@playwright/test'
import {
  DELAI_CARTE_MS,
  DELAI_TEST_MS,
  MESSAGE_CHARGEMENT,
  ouvrirAccueil,
  verifierAccueilRepond,
  verifierCarteIndisponible,
  verifierPrecondition,
} from './helpers/carteIndisponible'

const FICHIER_WORKER = /\/_next\/static\/media\/maplibre-gl-worker\.[^/]+\.mjs$/

test.describe('Carte dont le worker ne se charge pas', () => {
  test.describe.configure({ timeout: DELAI_TEST_MS })

  test('accueil des territoires, fichier du worker refusé : message de chargement à la place de la carte, le choix du type répond', async ({ page }) => {
    await verifierPrecondition(page, { webgl: true, webgl2: true }, 'les options de la configuration')
    let refuse = 0
    await page.context().route((url) => FICHIER_WORKER.test(new URL(url).pathname), (route) => {
      refuse++
      return route.fulfill({ status: 404, body: '' })
    })
    const cadre = await ouvrirAccueil(page)
    if (!cadre) return
    await expect
      .poll(() => refuse, { message: 'précondition non tenue : le fichier du worker n’a jamais été demandé, le test n’a rien refusé', timeout: DELAI_CARTE_MS })
      .toBeGreaterThan(0)
    await verifierCarteIndisponible(page, cadre, MESSAGE_CHARGEMENT)
    await verifierAccueilRepond(page)
  })
})
