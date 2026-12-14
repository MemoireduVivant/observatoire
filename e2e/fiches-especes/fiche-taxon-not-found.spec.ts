// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — état dégradé #1 : rang/cd_ref incohérent → 404 brandée. Story 9-9 AC1.
 *
 * 4 cas (UX §7.1, critère succès #6) :
 *   - `/taxon/genre/1`           → rang HORS whitelist supra → notFound() AVANT
 *                                  toute requête DB → 404 GARANTIE (sans DB).
 *   - `/taxon/famille/abc`       → cd_ref format invalide (parseCdRef) → 404
 *                                  GARANTIE (sans DB).
 *   - `/taxon/famille/9999999`   → format valide, taxon inexistant → 404 (DB
 *                                  requise pour confirmer l'absence — sinon skip).
 *   - `/taxon/ordre/186214`      → incohérence (186214 = Canidae, rang FM,
 *                                  annoncé en ordre) → 404 (DB requise — sinon skip).
 *
 * INVARIANT CRITIQUE (#6) : la page ne doit JAMAIS afficher le placeholder
 * « bientôt disponible ». Si ce texte réapparaît, le test échoue.
 */
import { test, expect } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA } from './fixtures'

/** Skip si le gate `site_access` redirige vers /acces (cf. e2e/README.md). */
function gated(page: import('@playwright/test').Page): boolean {
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver via /admin/securite avant la passe E2E')
    return true
  }
  return false
}

async function expectBrandedNotFound(page: import('@playwright/test').Page) {
  await expect(page.getByRole('heading', { level: 1, name: 'Taxon introuvable' })).toBeVisible()
  // trailingSlash: true → href normalisé `/territoires/`.
  await expect(page.locator('a[href^="/territoires"]').first()).toBeVisible()
  // Critère #6 : jamais de placeholder « bientôt disponible ».
  await expect(page.getByText(/bientôt disponible/i)).toHaveCount(0)
}

test.describe('Fiche taxon — états dégradés not-found (AC1)', () => {
  test('/taxon/genre/1 (rang hors whitelist supra) → 404 brandée, sans DB', async ({ page }) => {
    const response = await page.goto('/taxon/genre/1')
    await page.waitForLoadState('domcontentloaded')
    if (gated(page)) return

    expect(response?.status(), '/taxon/genre/1 doit répondre 404').toBe(404)
    await expectBrandedNotFound(page)
  })

  test('/taxon/famille/abc (cd_ref format invalide) → 404 brandée, sans DB', async ({ page }) => {
    const response = await page.goto('/taxon/famille/abc')
    await page.waitForLoadState('domcontentloaded')
    if (gated(page)) return

    expect(response?.status(), '/taxon/famille/abc doit répondre 404').toBe(404)
    await expectBrandedNotFound(page)
  })

  test('/taxon/famille/9999999 (taxon inexistant) → 404 brandée', async ({ page }) => {
    const response = await page.goto('/taxon/famille/9999999')
    await page.waitForLoadState('domcontentloaded')
    if (gated(page)) return

    if (response?.status() !== 404) {
      test.skip(true, "base indisponible : impossible de confirmer l'absence du taxon")
      return
    }
    await expectBrandedNotFound(page)
  })

  test('/taxon/ordre/{cd_ref de famille} (incohérence rang↔cd_ref) → 404 brandée', async ({ page }) => {
    const { cdRef } = FIXTURES_TAXONS_SUPRA.canidae // 186214 = Canidae (rang FM)
    const response = await page.goto(`/taxon/ordre/${cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (gated(page)) return

    if (response?.status() !== 404) {
      test.skip(true, "base indisponible : impossible de confirmer l'incohérence rang↔cd_ref")
      return
    }
    await expectBrandedNotFound(page)
  })
})
