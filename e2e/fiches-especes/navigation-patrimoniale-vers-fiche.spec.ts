// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — Parcours `ListePatrimoniale → fiche espèce → retour` (régression critique).
 * Story 8-9 AC3. Verrouille AC2 de la Story 8-3 : le clic sur l'icône fiche NE
 * DOIT PAS appliquer le filtre Zustand `selectedEspece` (stopPropagation sur la
 * cellule Fiche), alors qu'un clic sur le reste de la ligne DOIT l'appliquer.
 *
 * Entièrement testable sans DB : le store Zustand est un singleton module qui
 * persiste à travers la navigation SPA (Next <Link> + back), donc le contrat
 * "pas de filtre fuité par l'icône" se vérifie même si la fiche elle-même
 * renvoie 404 faute de DB (cf. fixtures.ts).
 */
import { test, expect } from '@playwright/test'
import { withCleanPreview } from '../helpers/mock-api'
import { handleGateRedirect } from '../helpers/skip-helpers'
import { FIXTURES_ESPECES, FIXTURES_TERRITOIRES, mockTerritoireWithSpecies } from './fixtures'

const LUTRA = FIXTURES_ESPECES.lutraLutra
const VULPES = FIXTURES_ESPECES.vulpesVulpes
const { type, code } = FIXTURES_TERRITOIRES.baieDeSomme

// Lutra (LR VU) est patrimoniale ; Vulpes (sans statut) ne l'est pas → seule
// Lutra apparaît dans la table patrimoniale.
const SEED = [
  { ...VULPES, nbObs: 800 },
  { ...LUTRA, nbObs: 120, lrCode: 'VU' },
]

/** Pastille de filtre actif `Espèce:` (FilterBar, label avec deux-points distinctif). */
function especePill(page: import('@playwright/test').Page) {
  // « Espèce : » avec espace INSÉCABLE avant les deux-points (typographie française,
  // `ActiveFilterChips`, 18-21 `3b9d4abd`) : la forme « Espèce: » ne correspond plus à rien, et
  // les `toHaveCount(0)` ci-dessous passaient à vide avec elle.
  return page.getByText('Espèce\u00a0:', { exact: true })
}

test.describe('Navigation ListePatrimoniale → fiche (AC3 — régression filtre Zustand)', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireWithSpecies(page, type, code, SEED)
    await page.goto(withCleanPreview(`/territoire/${type}/${code}`))
    await page.waitForLoadState('domcontentloaded')
  })

  test("le clic sur l'icône fiche n'applique PAS le filtre selectedEspece, puis le clic ligne l'applique", async ({ page }) => {
    if (!handleGateRedirect(page, { name: 'territoire', url: `/territoire/${type}/${code}`, skipIfGated: true })) return

    const table = page.locator('[data-stat-key="listePatrimoniale"]')
    await table.waitFor({ state: 'visible', timeout: 20_000 })

    const ficheLink = table.locator(`a[href^="/espece/${LUTRA.cdRef}"]`).first()
    await expect(ficheLink).toBeVisible({ timeout: 15_000 })

    // Aucun filtre actif au départ.
    await expect(especePill(page)).toHaveCount(0)

    // ── Clic ICÔNE FICHE → navigation, SANS appliquer selectedEspece ──────────
    await ficheLink.click()
    // `trailingSlash: true` → slash optionnel avant la query.
    await page.waitForURL(new RegExp(`/espece/${LUTRA.cdRef}/?\\?from=`))
    expect(page.url()).toContain(`/espece/${LUTRA.cdRef}`)

    // Retour territoire (back SPA, le store persiste).
    await page.goBack()
    await page.waitForURL(new RegExp(`/territoire/${type}/${code}`))
    await expect(table).toBeVisible({ timeout: 20_000 })

    // RÉGRESSION : la pastille `Espèce:` ne doit PAS être apparue (icône = stopPropagation).
    await expect(especePill(page)).toHaveCount(0)
    expect(page.url()).not.toContain('/espece/')

    // ── Clic LIGNE (hors icône) → applique selectedEspece, SANS navigation ────
    const row = table.locator('tbody tr', { hasText: LUTRA.nomScientifique }).first()
    // Cellule du nom vernaculaire (1re cellule), à l'écart de la cellule Fiche.
    await row.locator('td').filter({ hasText: LUTRA.nomVern }).first().click()

    await expect(especePill(page)).toBeVisible({ timeout: 10_000 })
    // Toujours sur le territoire : aucune navigation vers la fiche.
    expect(page.url()).not.toContain('/espece/')
    await expect(table).toBeVisible()
  })
})
