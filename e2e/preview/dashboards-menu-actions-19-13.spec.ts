// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests E2E : menu d'actions des cartes de la fiche territoire TOUJOURS visible (story 19-13).
 *
 * Détaché de `e2e/dashboards.spec.ts` le 2026-10-05 (story
 * `backlog-e2e-reprise-1-preview-inerte`). Le menu « Options d'export » n'est rendu que si les
 * `chart_*` sont activés, ce que `DEFAULT_ADMIN_CONFIG` ne fait pas : `withCleanPreview` les
 * allume, et `?preview=` n'est opérant que sur le serveur bac à sable
 * (`playwright.preview.config.ts`).
 *
 * Garde de régression : avant 19-13, le menu d'actions (`ChartExportButton` partagé) vivait dans
 * un wrapper `hidden group-hover:block` → `display:none` au repos, donc invisible SANS survol (et
 * de facto inaccessible au tactile, où le hover n'existe pas). Parité avec la fiche, qui rend déjà
 * `{actions}` en permanence (FichePromotedChartCard:235). Ces assertions échouent sur le code
 * d'avant (élément non visible sans hover) et passent après.
 */
import { test, expect } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM, withCleanPreview } from '../helpers/mock-api'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const TERRITOIRE_URL = withCleanPreview(`/territoire/${TYPE}/${CODE}`)

test.describe('Dashboards — menu d\'actions toujours visible (19-13)', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
    await page.goto(TERRITOIRE_URL)
    await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })
  })

  test('AC1 — le menu d\'actions d\'une carte graphique est visible SANS hover (parité fiche)', async ({ page }) => {
    const phenoCard = page.locator('.modern-card', { hasText: 'Phénologie mensuelle' })
    await expect(phenoCard.getByLabel("Options d'export")).toBeVisible({ timeout: 15_000 })
  })

  test('AC2 — le menu d\'actions de la carte des observations est visible SANS hover', async ({ page }) => {
    // `cartePointages` (kind:'map') n'est PAS defaultVisible → l'activer via son toggle d'abord,
    // puis vérifier que le menu d'actions du `MapCard` est rendu en PERMANENCE (ZoneDashboards:163).
    await page.getByRole('button', { name: 'Carte des observations' }).first().click()
    const mapCard = page.locator('.modern-card', { hasText: 'Carte des observations' })
    await expect(mapCard.getByLabel("Options d'export")).toBeVisible({ timeout: 15_000 })
  })
})
