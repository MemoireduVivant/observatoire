// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-3` (AC2 à AC8, AC13, AC14, AC16, AC17, AC22) : le menu de la page sous
 * 1024 px, mesuré sur la page territoire avec deux sections (`?preview=`, sans base).
 *
 * Ce que jsdom ne voit pas : la barre n'existe que sous 1024 px et le bouton Sommaire qu'au-dessus ;
 * la barre de filtres de la page disparaît sous 1024 px ; la barre reste collée en haut au
 * défilement ; un saut depuis le menu n'atterrit pas sous la barre ; rien ne déborde à 390 px.
 *
 * `MENU_CAPTURES=<dossier>` : écrit les captures du gate (AC22).
 */
import { test, expect, type Page } from '@playwright/test'
import { join } from 'node:path'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import { avecLayout, layoutSommaireSeul } from './_fixtures/layoutSommaireSeul'
import { SECTION_TEMPS } from './_fixtures/layoutSections'

const TYPE = 'znieff'
const CHEMIN = `/territoire/${TYPE}/${MOCK_ZONE_CODE}`
const CAPTURES = process.env.MENU_CAPTURES

async function ouvrirLaPage(page: Page, largeur: number, hauteur = 900) {
  await page.setViewportSize({ width: largeur, height: hauteur })
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  await page.goto(avecLayout(CHEMIN, layoutSommaireSeul('droite')))
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 45_000 })
}

const pasDeDebordement = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test.describe('backlog-bandeau-3 : le menu de la page', () => {
  test.setTimeout(90_000)
  // Même bruit d'environnement que `sommaire-position-12.spec.ts` (rechargement à chaud, 431).
  test.describe.configure({ retries: 2 })

  for (const largeur of [390, 834, 1023]) {
    test(`${largeur} px : la barre, pas de bouton Sommaire ni de barre de filtres en page`, async ({ page }) => {
      await ouvrirLaPage(page, largeur)
      await expect(page.getByTestId('menu-page-trigger')).toBeVisible()
      await expect(page.getByTestId('menu-page-trigger')).toHaveAccessibleName(/^Menu de la page/)
      await expect(page.locator('[data-testid="filter-sheet-trigger"]:visible')).toHaveCount(0)
      // Collée en haut, au défilement (AC2). La page grandit pendant le chargement : on défile et on
      // mesure jusqu'à ce que le bas soit atteint.
      await expect(async () => {
        await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' as ScrollBehavior }))
        const haut = await page.getByTestId('menu-page-barre').evaluate((e) => e.getBoundingClientRect().top)
        expect(haut).toBeGreaterThanOrEqual(0)
        expect(haut).toBeLessThan(2)
      }).toPass({ timeout: 15_000 })
      await expect(page.getByTestId('section-toc-trigger')).toBeHidden()
      expect(await pasDeDebordement(page)).toBe(true)
      if (CAPTURES) await page.screenshot({ path: join(CAPTURES, `menu-${largeur}-page.png`) })
    })
  }

  for (const largeur of [1024, 1440]) {
    test(`${largeur} px : pas de barre, la page de toujours`, async ({ page }) => {
      await ouvrirLaPage(page, largeur)
      await expect(page.getByTestId('menu-page-barre')).toBeHidden()
      const hauteur = await page.getByTestId('menu-page-barre').evaluate((e) => e.getBoundingClientRect().height)
      expect(hauteur, 'aucune hauteur réservée à partir de 1024 px').toBe(0)
      await expect(page.locator('[data-tour="territoire.filtres-feuille"]:visible')).toHaveCount(0)
      expect(await pasDeDebordement(page)).toBe(true)
    })
  }

  test('390 px : le menu, ses blocs, l’écran « Filtres », Échap, et aucun débordement', async ({ page }) => {
    await ouvrirLaPage(page, 390, 844)
    await page.getByTestId('menu-page-trigger').click()
    const menu = page.getByRole('dialog', { name: MOCK_ZONE_NOM })
    await expect(menu).toBeVisible()
    await expect(menu.getByTestId('menu-filtres-resume')).toBeVisible()
    await expect(menu.getByRole('navigation', { name: 'Sections de la page' })).toBeVisible()
    await expect(menu.getByTestId('filter-sheet-close-footer')).toHaveText(/^(Voir \d|Fermer)/)
    // Le menu couvre l'écran (AC6).
    const b = await menu.evaluate((e) => e.getBoundingClientRect())
    expect(b.width).toBe(390)
    expect(await pasDeDebordement(page)).toBe(true)
    if (CAPTURES) await page.screenshot({ path: join(CAPTURES, 'menu-390-ouvert.png') })

    await menu.getByTestId('menu-filtres-modifier').click()
    const ecran = menu.getByTestId('menu-filtres-ecran')
    await expect(ecran).toBeVisible()
    if (CAPTURES) await page.screenshot({ path: join(CAPTURES, 'menu-390-filtres.png') })
    await page.keyboard.press('Escape')
    await expect(ecran).toBeHidden()
    await expect(menu).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(page.getByTestId('menu-page-trigger')).toBeFocused()
  })

  test('390 px : choisir une section ferme le menu, la section est à l’écran sous la barre, focus sur elle', async ({ page }) => {
    await ouvrirLaPage(page, 390, 844)
    await page.getByTestId('menu-page-trigger').click()
    const menu = page.getByRole('dialog', { name: MOCK_ZONE_NOM })
    await menu.locator(`[data-testid="section-toc-entry"][data-section-id="${SECTION_TEMPS.id}"]`).click()
    await expect(menu).toBeHidden()
    const cible = page.locator(`[data-section="${SECTION_TEMPS.id}"]`).first()
    await expect(async () => {
      const haut = await cible.evaluate((e) => e.getBoundingClientRect().top)
      const basBarre = await page.getByTestId('menu-page-barre').evaluate((e) => e.getBoundingClientRect().bottom)
      expect(haut, 'la section atterrit sous la barre collée, jamais dessous').toBeGreaterThanOrEqual(basBarre)
      expect(haut).toBeLessThan(844)
    }).toPass({ timeout: 10_000 })
    await expect(page.getByTestId('menu-page-trigger')).not.toBeFocused()
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-section') ?? document.activeElement?.getAttribute('data-section-entete'))).toBe(SECTION_TEMPS.id)
  })

  test('1023 px, menu ouvert, passage à 1024 px : le menu se ferme (D3-13)', async ({ page }) => {
    await ouvrirLaPage(page, 1023)
    await page.getByTestId('menu-page-trigger').click()
    await expect(page.getByTestId('menu-page')).toBeVisible()
    await page.setViewportSize({ width: 1024, height: 900 })
    await expect(page.getByTestId('menu-page')).toBeHidden()
  })
})
