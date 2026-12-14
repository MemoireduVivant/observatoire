// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — état dégradé #2 : taxon mono-espèce → fiche NORMALE. Story 9-9 AC2 (UX §7.2).
 *
 * Un taxon valide dont une seule espèce a des obs sur le périmètre rend une
 * fiche taxon normale : bloc « Espèces de ce taxon (1) » à 1 ligne, KPI, phéno,
 * carte. AUCUN redirect (on reste sur `/taxon/famille/X`, pas téléporté sur
 * l'espèce — prévisibilité d'URL) et AUCUNE bannière spéciale.
 */
import { test, expect } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'

const FAM = FIXTURES_TAXONS_SUPRA.canidae // 186214 = Canidae (rang FM)
const URL = `/taxon/${FAM.rang}/${FAM.cdRef}`

const MONO = [
  { cdRef: 60585, nomVern: 'Renard roux', nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 1200 },
]

test('taxon mono-espèce → fiche normale, 1 ligne, pas de redirect (AC2)', async ({ page }) => {
  await withFicheBypass(page)
  await mockTaxonClientAPIs(page, FAM.rang, FAM.cdRef, {
    stats: { nbObs: 1200, nbEspeces: 1 },
    especes: MONO,
  })

  const response = await page.goto(URL)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return
  }

  expect(response?.status(), 'fiche mono-espèce doit répondre 200').toBe(200)

  // Invariant clé (UX §7.2) : PAS de redirect — on reste sur la fiche famille.
  await expect(page).toHaveURL(new RegExp(`/taxon/${FAM.rang}/${FAM.cdRef}/?$`))

  // En-tête famille + titre « Espèces de ce taxon (1) ». Titre = nom français (18-43).
  await expect(page.getByRole('heading', { level: 1, name: FAM.nomFr })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('heading', { name: /Espèces de ce taxon \(1\)/ })).toBeVisible()

  // Bloc D2 : exactement 1 ligne (desktop table) avec un lien fiche espèce.
  const table = page.locator('[data-section-key="especes"] table')
  await expect(table.locator('tbody tr')).toHaveCount(1)
  await expect(table.locator('a[href^="/espece/60585"]')).toBeVisible()

  // Phéno + carte rendus (fiche normale, pas de fallback DonneesLimitees).
  await expect(page.getByRole('region', { name: 'Section Carte de répartition' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Section Données limitées' })).toHaveCount(0)
})
