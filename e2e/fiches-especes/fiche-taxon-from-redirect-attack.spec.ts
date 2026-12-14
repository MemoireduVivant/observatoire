// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — sécurité Open Redirect sur `?from=` (fiche taxon). Story 9-9 AC7.
 *
 * `parseFromHref` (Story 8-1, élargi 9-3) whiteliste `/territoire/{type}/{code}`,
 * `/espece/{id}` et `/taxon/{rang}/{id}`. Toute autre valeur (URL externe,
 * chemin admin, pseudo-protocole) est rejetée → le bouton retour retombe sur
 * `/territoires`, et AUCUN lien ne pointe vers la cible malveillante.
 *
 * Les origines légitimes étendues (`/espece/…`, `/taxon/…`) sont préservées :
 * le bouton retour pointe vers l'origine. Servi sans DB via `withFicheBypass`
 * + `mockTaxonClientAPIs`.
 */
import { test, expect } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'

const FAM = FIXTURES_TAXONS_SUPRA.canidae // 186214
const BASE = `/taxon/${FAM.rang}/${FAM.cdRef}`

async function setup(page: import('@playwright/test').Page) {
  await withFicheBypass(page)
  await mockTaxonClientAPIs(page, FAM.rang, FAM.cdRef, {
    stats: { nbObs: 4200, nbEspeces: 2 },
    especes: [{ cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 1200 }],
  })
}

function skipIfGated(page: import('@playwright/test').Page): boolean {
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return true
  }
  return false
}

const ATTACKS = [
  { name: 'URL externe', from: 'https://evil.com', forbidden: 'evil.com' },
  { name: 'chemin admin', from: '/admin/users', forbidden: '/admin/users' },
  { name: 'pseudo-protocole JS', from: 'javascript:alert(1)', forbidden: 'javascript:' },
]

test.describe('Open Redirect via ?from= sur fiche taxon (AC7)', () => {
  for (const attack of ATTACKS) {
    test(`?from=${attack.from} → repli intrinsèque, aucun lien vers la cible`, async ({ page }) => {
      await setup(page)
      await page.goto(`${BASE}?from=${encodeURIComponent(attack.from)}`)
      await page.waitForLoadState('domcontentloaded')
      if (skipIfGated(page)) return

      // Attendre que le bouton retour soit rendu avant de vérifier les absences.
      // ⚠️ Story `backlog-retour-fiche-monde-intrinseque` : une fiche taxon appartient au
      // monde ESPÈCE — son repli est `/especes/`, et le mot « Retour » n'est PAS écrit
      // quand aucune provenance n'a été constatée (D5). L'ancien oracle « Retour aux
      // territoires » figeait précisément le bug S1.
      const fallback = page.getByTestId('fiche-back-link')
      await expect(fallback).toBeVisible({ timeout: 15_000 })
      await expect(fallback).toHaveAttribute('href', /^\/especes\/?$/)
      await expect(fallback).toContainText(/Toutes les espèces/i)

      // Invariant 1 : aucun <a> ne pointe vers la cible malveillante.
      await expect(
        page.locator(`a[href*="${attack.forbidden}"]`),
        `Aucun <a> ne doit pointer vers ${attack.forbidden}`,
      ).toHaveCount(0)
    })
  }

  test('?from=/espece/60585 (origine légitime étendue 9-3) → bouton retour vers l\'espèce', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}?from=${encodeURIComponent('/espece/60585')}`)
    await page.waitForLoadState('domcontentloaded')
    if (skipIfGated(page)) return

    // Bouton retour (libellé contextuel « Retour à l'espèce ») → origine (trailingSlash toléré).
    const back = page.getByRole('link', { name: "Retour à l'espèce" })
    await expect(back).toBeVisible({ timeout: 15_000 })
    await expect(back).toHaveAttribute('href', /^\/espece\/60585\/?$/)
  })

  test('?from=/taxon/classe/186206 (origine légitime étendue 9-3) → bouton retour vers le taxon', async ({ page }) => {
    await setup(page)
    await page.goto(`${BASE}?from=${encodeURIComponent('/taxon/classe/186206')}`)
    await page.waitForLoadState('domcontentloaded')
    if (skipIfGated(page)) return

    // Bouton retour (libellé contextuel « Retour à la classe ») → origine (trailingSlash toléré).
    const back = page.getByRole('link', { name: 'Retour à la classe' })
    await expect(back).toBeVisible({ timeout: 15_000 })
    await expect(back).toHaveAttribute('href', /^\/taxon\/classe\/186206\/?$/)
  })
})
