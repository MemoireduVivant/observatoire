// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-3` (AC2, AC6, AC7, AC9, AC10, AC17, AC22) : le menu de la page sur les
 * deux fiches, à 390 px, sur le harnais sans base (bypass signé, routes de `_fixtures/routes`).
 *
 * La page territoire, avec sections, est mesurée dans `e2e/preview/menu-page-bandeau-3.spec.ts`.
 * Ici : la barre est là, le cadre « Filtres » de la page a disparu, le menu s'ouvre nommé par le
 * nom de la fiche, porte le résumé des filtres et son pied, ne déborde pas, et se ferme par Escape
 * en rendant le focus au bouton.
 */
import { test, expect } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'

test.describe.configure({ timeout: 150_000 })

for (const id of ['fiche-espece', 'fiche-taxon']) {
  const route = ROUTES_VISITEUR.find((r) => r.id === id)!

  test(`${id} à 390 px : la barre à la place du cadre « Filtres », et le menu de la page`, async ({ page }) => {
    const skip = raisonDeSkip(route)
    test.skip(skip !== null, skip ?? '')
    await route.preparer(page)

    const declencheur = page.getByTestId('menu-page-trigger')
    await expect(declencheur).toBeVisible({ timeout: 25_000 })
    await expect(declencheur).toHaveAccessibleName(/^Menu de la page/)
    // Le cadre « Filtres » de la page est masqué sous 1024 px (D3-9) ; pas de bouton Sommaire flottant.
    await expect(page.getByTestId('fiche-zone-filtres')).toBeHidden()
    await expect(page.locator('[data-testid="filter-sheet-trigger"]:visible')).toHaveCount(0)
    await expect(page.locator('[data-testid="section-toc-trigger"]:visible')).toHaveCount(0)

    const titre = ((await page.getByRole('heading', { level: 1 }).first().textContent()) ?? '').trim()
    await declencheur.click()
    const menu = page.getByTestId('menu-page')
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('heading', { level: 2 }).first()).toHaveText(titre)
    await expect(page.getByTestId('menu-page-close')).toHaveAccessibleName('Fermer le menu')
    await expect(menu.getByTestId('filter-sheet-close-footer')).toBeVisible()
    const coupables = await collectOverflowers(page)
    expect(coupables, formaterCoupables(coupables, `${id} : menu ouvert @390`)).toHaveLength(0)

    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(declencheur).toBeFocused()
  })
}
