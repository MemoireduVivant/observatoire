// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-11b-affichage-replie-store-brut` (AC8, R11-7) : AC négatifs visuels, avec
 * le layout à sections de la fixture commune (`_fixtures/layoutSections.ts`).
 *
 * En mode sommaire (la fixture ne règle pas `presentation`, le défaut est `titres: 'sommaire'`), un
 * layout à sections rend UN groupe, replié globalement : les sections pilotent le sommaire, pas le
 * flux. (Le verrou du mode page qui valait aussi pour `titres: 'page'` est retiré par la story 13b.)
 * La garde (3) « pas d'intrus » est écrite pour tous les groupes consécutifs ; elle mord en mode page
 * (une carte du groupe n+1 remontée par `lg:grid-flow-dense` dans le groupe n).
 *
 * Scène du retrait (AC3) : clics H1, H2, F, H3 (`?stats=` dans l'ordre de clic), retrait de H2.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import { etenduePaire, mesurerCartes, ordreDeTabulation, ordreVisuel } from '../helpers/grilleAffichee'
import { avecLayoutSections } from './_fixtures/layoutSections'

const TYPE = 'znieff'
const URL_SCENE = avecLayoutSections(`/territoire/${TYPE}/${MOCK_ZONE_CODE}?stats=groupes,phenologie,accumulationCurve,topEspeces`)
const AFFICHE = ['groupes', 'topEspeces', 'accumulationCurve']

async function jouerLaScene(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  await page.goto(URL_SCENE)
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('[data-chart-key]')).toHaveCount(4, { timeout: 15_000 })
  await page.getByRole('button', { name: 'Retirer Phénologie mensuelle' }).click()
  await expect(page.locator('[data-chart-key]')).toHaveCount(3)
}

test.describe('11b · layout à sections : repli global en mode sommaire', () => {
  test('1280 px : un seul groupe, H1 et H3 côte à côte, F dessous en pleine largeur', async ({ page }) => {
    await jouerLaScene(page)
    await expect(page.locator('[data-groupe-affiche]'), 'mode sommaire : un seul groupe').toHaveCount(1)
    const cartes = await mesurerCartes(page)
    expect(cartes.map((c) => c.cle)).toEqual(AFFICHE)
    const [h1, h3, f] = cartes
    expect(Math.abs(h1.top - h3.top)).toBeLessThanOrEqual(1)
    expect(h1.left).not.toBe(h3.left)
    expect(Math.abs(f.width - etenduePaire(h1, h3)), 'F prend toute la largeur de la paire').toBeLessThanOrEqual(1)
  })

  test('1280 px : (3) aucune carte d’un groupe ne remonte au-dessus du bas du groupe précédent', async ({ page }) => {
    await jouerLaScene(page)
    const cartes = await mesurerCartes(page)
    const groupes = [...new Set(cartes.map((c) => c.groupe))]
    for (let i = 1; i < groupes.length; i++) {
      const basPrecedent = Math.max(...cartes.filter((c) => c.groupe === groupes[i - 1]).map((c) => c.bottom))
      for (const c of cartes.filter((x) => x.groupe === groupes[i])) {
        expect(c.top, `${c.cle} (groupe ${groupes[i]}) remonte dans ${groupes[i - 1]}`).toBeGreaterThanOrEqual(basPrecedent)
      }
    }
  })

  for (const largeur of [1280, 390]) {
    test(`${largeur} px : ordre visuel = ordre du DOM = ordre de tabulation`, async ({ page }) => {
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
