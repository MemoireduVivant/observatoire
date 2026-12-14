// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-chargement-orbes` : la roue reste la roue sans réglage (AC1), et un lien
 * `?preview=` sert l'orbe sans rien écrire (AC8).
 *
 * Surface : le chargement de la carte d'accueil (`<Spinner taille={64} surface="carte-accueil">`),
 * affiché tant que la carte n'a pas reçu son fond. Le fond (OpenFreeMap) est retenu sans réponse :
 * l'événement `load` n'arrive jamais, le chargement reste à l'écran le temps de l'observer.
 *
 * Le morceau de la librairie se reconnaît à son contenu, pas à son nom (haché en production) :
 * `scanMul`, une clé de ses préréglages, n'existe que dans son code. Le nom `OrbeChargement`, lui,
 * figure aussi dans le morceau de `Spinner` (l'`import()` différé), il ne prouverait rien.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockHomeAPIs } from '../helpers/mock-api'

/** Format historique du lien (`base64(encodeURIComponent(JSON))`), toujours lu. */
const lienPreview = (theme: Record<string, unknown>) =>
  encodeURIComponent(Buffer.from(encodeURIComponent(JSON.stringify({ theme })), 'utf8').toString('base64'))

const MARQUEUR_LIBRAIRIE = 'scanMul'

/** Les scripts reçus qui portent le code de la librairie. */
function suivreMorceauxOrbe(page: Page): string[] {
  const morceaux: string[] = []
  page.on('response', async (r) => {
    if (r.request().resourceType() !== 'script') return
    const corps = await r.text().catch(() => '')
    if (corps.includes(MARQUEUR_LIBRAIRIE)) morceaux.push(r.url())
  })
  return morceaux
}

async function ouvrirAccueil(page: Page, preview?: Record<string, unknown>): Promise<void> {
  await mockHomeAPIs(page)
  // Le fond de plan ne répond jamais : la carte reste en chargement.
  await page.route('**/tiles.openfreemap.org/**', () => {})
  await page.goto(preview ? `/?preview=${lienPreview(preview)}` : '/')
}

test('AC1 : sans réglage, la roue de la carte d’accueil, et la librairie n’est jamais téléchargée', async ({ page }) => {
  const morceaux = suivreMorceauxOrbe(page)
  await ouvrirAccueil(page)

  const roue = page.locator('div.animate-spin.border-spinner').first()
  await expect(roue).toBeVisible()
  await expect(roue).toHaveAttribute('aria-hidden', 'true')
  // Laisser le temps à un `import()` fautif de partir.
  await page.waitForTimeout(2_000)
  await expect(page.locator('[data-orbe]')).toHaveCount(0)
  expect(morceaux, 'aucun morceau de thinking-orbs ne doit être téléchargé').toEqual([])
})

test('AC8 : `?preview=` avec `spinner_style: "orbe"` sert l’orbe réglée, décorative', async ({ page }) => {
  const morceaux = suivreMorceauxOrbe(page)
  await ouvrirAccueil(page, { spinner_style: 'orbe', spinner_orbe_etat: 'weaving' })

  const orbe = page.locator('[data-orbe="weaving"]')
  await expect(orbe).toBeVisible()
  await expect(orbe).toHaveAttribute('aria-hidden', 'true')
  await expect(orbe.locator('canvas')).toHaveCount(1)
  await expect(page.locator('div.animate-spin.border-spinner')).toHaveCount(0)
  expect(morceaux.length, 'le morceau de la librairie est téléchargé à la demande').toBeGreaterThan(0)
})
