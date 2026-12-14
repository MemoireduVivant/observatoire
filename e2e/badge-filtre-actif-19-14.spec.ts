// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests E2E — badge de filtres actifs du bandeau KPI (`ZoneDashboards.tsx`).
 *
 * ⚠️ Révise la story 19-14 : le bandeau KPI utilisait un markup inline « toujours-visible »
 * (fin du hover trap). Décision produit ultérieure — PARITÉ STRICTE avec les ~34 autres badges
 * de stats : le bandeau KPI DÉLÈGUE désormais au cœur partagé `FilterCountBadgeView`
 * (hover + `focus-within`). Le détail « Filtres : … » n'est donc plus une étiquette permanente
 * qui flotte sur les KPI ; il n'apparaît qu'au survol/focus, exactement comme les cartes
 * graphiques. Ce spec verrouille le NOUVEAU contrat :
 *  - AU REPOS (aucun filtre) : le badge est ABSENT — `[data-testid="kpi-filter-badge"]`
 *    n'est pas monté (`kpiActiveFilterDetails.length === 0`) → grille calme ;
 *  - FILTRE ACTIF : la puce compteur est visible, mais le détail + la croix « effacer »
 *    restent masqués (`opacity-0 pointer-events-none`) TANT QU'IL N'Y A PAS survol/focus ;
 *  - AU SURVOL : le détail « Filtres : » + la croix apparaissent ;
 *  - clic sur la croix → le filtre est effacé (badge de nouveau absent).
 *
 * Le filtre est semé via l'URL (`?selectedMois=6` restauré par `applyFiltersFromURL`
 * dans `useTerritoireData`) plutôt que par un clic sur un graphe Nivo — déterministe,
 * sans dépendre du rendu interne d'une viz.
 *
 * Servi SANS DB via les mocks `mockTerritoireAPIs` + `withCleanPreview` (cf.
 * e2e/helpers/mock-api.ts), comme `e2e/dashboards.spec.ts`.
 */
import { test, expect } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM, withCleanPreview } from './helpers/mock-api'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const URL_AU_REPOS = withCleanPreview(`/territoire/${TYPE}/${CODE}`)
// `?selectedMois=6` → restauré en `selectedMois: [6]` par applyFiltersFromURL (juin).
const URL_FILTRE_MOIS = withCleanPreview(`/territoire/${TYPE}/${CODE}?selectedMois=6`)

const BADGE = '[data-testid="kpi-filter-badge"]'
const CROIX_TITLE = 'Supprimer le filtre Mois'

test.describe('badge filtre KPI — parité survol avec les autres stats', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
  })

  test('au repos (aucun filtre), aucun badge n\'est rendu', async ({ page }) => {
    await page.goto(URL_AU_REPOS)
    await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })

    // Pas de badge au repos → grille calme. Le conteneur n'est pas monté.
    await expect(page.locator(BADGE)).toHaveCount(0)
  })

  test('filtre actif → détail masqué au repos, révélé au survol, clic croix → filtre effacé', async ({ page }) => {
    await page.goto(URL_FILTRE_MOIS)
    await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })

    const badge = page.locator(BADGE)
    // La puce compteur est visible dès qu'un filtre est actif (selectedMois=[6]).
    await expect(badge).toBeVisible({ timeout: 15_000 })

    // Parité stats : le détail est masqué par `opacity-0` au repos (Playwright traite opacity:0
    // comme VISIBLE — on assertit donc l'opacité calculée du popover, pas sa visibilité).
    const popover = badge.locator('div.absolute.top-full')
    await expect(popover).toHaveCSS('opacity', '0')

    // AU SURVOL de la puce → le popover passe à opacity 1, détail + croix « effacer » apparaissent.
    await badge.hover()
    await expect(popover).toHaveCSS('opacity', '1')
    await expect(badge.getByText('Filtres :')).toBeVisible()
    const croix = badge.getByTitle(CROIX_TITLE)
    await expect(croix).toBeVisible()

    // Clic sur la croix → removeFilter(selectedMois) → badge de nouveau absent.
    await croix.click()
    await expect(page.locator(BADGE)).toHaveCount(0)
  })
})
