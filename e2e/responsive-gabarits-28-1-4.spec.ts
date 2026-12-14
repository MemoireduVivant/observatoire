// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — Story 28-1.4 : trois gabarits, deux seuils.
 *
 * Deux preuves, et chacune couvre une bande de largeurs que RIEN ne testait avant :
 *
 *  - **AC5 — la bascule des accueils est à 1024, plus à 1280.** Entre les deux vivait une
 *    bande de 256 px où l'accueil se croyait « mobile » pendant que le reste du produit
 *    se croyait « large » : c'est là que passe l'iPad en paysage. `1100×800` y tombe
 *    pile ; le viewport-témoin à `900×800` prouve que le seuil EXISTE encore (sans lui,
 *    « la sidebar est visible à 1100 » serait aussi vrai d'un layout qui aurait perdu
 *    tout basculement).
 *
 *  - **AC9 — le gabarit moyen n'est plus un trou.** À `640×844`, premier pixel du gabarit
 *    moyen, la zone graphique fait ~560 px pour un `mobileMinWidth: 600` : le graphique
 *    était COMPRIMÉ, sans aucun défilement, parce que `sm:overflow-x-visible` coupait le
 *    défilement à 640 px par classe CSS. Ce test est ROUGE sur le code d'avant la story.
 *
 * ⚠️ Les deux blocs de layout (`hidden lg:flex` / `flex lg:hidden`) sont TOUJOURS dans le
 * DOM : seul le CSS tranche. On assert donc de la VISIBILITÉ calculée, jamais une
 * présence — `toHaveCount` serait vert des deux côtés du seuil.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, mockHomeAPIs, MOCK_ZONE_CODE, withCleanPreview } from './helpers/mock-api'
import { skipIfAccessGateActive } from './helpers/skip-helpers'
import { CATALOGUE_FIXTURE, mockCatalogueEspeces } from './fiches-especes/catalogueFixtures'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const TERRITOIRE_URL = withCleanPreview(`/territoire/${TYPE}/${CODE}`)

/** Hamburger de l'accueil territoire — visible seulement sous le gabarit `large`. */
const burgerTerritoire = (page: Page) => page.getByRole('button', { name: /^Menu de la page$/ })
/** Hamburger de l'accueil espèces : le même bouton du menu de la page (backlog-bandeau-7). */
const burgerEspeces = (page: Page) =>
  page.getByRole('button', { name: /^Menu de la page/ })

/**
 * La sidebar des deux accueils, montée dans le seul bloc bureau.
 *
 * ⛔ **Ancrée sur `data-testid`, JAMAIS sur une classe de largeur** (story 28-4.3b, D4).
 * Le locator d'origine était `.w-80.shrink-0` : depuis que la largeur est `w-72 xl:w-80`
 * il ne matchait plus rien (`.w-80` et `xl:w-80` sont deux jetons de classe distincts).
 * Il cassait alors DEUX fois, et la seconde était silencieuse : le bloc 900×800 ci-dessous
 * assert une ABSENCE, et `toBeHidden()` sur un locator vide est vert pour la mauvaise
 * raison — le viewport-témoin cessait de témoigner sans rougir. Une classe de mise en
 * forme n'est pas un contrat de test.
 */
const sidebars = (page: Page) => page.locator('[data-testid="accueil-sidebar"]')
const sidebar = (page: Page) => sidebars(page).first()

async function ouvrirAccueilTerritoire(page: Page): Promise<boolean> {
  await mockHomeAPIs(page)
  await page.goto(withCleanPreview('/territoires'))
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(500)
  return skipIfAccessGateActive(page)
}

// ─── AC5 — les deux accueils basculent à 1024 ────────────────────────────────────

test.describe('AC5 — accueils : le gabarit large commence à 1024px', () => {
  test.describe('à 1100×800 (dans l’ancien trou 1024-1279)', () => {
    test.use({ viewport: { width: 1100, height: 800 } })

    test('/territoires monte le shell bureau (sidebar visible, pas de hamburger)', async ({ page }) => {
      if (await ouvrirAccueilTerritoire(page)) return

      const barre = sidebar(page)
      await expect(barre).toBeVisible({ timeout: 15_000 })
      // TÉMOIN DE LOCATOR (28-4.3b, D4) : si le sélecteur devenait vide, l'assertion
      // d'absence du bloc 900×800 passerait à vide. Ce compte est ce qui l'en empêche.
      expect(await sidebars(page).count(), 'le locator de sidebar doit matcher exactement 1 nœud').toBe(1)
      const box = await barre.boundingBox()
      expect(box, 'la sidebar bureau doit avoir une boîte').not.toBeNull()
      // 288 px depuis 28-4.3b : `w-72` sous 1280, `xl:w-80` au-delà. 1100 est dans la bande.
      expect(Math.round(box!.width)).toBe(288)

      await expect(burgerTerritoire(page)).toBeHidden()
    })

    test('/especes monte le shell bureau (sidebar visible, pas de hamburger)', async ({ page }) => {
      await mockCatalogueEspeces(page, CATALOGUE_FIXTURE)
      await page.goto('/especes')
      await page.waitForLoadState('domcontentloaded')
      if (await skipIfAccessGateActive(page)) return

      await expect(page.getByLabel("Nom de l'espèce")).toBeVisible({ timeout: 15_000 })
      await expect(burgerEspeces(page)).toBeHidden()
      await expect(page.getByRole('dialog')).toHaveCount(0)
    })
  })

  test.describe('à 900×800 (viewport-témoin, sous le seuil)', () => {
    // ⚠️ Sans ce bloc, les deux tests ci-dessus resteraient verts sur un layout qui aurait
    // perdu TOUT basculement (rétro Epic 25, B2 : une assertion d'absence exige son témoin).
    test.use({ viewport: { width: 900, height: 800 } })

    test('/territoires monte le shell étroit (hamburger visible, pas de sidebar)', async ({ page }) => {
      if (await ouvrirAccueilTerritoire(page)) return

      await expect(burgerTerritoire(page)).toBeVisible({ timeout: 15_000 })
      await expect(sidebar(page)).toBeHidden()
    })

    test('/especes monte le shell étroit (hamburger visible)', async ({ page }) => {
      await mockCatalogueEspeces(page, CATALOGUE_FIXTURE)
      await page.goto('/especes')
      await page.waitForLoadState('domcontentloaded')
      if (await skipIfAccessGateActive(page)) return

      await expect(burgerEspeces(page)).toBeVisible({ timeout: 15_000 })
    })
  })
})

// ─── AC9 — le gabarit moyen défile quand la boîte est trop étroite ───────────────

test.describe('AC9 — gabarit moyen : le défilement est décidé par la mesure', () => {
  // 640 = premier pixel du gabarit moyen, exactement là où `sm:` coupait le défilement.
  test.use({ viewport: { width: 640, height: 844 } })

  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
  })

  test('topEspeces (mobileMinWidth 600) défile à 640px de fenêtre', async ({ page }) => {
    await page.goto(TERRITOIRE_URL)
    await page.waitForLoadState('domcontentloaded')
    await page.waitForTimeout(500)
    if (await skipIfAccessGateActive(page)) return
    await expect(
      page.getByRole('button', { name: /retour à l.accueil/i }).first()
    ).toBeVisible({ timeout: 15_000 })

    const scroller = page.locator('[data-chart-key="topEspeces"] .overflow-x-auto').first()
    await expect(scroller, 'le conteneur de défilement doit exister à 640px').toBeVisible({
      timeout: 15_000,
    })

    const mesure = await scroller.evaluate(el => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }))
    // La RAISON du défilement, nommée : la boîte est plus étroite que le minimum déclaré
    // par la stat (600). C'est ce que le seuil CSS `sm:` ignorait complètement.
    expect(mesure.clientWidth, 'la zone graphique doit bien être sous 600px').toBeLessThan(600)
    expect(mesure.scrollWidth).toBeGreaterThan(mesure.clientWidth)
  })
})
