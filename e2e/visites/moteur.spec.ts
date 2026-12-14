// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-1-moteur` (AC1, AC2, AC9) : le moteur de visite, sans base.
 *
 * Le serveur de la suite pose `VISITES_INSTANCE=__test__` (`playwright.config.ts`) : le parcours de
 * test `moteur` (`src/content/visites/__fixtures__/test.tsx`) y est servi. Ses ancres
 * `visite-test-*` n'existent sur aucun écran réel : la spec pose elle-même trois boutons dans la
 * page, APRÈS le démarrage, ce qui exerce aussi l'attente d'une ancre qui apparaît après coup.
 *
 * ⛔ Jamais `withCleanPreview` ici : sous `?preview=`, la visite ne démarre pas (D1-17).
 *
 * ⚠️ En local, un serveur déjà lancé sans la variable (le `npm run dev` habituel) répond 404 sur
 * `/visite/moteur/` : le premier test le dit en clair au lieu de laisser les suivants échouer
 * sans explication.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockHomeAPIs } from '../helpers/mock-api'

async function poserCibles(page: Page) {
  await page.evaluate(() => {
    const zone = document.createElement('div')
    zone.id = 'visite-test-cibles'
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

const bulle = (page: Page) => page.locator('.driver-popover')

test.describe('visites · moteur', () => {
  test.beforeEach(async ({ page }) => {
    await mockHomeAPIs(page)
  })

  test('AC2 · /visite/moteur/ répond 307 vers le départ, avec le cookie court et noindex', async ({ page }) => {
    const res = await page.request.get('/visite/moteur/', { maxRedirects: 0 })
    expect(
      res.status(),
      'Le serveur E2E doit tourner avec VISITES_INSTANCE=__test__ (playwright.config.ts). ' +
        'Un `npm run dev` déjà lancé sans la variable est réutilisé par Playwright : arrêtez-le, ' +
        'ou désignez un serveur dédié par PLAYWRIGHT_BASE_URL.',
    ).toBe(307)
    expect(res.headers()['location']).toBe('/territoires/')
    expect(res.headers()['set-cookie']).toMatch(/obs_visite=moteur;.*Max-Age=600/)
    expect(res.headers()['x-robots-tag']).toBe('noindex')

    const inconnu = await page.request.get('/visite/nulle-part/', { maxRedirects: 0 })
    expect(inconnu.status()).toBe(404)
  })

  test('AC1 · sans visite en cours, aucune requête de visite ni de driver.js', async ({ page }) => {
    const urls: string[] = []
    page.on('request', (r) => urls.push(r.url()))
    await page.goto('/territoires/')
    await page.waitForLoadState('load')
    await page.waitForTimeout(1500)
    // Le serveur de développement de Next demande le morceau de l'orchestrateur dès le chargement ;
    // une construction de production, non. Ce test énonce ce que charge un visiteur : en
    // développement (reconnu au portail d'erreurs de Next), il échoue, et c'est attendu.
    test.fail(
      (await page.locator('nextjs-portal').count()) > 0,
      'VISITES-MORCEAU-SOUS-NEXT-DEV : le serveur de développement demande le morceau sans visite',
    )
    expect(urls.length).toBeGreaterThan(0)
    expect(urls.filter((u) => /visite|driver/i.test(u))).toEqual([])
    await expect(bulle(page)).toHaveCount(0)
  })

  test('AC9 · la bulle s’affiche sur l’ancre, « Passer » avance, Échap quitte sans rien laisser', async ({ page }) => {
    await page.goto('/visite/moteur/')
    await expect(page).toHaveURL(/\/territoires\/$/)
    await poserCibles(page)

    await expect(bulle(page)).toBeVisible()
    await expect(bulle(page).locator('.driver-popover-title')).toHaveText('Cliquez sur l’élément mis en valeur.')
    await expect(page.locator('[data-tour="visite-test-1"]')).toHaveClass(/driver-active-element/)
    await expect(bulle(page)).toHaveAttribute('role', 'dialog')
    await expect(bulle(page)).not.toHaveAttribute('aria-modal', /.*/)

    await bulle(page).getByRole('button', { name: 'Passer' }).click()
    await expect(bulle(page).locator('.driver-popover-title')).toHaveText('Regardez cet élément.')
    await expect(page.getByTestId('visite-contenu-riche')).toBeVisible()
    await expect(page.locator('[data-tour="visite-test-2"]')).toHaveClass(/driver-active-element/)

    await page.keyboard.press('Escape')
    await expect(bulle(page)).toHaveCount(0)
    await expect(page.locator('.driver-overlay')).toHaveCount(0)
    await expect(page).toHaveURL(/\/territoires\/$/)
    expect(await page.evaluate(() => window.sessionStorage.getItem('obs-visite:v1'))).toBeNull()
  })

  test('le geste demandé, sur la cible surlignée, fait avancer (la cible reste cliquable)', async ({ page }) => {
    await page.goto('/visite/moteur/')
    await poserCibles(page)
    await expect(bulle(page).locator('.driver-popover-title')).toHaveText('Cliquez sur l’élément mis en valeur.')
    await page.locator('[data-tour="visite-test-1"]').click()
    await expect(bulle(page).locator('.driver-popover-title')).toHaveText('Regardez cet élément.')
    await bulle(page).getByRole('button', { name: 'J’ai vu' }).click()
    await expect(bulle(page).locator('.driver-popover-title')).toHaveText('Choisissez le mois de mai.')
    await bulle(page).getByRole('button', { name: 'Quitter' }).click()
    await expect(bulle(page)).toHaveCount(0)
  })

  test('la progression survit au rechargement de l’onglet', async ({ page }) => {
    await page.goto('/visite/moteur/')
    await poserCibles(page)
    await bulle(page).getByRole('button', { name: 'Passer' }).click()
    await expect(bulle(page).locator('.driver-popover-title')).toHaveText('Regardez cet élément.')
    await page.reload()
    await poserCibles(page)
    await expect(bulle(page).locator('.driver-popover-title')).toHaveText('Regardez cet élément.')
  })
})
