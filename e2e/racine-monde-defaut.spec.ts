// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — atterrissage de la racine `/` (story backlog-monde-par-defaut-url-racine, AC17).
 *
 * ⚠️ **LA BRANCHE UTILE N'EST PAS COUVRABLE ICI, ET NE LE SERA PAS.** Le serveur Playwright
 * tourne **sans base de données** ⇒ `fetchDefaultWorldFromDb()` part au catch ⇒
 * `getDefaultWorld()` rend TOUJOURS `'territoire'`. Ce fichier ne prouve donc QUE le chemin
 * par défaut (statu quo) et l'absence de régression sur la forme de la redirection.
 *
 * La preuve du chemin « préférence honorée » est **UNITAIRE** et seulement là :
 * `src/lib/__tests__/appMode.test.ts` (AC1.2 + AC2.1). Précédent explicite du projet : le
 * shim `share_menu` (« sa seule preuve est unitaire — ne pas croire un E2E vert sur ce
 * point »). Ne pas lire le vert de ce fichier comme « le réglage marche ».
 */
import { test, expect } from '@playwright/test'

test.describe('Racine `/` — monde servi par défaut (sans DB)', () => {
  test('redirige en 307 vers /territoires/ canonique (jamais 308)', async ({ request }) => {
    const res = await request.get('/', { maxRedirects: 0 })

    // D8 : 307, jamais 308 — la cible est pilotée par l'admin, donc jamais permanente.
    expect(res.status()).toBe(307)
    expect(res.status()).not.toBe(308)
    // Slash final = URL canonique : évite le double hop 307 → 308 de normalisation Next.
    expect(res.headers()['location']).toMatch(/\/territoires\/(\?|$)/)
  })

  test('préserve la query string (non-régression AC4.4)', async ({ request }) => {
    const res = await request.get('/?preview=xyz', { maxRedirects: 0 })

    expect(res.status()).toBe(307)
    expect(res.headers()['location']).toContain('preview=xyz')
  })

  test('la navigation aboutit bien sur la home Territoires', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/territoires\/?$/)
  })
})
