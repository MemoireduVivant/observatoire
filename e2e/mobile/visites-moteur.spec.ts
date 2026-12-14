// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-1-moteur` (D1-16, AC10) : sur le gabarit `petit` (390 × 844), la bulle est
 * une feuille en bas d'écran qui ne recouvre jamais la cible.
 *
 * Même serveur et même parcours de test que `e2e/visites/moteur.spec.ts`.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockHomeAPIs } from '../helpers/mock-api'

async function poserCibles(page: Page) {
  await page.evaluate(() => {
    const zone = document.createElement('div')
    zone.style.cssText = 'position:fixed;top:96px;left:16px;z-index:40;display:flex;gap:8px'
    for (const n of [1, 2, 3]) {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = `Cible ${n}`
      b.setAttribute('data-tour', `visite-test-${n}`)
      b.style.cssText = 'min-height:44px;padding:0 12px;background:#eee;border-radius:6px'
      zone.appendChild(b)
    }
    document.body.appendChild(zone)
  })
}

test('AC10 · gabarit petit : feuille basse, rectangles de la bulle et de la cible disjoints', async ({ page }) => {
  await mockHomeAPIs(page)
  await page.goto('/visite/moteur/')
  await poserCibles(page)

  const bulle = page.locator('.driver-popover')
  await expect(bulle).toBeVisible()
  await expect(bulle).toHaveClass(/obs-visite-feuille/)

  const b = (await bulle.boundingBox())!
  const c = (await page.locator('[data-tour="visite-test-1"]').boundingBox())!
  const disjoints = b.y >= c.y + c.height || c.y >= b.y + b.height || b.x >= c.x + c.width || c.x >= b.x + b.width
  expect(disjoints, `bulle ${JSON.stringify(b)} / cible ${JSON.stringify(c)}`).toBe(true)

  // Feuille au ras du bas de l'écran, sur toute la largeur UTILE : une boîte `fixed` se mesure sur
  // la fenêtre sans sa barre de défilement, d'où `clientWidth` et pas la largeur du viewport.
  const vp = page.viewportSize()!
  const largeurUtile = await page.evaluate(() => document.documentElement.clientWidth)
  expect(Math.round(b.y + b.height)).toBeGreaterThanOrEqual(vp.height - 1)
  expect(Math.round(b.x)).toBe(0)
  expect(Math.round(b.width)).toBeGreaterThanOrEqual(largeurUtile - 1)

  // Zones à toucher de 44 px au moins.
  for (const nom of ['Quitter', 'Passer']) {
    const r = (await bulle.getByRole('button', { name: nom }).boundingBox())!
    expect(r.height).toBeGreaterThanOrEqual(44)
  }
})
