// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E : la carte d'accueil dessine ses contours en tuiles vectorielles quand la page lui sert une
 * version (story `backlog-contours-4-carte-accueil-tuiles`, AC8), et n'en dessine aucun sinon, sans
 * chemin GeoJSON (story `backlog-contours-7-retrait`, D7-4).
 *
 * Sans base : la version arrive par le cookie signé du bypass (`withVersionTuiles`), la table et les
 * tuiles par les mocks de `mockHomeAPIs`. Ce spec vérifie les REQUÊTES (AC1 : table puis tuiles,
 * aucune géométrie GeoJSON ; sans VM : ni tuile ni GeoJSON). Le dessin, lui, relève du gate visuel :
 * une tuile mockée est vide.
 */
import { test, expect, type Page, type Request } from '@playwright/test'
import { mockHomeAPIs, withCleanPreview, withVersionTuiles, MOCK_VERSION_TUILES } from './helpers/mock-api'
import { skipIfAccessGateActive } from './helpers/skip-helpers'

/** Les chemins d'API demandés par la page, dans l'ordre. */
function journaliser(page: Page): string[] {
  const chemins: string[] = []
  page.on('request', (r: Request) => {
    const u = new URL(r.url())
    if (u.pathname.startsWith('/api/')) chemins.push(`${u.pathname}${u.search}`)
  })
  return chemins
}

/** Les routes GeoJSON retirées par la story 7 : aucune requête ne doit plus partir vers elles. */
const GEOJSON = /\/api\/(communes|territoires)\/geojson\b/

/**
 * Les messages de console du navigateur qui parlent des contours. D7-4 : une instance sans VM ne fait
 * pas parler le navigateur. Les autres erreurs (fonds MapTiler coupés par les mocks) ne comptent pas.
 *
 * ⚠️ Sous `next dev`, Next REJOUE dans la console du navigateur les journaux du serveur, préfixés
 * d'un badge (`%c%s%c`, « Server ») : le `console.error` serveur de la page d'accueil (base injoignable
 * en E2E, `signalerSansContours`) y apparaît. Ce n'est pas le navigateur qui parle, et `next start`
 * ne rejoue rien : ces rediffusions sont exclues, le message du code client ne l'est pas.
 */
function journaliserBruitContours(page: Page): string[] {
  const bruit: string[] = []
  page.on('console', (m) => {
    const texte = m.text()
    const rediffusionServeur = texte.startsWith('%c%s%c')
    if ((m.type() === 'error' || m.type() === 'warning') && /contours/i.test(texte) && !rediffusionServeur) bruit.push(texte)
  })
  return bruit
}

test.describe('Accueil : contours en tuiles (backlog-contours-4)', () => {
  test('AC1 : la table, puis les tuiles à sa version ; aucune géométrie GeoJSON', async ({ page }) => {
    await withVersionTuiles(page)
    await mockHomeAPIs(page)
    const chemins = journaliser(page)

    const table = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/territoires/tuiles/table/')
    const tuile = page.waitForRequest((r) => /^\/api\/territoires\/tuiles\/\d+\/\d+\/\d+\/$/.test(new URL(r.url()).pathname))
    await page.goto(withCleanPreview('/territoires'))
    if (await skipIfAccessGateActive(page)) return

    const requeteTable = new URL((await table).url())
    expect(requeteTable.searchParams.get('type')).toBe('com')
    expect(requeteTable.searchParams.get('v')).toBe(MOCK_VERSION_TUILES)
    const requeteTuile = new URL((await tuile).url())
    expect(requeteTuile.searchParams.get('type')).toBe('com')
    expect(requeteTuile.searchParams.get('v')).toBe(MOCK_VERSION_TUILES)

    // Laisse passer les chargements qui suivent la pose de la source.
    await page.waitForTimeout(1000)
    expect(chemins.filter((c) => c.startsWith('/api/territoires/tuiles/table/'))).toHaveLength(1)
    expect(chemins.filter((c) => GEOJSON.test(c))).toEqual([])
  })

  // Story backlog-contours-7-retrait (D7-4, AC8) : plus de chemin GeoJSON. Sans VM, une carte sans
  // contours, aucune requête de géométrie, et aucun message du navigateur sur les contours (le
  // serveur de la page l'a journalisé).
  test('la table en 404 contours-absents : carte sans contours, aucune tuile, aucun GeoJSON, aucun bruit', async ({ page }) => {
    await withVersionTuiles(page)
    await mockHomeAPIs(page)
    // Enregistrée après `mockHomeAPIs` : Playwright essaie la route la plus récente d'abord.
    await page.route(
      (url) => new URL(url).pathname === '/api/territoires/tuiles/table/',
      (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'x', reason: 'contours-absents' }) }),
    )
    const chemins = journaliser(page)
    const bruit = journaliserBruitContours(page)

    const table = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/territoires/tuiles/table/')
    await page.goto(withCleanPreview('/territoires'))
    if (await skipIfAccessGateActive(page)) return
    await table
    await expect(page.locator('canvas.maplibregl-canvas').first()).toBeVisible({ timeout: 15_000 })
    await page.waitForTimeout(1000)
    expect(chemins.filter((c) => /^\/api\/territoires\/tuiles\/\d+\//.test(c))).toEqual([])
    expect(chemins.filter((c) => GEOJSON.test(c))).toEqual([])
    expect(bruit).toEqual([])
  })

  test('sans version servie : aucune requête de table, de tuile ni de GeoJSON, aucun bruit', async ({ page }) => {
    await mockHomeAPIs(page)
    const chemins = journaliser(page)
    const bruit = journaliserBruitContours(page)
    await page.goto(withCleanPreview('/territoires'))
    if (await skipIfAccessGateActive(page)) return
    await expect(page.locator('canvas.maplibregl-canvas').first()).toBeVisible({ timeout: 15_000 })
    await page.waitForTimeout(1000)
    expect(chemins.filter((c) => c.startsWith('/api/territoires/tuiles/'))).toEqual([])
    expect(chemins.filter((c) => GEOJSON.test(c))).toEqual([])
    expect(bruit).toEqual([])
  })
})
