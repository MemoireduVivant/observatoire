// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-11b-affichage-replie-store-brut` (AC8, R11-7) : AC négatifs visuels, sans
 * layout (le serveur de la suite principale tourne sans base : un seul groupe, repli global).
 *
 * Scène du retrait (AC3) : clics H1, H2, F, H3 (`?stats=` dans l'ordre de clic), puis retrait de H2
 * au chipset. Le store tient H1, F, H3 ; la grille rend H1, H3, F.
 * - (1) paires de `half` : côte à côte (même `top` à ±1 px, `left` différents) ; un `half` seul de
 *   son groupe prend la pleine largeur (celle d'un `full`, ou l'étendue d'une paire) ;
 * - (2) ordre visuel (`top`, `left`) = ordre du DOM = ordre de tabulation, à 390 et 1 280 px.
 * La garde « pas d'intrus » entre groupes (3) vit dans `e2e/preview/`, où il y a des groupes.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM, withCleanPreview } from './helpers/mock-api'
import { etenduePaire, mesurerCartes, ordreDeTabulation, ordreVisuel } from './helpers/grilleAffichee'

const TYPE = 'znieff'
// H1 `groupes`, H2 `phenologie`, F `accumulationCurve`, H3 `topEspeces`, dans l'ordre des clics.
const URL_SCENE = withCleanPreview(`/territoire/${TYPE}/${MOCK_ZONE_CODE}?stats=groupes,phenologie,accumulationCurve,topEspeces`)
const AFFICHE = ['groupes', 'topEspeces', 'accumulationCurve']

async function jouerLaScene(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  await page.goto(URL_SCENE)
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('[data-chart-key]')).toHaveCount(4, { timeout: 15_000 })
  // Retrait de H2, au chipset.
  await page.getByRole('button', { name: 'Retirer Phénologie mensuelle' }).click()
  await expect(page.locator('[data-chart-key]')).toHaveCount(3)
}

test.describe('11b · sans layout : la grille replie, le DOM et le clavier suivent l’écran', () => {
  test('1280 px : H1 et H3 côte à côte, F en pleine largeur dessous', async ({ page }) => {
    await jouerLaScene(page)
    const cartes = await mesurerCartes(page)
    expect(cartes.map((c) => c.cle), 'ordre du DOM').toEqual(AFFICHE)
    const [h1, h3, f] = cartes
    expect(Math.abs(h1.top - h3.top), 'la paire de half partage sa rangée').toBeLessThanOrEqual(1)
    expect(h1.left).not.toBe(h3.left)
    expect(f.top).toBeGreaterThan(h1.top)
    expect(Math.abs(f.width - etenduePaire(h1, h3)), 'F prend toute la largeur de la paire').toBeLessThanOrEqual(1)
  })

  test('1280 px : un half seul prend la largeur de la grille', async ({ page }) => {
    await jouerLaScene(page)
    await page.getByRole('button', { name: 'Retirer Top espèces' }).click()
    await expect(page.locator('[data-chart-key]')).toHaveCount(2)
    const [h1, f] = await mesurerCartes(page)
    expect([h1.cle, f.cle]).toEqual(['groupes', 'accumulationCurve'])
    expect(Math.abs(h1.width - f.width), 'le half seul a la largeur du full').toBeLessThanOrEqual(1)
  })

  for (const largeur of [1280, 390]) {
    test(`${largeur} px : ordre visuel = ordre du DOM = ordre de tabulation, après le retrait`, async ({ page }) => {
      await jouerLaScene(page)
      await page.setViewportSize({ width: largeur, height: 900 })
      const cartes = await mesurerCartes(page)
      const dom = cartes.map((c) => c.cle)
      expect(dom).toEqual(AFFICHE)
      expect(ordreVisuel(cartes)).toEqual(dom)
      expect(await ordreDeTabulation(page, dom)).toEqual(dom)
    })
  }
})
