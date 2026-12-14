// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-7` (AC2 à AC16) : le menu des deux accueils est le dialogue du menu de la
 * page, à 390 et 834 px, sur le harnais sans base (routes de `_fixtures/routes`).
 *
 * Ici : un seul bouton « Menu » dans l'en-tête, son nom dit le nombre de filtres ; le menu s'ouvre
 * nommé par son titre, sur la surface du tenant, avec un seul X ; la liste défile jusqu'à sa
 * dernière ligne sans passer sous le pied ; aucun débordement ; Escape et le X rendent le focus
 * au bouton ; sur `/especes`, « Modifier les filtres » ouvre l'écran « Filtres » et « Voir N
 * espèces » ferme. À 1024 px, le menu ouvert se ferme (D3-13, que `/especes` n'avait pas).
 *
 * ⛔ Pas de contrôle visuel ici : le contrôle à l'œil (AC16) juge la forme.
 */
import { test, expect, type Page } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { attendreAnimations } from './_fixtures/feuillePartager'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'

test.describe.configure({ timeout: 150_000 })

const ACCUEILS = [
  { id: 'accueil-territoire', ancre: 'accueil.tiroir', menu: '#mobile-menu-panel', titre: 'Menu' },
  { id: 'accueil-espece', ancre: 'especes.tiroir', menu: '#especes-mobile-drawer', titre: 'Espèces' },
] as const

/** Le défileur de la liste du menu : la liste des zones (`Sidebar`) ou celle des espèces. */
async function defileurDeListe(page: Page, menu: string): Promise<{ bas: number; piedHaut: number | null } | null> {
  return page.evaluate((sel) => {
    const m = document.querySelector(sel)
    if (!m) return null
    const defileurs = Array.from(m.querySelectorAll<HTMLElement>('*')).filter((n) => {
      const s = getComputedStyle(n)
      return (s.overflowY === 'auto' || s.overflowY === 'scroll') && n.scrollHeight > n.clientHeight
    })
    const liste = defileurs[0]
    if (!liste) return { bas: 0, piedHaut: null }
    liste.scrollTop = liste.scrollHeight
    const pied = m.querySelector('[data-testid="filter-sheet-footer"]')
    return { bas: liste.getBoundingClientRect().bottom, piedHaut: pied ? pied.getBoundingClientRect().top : null }
  }, menu)
}

for (const largeur of [390, 834] as const) {
  test.describe(`backlog-bandeau-7 · le menu des accueils à ${largeur} px`, () => {
    test.use({ viewport: { width: largeur, height: 844 } })

    for (const accueil of ACCUEILS) {
      test(`${accueil.id} : un bouton, un dialogue, un X, rien ne déborde`, async ({ page }) => {
        const route = ROUTES_VISITEUR.find((r) => r.id === accueil.id)!
        const skip = raisonDeSkip(route)
        test.skip(skip !== null, skip ?? '')
        await route.preparer(page)
        if (await skipIfAccessGateActive(page)) return

        const bouton = page.locator(`[data-tour="${accueil.ancre}"]`)
        await expect(bouton, 'AC7, AC10 · un seul bouton « Menu »').toHaveCount(1)
        await expect(bouton).toBeVisible()
        await expect(bouton).toHaveAccessibleName(/^Menu de la page/)
        await expect(bouton).toHaveAttribute('aria-haspopup', 'dialog')
        await expect(bouton).not.toHaveAttribute('aria-controls')

        await bouton.click()
        const menu = page.locator(accueil.menu)
        await expect(menu).toBeVisible()
        await expect(menu).toHaveAttribute('role', 'dialog')
        await expect(menu).toHaveAccessibleName(accueil.titre)
        await expect(bouton).toHaveAttribute('aria-controls', accueil.menu.slice(1))
        await expect(menu.getByRole('button', { name: 'Fermer le menu' }), 'AC8 · un seul X').toHaveCount(1)
        await expect(page.getByRole('dialog'), 'jamais deux dialogues').toHaveCount(1)
        const fond = await menu.evaluate((m) => m.classList.contains('sidebar-overlay-solid') && m.getAttribute('style') === null)
        expect(fond, 'AC16 · la surface du tenant, plus le dégradé codé en dur').toBe(true)

        const coupables = await collectOverflowers(page)
        expect(coupables, formaterCoupables(coupables, `${accueil.id} : menu ouvert @${largeur}`)).toHaveLength(0)

        // AC5, AC16 · la liste défile dans le menu, et sa fin ne passe pas sous le pied.
        const liste = await defileurDeListe(page, accueil.menu)
        expect(liste, 'le menu doit être monté').not.toBeNull()
        if (liste!.piedHaut !== null) {
          expect(liste!.bas, 'AC16 · la liste passe sous le pied du menu').toBeLessThanOrEqual(liste!.piedHaut + 1)
        }
        expect(liste!.bas, 'AC16 · la liste sort du bas de l’écran').toBeLessThanOrEqual(844 + 1)

        await page.keyboard.press('Escape')
        await expect(menu).toHaveCount(0)
        await expect(bouton, 'AC4 · le focus revient au bouton').toBeFocused()

        await bouton.click()
        await menu.getByRole('button', { name: 'Fermer le menu' }).click()
        await expect(menu).toHaveCount(0)
        await expect(bouton).toBeFocused()
      })
    }

    test('accueil-espece : « Modifier les filtres », l’écran « Filtres », puis « Voir N espèces »', async ({ page }) => {
      const route = ROUTES_VISITEUR.find((r) => r.id === 'accueil-espece')!
      const skip = raisonDeSkip(route)
      test.skip(skip !== null, skip ?? '')
      await route.preparer(page)
      if (await skipIfAccessGateActive(page)) return

      await page.locator('[data-tour="especes.tiroir"]').click()
      const menu = page.locator('#especes-mobile-drawer')
      await expect(menu.getByTestId('menu-filtres-resume')).toBeVisible()
      await menu.getByTestId('menu-filtres-modifier').click()
      const ecran = page.getByTestId('menu-filtres-ecran')
      await expect(ecran).toBeVisible()
      await expect(ecran.getByRole('button', { name: /^Retour · \d/ }), 'AC12 · le pied dit le nombre d’espèces').toBeVisible()
      // L'écran entre en glissant depuis la droite : on mesure l'état posé, jamais la transition.
      await attendreAnimations(ecran)
      const coupables = await collectOverflowers(page)
      expect(coupables, formaterCoupables(coupables, `écran « Filtres » @${largeur}`)).toHaveLength(0)
      await page.keyboard.press('Escape')
      await expect(ecran).toHaveCount(0)
      await expect(menu.getByTestId('menu-filtres-modifier'), 'AC12 · le focus revient à « Modifier les filtres »').toBeFocused()

      const voir = menu.getByRole('button', { name: /^Voir \d[\d  ]* espèces?$/ })
      await expect(voir, 'AC13 · « Voir N espèces »').toBeVisible()
      await voir.click()
      await expect(menu).toHaveCount(0)
    })
  })
}

test.describe('backlog-bandeau-7 · menu ouvert, la fenêtre passe à 1024 px', () => {
  test.use({ viewport: { width: 834, height: 1194 } })

  for (const accueil of ACCUEILS) {
    test(`${accueil.id} : le menu se ferme (D3-13)`, async ({ page }) => {
      const route = ROUTES_VISITEUR.find((r) => r.id === accueil.id)!
      const skip = raisonDeSkip(route)
      test.skip(skip !== null, skip ?? '')
      await route.preparer(page)
      if (await skipIfAccessGateActive(page)) return

      await page.locator(`[data-tour="${accueil.ancre}"]`).click()
      await expect(page.locator(accueil.menu)).toBeVisible()
      await page.setViewportSize({ width: 1194, height: 834 })
      await expect(page.locator(accueil.menu), 'AC4 · fermé au passage à 1024 px et plus').toHaveCount(0)
      await expect(page.getByRole('dialog')).toHaveCount(0)
    })
  }
})
