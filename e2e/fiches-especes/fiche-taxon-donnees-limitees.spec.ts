// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — état dégradé #3 : taxon 0 / < 5 obs → fallback `<DonneesLimitees>`.
 * Story 9-9 AC3 (UX §7.3, seuil DONNEES_LIMITEES_THRESHOLD = 5).
 *
 * Identité + fil d'Ariane TOUJOURS rendus ; blocs stats/espèces/carte remplacés
 * par `<DonneesLimitees>` au texte adapté grain taxon (« Aucune espèce de la
 * famille … » pour 0 obs, « ne totalisent que N observations » pour < 5).
 * Parcours servi sans DB via `withFicheBypass` + `mockTaxonClientAPIs`.
 */
import { test, expect } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'

const FAM = FIXTURES_TAXONS_SUPRA.canidae
const URL = `/taxon/${FAM.rang}/${FAM.cdRef}`

async function gotoOrSkip(page: import('@playwright/test').Page) {
  await page.goto(URL)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

async function expectIdentiteEtFil(page: import('@playwright/test').Page) {
  // Titre = nom français (18-43) ; latin conservé en secondaire.
  await expect(page.getByRole('heading', { level: 1, name: FAM.nomFr })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('navigation', { name: "Fil d'Ariane taxonomique" })).toBeVisible()
}

async function expectNoStatsNoCarte(page: import('@playwright/test').Page) {
  await expect(page.getByRole('region', { name: 'Section Statistiques' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Section Carte de répartition' })).toHaveCount(0)
  await expect(page.locator('canvas.maplibregl-canvas')).toHaveCount(0)
  // Bloc D2 espèces masqué quand donneesLimitees (FicheTaxonSupraContent condition !donneesLimitees).
  await expect(page.locator('[data-section-key="especes"]')).toHaveCount(0)
}

test('taxon < 5 obs → DonneesLimitees grain taxon, identité + fil conservés (AC3)', async ({ page }) => {
  await withFicheBypass(page)
  await mockTaxonClientAPIs(page, FAM.rang, FAM.cdRef, {
    stats: { nbObs: 3, nbEspeces: 1 },
    especes: [{ cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 3 }],
  })

  if (!(await gotoOrSkip(page))) return

  await expectIdentiteEtFil(page)
  const limitees = page.getByRole('region', { name: 'Section Données limitées' })
  await expect(limitees).toBeVisible()
  await expect(limitees.getByText(/ne totalisent que 3 observations/i)).toBeVisible()
  await expectNoStatsNoCarte(page)
})

test('taxon 0 obs → DonneesLimitees « Aucune espèce de la … » (AC3)', async ({ page }) => {
  await withFicheBypass(page)
  await mockTaxonClientAPIs(page, FAM.rang, FAM.cdRef, {
    stats: { nbObs: 0, nbEspeces: 0 },
    especes: [],
  })

  if (!(await gotoOrSkip(page))) return

  await expectIdentiteEtFil(page)
  const limitees = page.getByRole('region', { name: 'Section Données limitées' })
  await expect(limitees).toBeVisible()
  await expect(limitees.getByText(/Aucune espèce de la/i)).toBeVisible()
  await expectNoStatsNoCarte(page)
})
