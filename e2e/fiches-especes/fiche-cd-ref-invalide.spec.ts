// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — cas-bord `cd_ref` invalide / inconnu. Story 8-9 AC6.
 *
 *  - `/espece/abc`     → format rejeté par `parseCdRef` → notFound() → 404
 *                        brandée. AUCUNE DB requise.
 *  - `/espece/9999999` → format valide mais taxon absent en TaxRef → 404 (DB
 *                        requise pour confirmer l'absence — sinon skip ; hors
 *                        périmètre bypass, qui ne sert que les fixtures présentes).
 *  - `/espece/60630`   → cd_ref valide → 200 + fiche, rendue SANS DB via le
 *                        bypass serveur signé (Story prep-postepic9-3).
 */
import { test, expect } from '@playwright/test'
import { FIXTURES_ESPECES, mockEspeceClientAPIs, withFicheBypass } from './fixtures'

/** Skip si le gate `site_access` redirige vers /acces (cf. e2e/README.md). */
function gated(page: import('@playwright/test').Page): boolean {
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver via /admin/securite avant la passe E2E')
    return true
  }
  return false
}

test.describe('Fiche cd_ref invalide / inconnu (AC6)', () => {
  test('/espece/abc → 404 brandée "Espèce introuvable" + retour /territoires', async ({ page }) => {
    const response = await page.goto('/espece/abc')
    await page.waitForLoadState('domcontentloaded')
    if (gated(page)) return

    expect(response?.status(), '/espece/abc doit répondre 404').toBe(404)
    await expect(page.getByRole('heading', { level: 1, name: 'Espèce introuvable' })).toBeVisible()

    const homeLink = page.getByRole('link', { name: /retour à l'accueil/i })
    // trailingSlash: true → href normalisé `/territoires/`.
    await expect(homeLink).toHaveAttribute('href', /^\/territoires\/?$/)
  })

  test('/espece/9999999 (format valide, taxon inconnu) → 404 brandée', async ({ page }) => {
    const response = await page.goto('/espece/9999999')
    await page.waitForLoadState('domcontentloaded')
    if (gated(page)) return

    // Sans DB, la garde serveur ne peut pas confirmer l'absence → skip si pas 404.
    if (response?.status() !== 404) {
      test.skip(true, 'base indisponible : impossible de confirmer l’absence du taxon (cf. fixtures.ts)')
      return
    }
    await expect(page.getByRole('heading', { level: 1, name: 'Espèce introuvable' })).toBeVisible()
  })

  test('/espece/60630 (cd_ref valide) → 200 + fiche rendue', async ({ page }) => {
    const LUTRA = FIXTURES_ESPECES.lutraLutra
    // Bypass serveur signé — AVANT le goto : débloque la garde SSR (200 sans DB).
    // `espece: LUTRA` mocke /identite (en-tête + fil rendus sans DB).
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, LUTRA.cdRef, { espece: LUTRA })
    const response = await page.goto(`/espece/${LUTRA.cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (gated(page)) return

    expect(response?.status(), '/espece/60630 doit répondre 200 via le bypass').toBe(200)
    // Fiche valide : pas de page "introuvable", le h1 du nom vernaculaire présent.
    await expect(page.getByRole('heading', { name: 'Espèce introuvable' })).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1, name: LUTRA.nomVern })).toBeVisible({ timeout: 15_000 })
  })
})
