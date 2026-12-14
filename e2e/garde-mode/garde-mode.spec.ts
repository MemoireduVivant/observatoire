// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E « garde des mondes désactivés » — story 12-1 (AC3, Tests §4).
 *
 * Serveur dédié `APP_MODE=territoire` (playwright.garde-mode.config.ts) : le monde
 * Espèces est désactivé. On vérifie SANS DB ni bypass (la garde redirige avant
 * tout accès DB) :
 *   - les pages du monde Espèces → 307 vers /territoires (JAMAIS 308) ;
 *   - le monde actif (territoires) répond sans redirection de garde ;
 *   - les routes API de données restent OUVERTES (pas de garde de mode).
 *
 * ⚠️ `trailingSlash: true` : on vise les URLs avec slash final pour éviter le 308
 * de normalisation Next AVANT la garde de page.
 */
import { test, expect } from '@playwright/test'

// Pages du monde Espèces (slash final). Les `cd_ref` importent peu : la garde
// redirige avant la résolution d'identité.
const ESPECE_PATHS = ['/espece/60585/', '/taxon/famille/187219/', '/especes/']

test.describe('Garde-mode territoire — monde Espèces désactivé', () => {
  for (const path of ESPECE_PATHS) {
    test(`${path} → 307 vers /territoires/ canonique (jamais 308)`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 })
      expect(res.status()).toBe(307)
      expect(res.status()).not.toBe(308)
      // URL canonique slash final (P2) — évite le double hop 307→308 sous trailingSlash.
      expect(res.headers()['location']).toMatch(/\/territoires\/(\?|$)/)
    })
  }

  test('le monde actif /territoires/ répond sans redirection de garde', async ({ request }) => {
    const res = await request.get('/territoires/', { maxRedirects: 0 })
    expect(res.status()).toBe(200)
  })

  test('les routes API de données restent ouvertes (pas de garde)', async ({ request }) => {
    // Sans DB la route peut répondre 200/404/500 — l'essentiel : PAS un 307 de garde.
    const res = await request.get('/api/especes/60585/stats/', { maxRedirects: 0 })
    expect(res.status()).not.toBe(307)
  })

  test('la racine / redirige (307) vers le monde actif /territoires', async ({ request }) => {
    const res = await request.get('/', { maxRedirects: 0 })
    expect(res.status()).toBe(307)
    expect(res.headers()['location']).toMatch(/\/territoires/)
  })
})
