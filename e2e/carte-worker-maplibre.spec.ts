// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le worker de MapLibre démarre depuis son fichier, servi à part par Next, et le code de MapLibre y
 * tourne. Sans lui, la carte reste vide alors que la construction, le typage, les tests unitaires et
 * les autres specs restent verts. Seule adresse admise : `/_next/static/media/maplibre-gl-worker.<empreinte>.mjs`.
 * Ne vérifie pas le dessin et tourne sous `next dev`. Piège : les workers sont partagés par toutes
 * les cartes d'une page, la sonde lit donc ceux de la page. Détail : docs/data-loading.md.
 */
import { test, expect, type Page, type Worker } from '@playwright/test'
import { mockHomeAPIs, withCleanPreview, withVersionTuiles } from './helpers/mock-api'
import { skipIfAccessGateActive } from './helpers/skip-helpers'
import { FIXTURES_ESPECES, mockEspeceClientAPIs, withFicheBypass } from './fiches-especes/fixtures'

/** Délai laissé à la première carte pour démarrer ses workers, une fois son canevas visible. */
const DELAI_WORKER_MS = 20_000

/**
 * Le fichier du worker que Next sert à part. Aucune adresse `blob:` : sous la 6, MapLibre en crée
 * une lui-même pour envelopper une adresse d'une autre origine, qui pourrait ne pas se charger.
 */
const FICHIER_WORKER = /^https?:\/\/[^/]+\/_next\/static\/media\/maplibre-gl-worker\.[^/]+\.mjs$/

/** Les workers de la page, relevés AVANT la navigation : un worker né pendant le chargement serait sinon manqué. */
function releverWorkers(page: Page): Worker[] {
  const workers: Worker[] = []
  page.on('worker', (w) => workers.push(w))
  return workers
}

/** Les constats de la sonde, une fois le canevas d'une carte visible. */
async function verifierWorkers(workers: Worker[]): Promise<void> {
  // Le poll relit les adresses à chaque tour : en échec, le rapport montre les dernières vues.
  await expect
    .poll(() => workers.map((w) => w.url()), {
      message: 'aucun worker de MapLibre démarré depuis son fichier',
      timeout: DELAI_WORKER_MS,
    })
    .toContainEqual(expect.stringMatching(FICHIER_WORKER))
  const adresses = workers.map((w) => w.url())
  expect(adresses.filter((a) => !FICHIER_WORKER.test(a)), 'worker démarré depuis une autre adresse que son fichier').toEqual([])
  // Créé ne suffit pas : un fichier introuvable ou refusé laisse un worker sans code. Celui de
  // MapLibre pose `self.worker` (et son `actor`) une fois chargé.
  for (const w of workers) {
    await expect
      .poll(() => w.evaluate(() => typeof (self as unknown as { worker?: { actor?: unknown } }).worker?.actor === 'object'), {
        message: `worker ${w.url()} créé, mais le code de MapLibre n'y a pas tourné`,
        timeout: DELAI_WORKER_MS,
      })
      .toBe(true)
  }
  test.info().annotations.push({ type: 'workers', description: adresses.join(' ') })
}

test.describe('Worker de MapLibre', () => {
  test('carte de l’accueil des territoires : le worker de MapLibre démarre depuis son fichier', async ({ page }) => {
    await withVersionTuiles(page)
    await mockHomeAPIs(page)
    const releve = releverWorkers(page)

    await page.goto(withCleanPreview('/territoires'))
    if (await skipIfAccessGateActive(page)) return

    await expect(page.locator('canvas.maplibregl-canvas').first()).toBeVisible({ timeout: 15_000 })
    await verifierWorkers(releve)
  })

  test('carte d’occurrence d’une fiche espèce : le worker de MapLibre démarre depuis son fichier', async ({ page }) => {
    const esp = FIXTURES_ESPECES.lutraLutra
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, esp.cdRef, {
      stats: { nbObs: 3, nbCommunes: 2, anMin: 2021, anMax: 2023 },
      observations: [
        { rang: 1, date: '2021-05-12', an: 2021, mois: 5, jour: 12, observateur: 'Anonyme' },
        { rang: 2, date: '2022-08-03', an: 2022, mois: 8, jour: 3, observateur: 'Anonyme' },
        { rang: 3, date: '2023-04-21', an: 2023, mois: 4, jour: 21, observateur: 'Anonyme' },
      ],
      espece: esp,
    })
    // Des points à lire : la source GeoJSON de la carte passe par le worker. Enregistrée après
    // `mockEspeceClientAPIs` : Playwright essaie la route la plus récente d'abord.
    await page.route(
      (url) => new URL(url).pathname.replace(/\/+$/, '') === `/api/especes/${esp.cdRef}/points`,
      (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            type: 'FeatureCollection',
            features: [0, 1, 2].map((i) => ({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [1.6 + i * 0.05, 50.1 + i * 0.03] },
              properties: { id: i + 1, a: 2021 + i, m: 5 },
            })),
            meta: { truncated: false, returned: 3, limit: 25000 },
          }),
        }),
    )
    const releve = releverWorkers(page)

    await page.goto(`/espece/${esp.cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (await skipIfAccessGateActive(page)) return

    // La carte d'occurrence n'est montée qu'à l'approche du lecteur (`MontageAuDefilement`) :
    // la sonde la fait défiler à l'écran, comme `carte-faible-volume-18-1.spec.ts`.
    const carte = page.getByRole('region', { name: "Section Carte d'occurrence" })
    await expect(carte).toBeVisible({ timeout: 15_000 })
    await carte.scrollIntoViewIfNeeded()
    await expect(page.getByTestId('espece-map')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByTestId('espece-map').locator('canvas.maplibregl-canvas')).toBeVisible({ timeout: 20_000 })
    await verifierWorkers(releve)
  })
})
