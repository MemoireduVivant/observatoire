// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — la table « Espèces de ce taxon » est PILOTABLE dans le chipset (story 18-26).
 *
 * Avant 18-26, `fiche.especes` était `userToggleable:false` : son toggle « Visible par défaut »
 * admin était INERTE et le visiteur ne pouvait pas la masquer/afficher. Cette story la fait entrer
 * dans la machinerie chipset/`visibleStats` (défaut par contexte 18-22) TOUT EN la gardant rendue
 * par son slot pleine largeur séparé (HORS de la grille de graphes).
 *
 * Verrouille, sans DB (bypass `obs_e2e_bypass`), sur une fiche TAXON :
 *  - AC2 : un chip « Espèces de ce taxon » est présent dans l'encart « Statistiques » ;
 *  - AC4 : toggler OFF masque la table (`data-section-key="especes"`), ON la réaffiche ;
 *  - AC7 : la table est visible par défaut au 1ᵉʳ rendu (défaut-on taxon).
 *
 * @story 18-26-especes-de-ce-taxon-pilotable-chipset
 * @invariant data-testid="fiche-stats-toggle" (chipset) · data-section-key="especes" (table)
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs, type TaxonEspeceSeed } from './fixtures'

const TAX = FIXTURES_TAXONS_SUPRA.canidae

// Quelques espèces descendantes → la table « Espèces de ce taxon » a de la matière à rendre.
const ESPECES_SEED: TaxonEspeceSeed[] = [
  { cdRef: 60577, nomVern: 'Renard roux', nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 320, lrCode: 'LC' },
  { cdRef: 60585, nomVern: 'Chien viverrin', nomValide: 'Nyctereutes procyonoides', group2: 'Mammifères', nbObs: 12 },
  { cdRef: 60590, nomVern: 'Loup gris', nomValide: 'Canis lupus', group2: 'Mammifères', nbObs: 8, lrCode: 'VU', protege: true },
]

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('Table « Espèces de ce taxon » pilotable au chipset (story 18-26)', () => {
  test('chip présent + défaut-on ; toggle OFF masque la table, ON la réaffiche', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, { especes: ESPECES_SEED })

    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // AC2 — le chip « Espèces de ce taxon » figure dans l'encart « Statistiques ».
    const chip = chipset.getByText('Espèces de ce taxon', { exact: true })
    await expect(chip).toBeVisible()

    // AC7 — défaut-on : la table est présente au 1ᵉʳ rendu (section dédiée, hors grille de graphes).
    const table = page.locator('[data-section-key="especes"]')
    await expect(table).toBeVisible()

    // AC4 — toggle OFF : le chip actif porte un bouton « Retirer … » → la table disparaît.
    await chipset.getByRole('button', { name: 'Retirer Espèces de ce taxon' }).click()
    await expect(table).toHaveCount(0)
    // Le chip bascule en inactif (« Afficher … ») — toujours énumérable.
    const reAdd = chipset.getByRole('button', { name: 'Afficher Espèces de ce taxon' })
    await expect(reAdd).toBeVisible()

    // AC4 — toggle ON : la table réapparaît à sa position.
    await reAdd.click()
    await expect(page.locator('[data-section-key="especes"]')).toBeVisible()
  })
})
