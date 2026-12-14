// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-11a` (AC4 scène B, AC11) : avec des sections dans le layout, le dispositif
 * suit le layout du tenant, sur tous les gabarits (D-S8).
 *
 * Le serveur de la suite principale tourne sans base, donc sans layout : il ne peut montrer que
 * l'absence (AC3, specs `e2e/mobile/**` et `e2e/desktop/**`). La présence se prouve ici, sur le
 * serveur en bac à sable, avec la fixture commune `_fixtures/layoutSections.ts`.
 *
 * ⚠️ Page territoire seulement : ce serveur n'a pas le contournement des fiches
 * (`OBS_E2E_BYPASS_SECRET`, voir `playwright.preview.config.ts`). Les fiches sont couvertes par les
 * tests de rendu (`ficheSections.test.tsx`, `sommaireActifRendu.test.tsx`).
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import { avecLayoutSections, SECTION_TEMPS, SECTION_VIVANT } from './_fixtures/layoutSections'

const TYPE = 'znieff'
const URL_AVEC_SECTIONS = avecLayoutSections(`/territoire/${TYPE}/${MOCK_ZONE_CODE}`)
const IDS = [SECTION_VIVANT.id, SECTION_TEMPS.id]

/** Défile en bas jusqu'à ce que le déclencheur paraisse : il attend que la tête sorte de l'écran. */
async function montrerLeSommaire(page: Page) {
  const declencheur = page.getByTestId('section-toc-trigger')
  await expect(async () => {
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' as ScrollBehavior }))
    await expect(declencheur).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 15_000 })
  return declencheur
}

/** Attend que le défilement s'arrête (`scrollend`, ou cinq lectures immobiles). */
async function attendreFinDuDefilement(page: Page) {
  let precedent = -1
  await expect
    .poll(async () => {
      const y = await page.evaluate(() => window.scrollY)
      const immobile = y === precedent
      precedent = y
      return immobile
    }, { intervals: [300, 300, 300, 300, 300], timeout: 10_000 })
    .toBe(true)
}

async function ouvrir(page: Page, largeur: number) {
  await page.setViewportSize({ width: largeur, height: 900 })
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  await page.goto(URL_AVEC_SECTIONS)
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })
}

test.describe('11a · scène B : le dispositif lit le layout, sur tous les gabarits', () => {
  for (const largeur of [390, 1280]) {
    test(`${largeur} px : le sommaire existe, ses entrées sont les sections du layout, dans son ordre`, async ({ page }) => {
      await ouvrir(page, largeur)
      await expect(page.getByTestId('section-toc-trigger'), 'avec des sections, le sommaire est monté, ordinateur compris').toHaveCount(1)
      if (largeur < 1024) {
        // backlog-bandeau-3 : sous 1024 px, la même liste est dans le menu de la page.
        await page.getByTestId('menu-page-trigger').click()
        const menu = page.getByTestId('menu-page')
        const entreesMenu = menu.getByTestId('section-toc-entry')
        await expect(entreesMenu).toHaveCount(2)
        expect(await entreesMenu.evaluateAll((els) => els.map((e) => e.getAttribute('data-section-id')))).toEqual(IDS)
        await expect(entreesMenu.first()).toContainText(SECTION_VIVANT.titre)
        await expect(entreesMenu.nth(1)).toContainText(SECTION_TEMPS.titre)
        await expect(page.getByTestId('menu-page-close')).toHaveAccessibleName('Fermer le menu')
        return
      }
      const declencheur = await montrerLeSommaire(page)
      await declencheur.click()
      const entrees = page.getByTestId('section-toc-entry')
      await expect(entrees).toHaveCount(2)
      expect(await entrees.evaluateAll((els) => els.map((e) => e.getAttribute('data-section-id')))).toEqual(IDS)
      await expect(entrees.first()).toContainText(SECTION_VIVANT.titre)
      await expect(entrees.nth(1)).toContainText(SECTION_TEMPS.titre)
      // En-tête de la feuille du Sommaire (ex-backlog-smartphone-2) : son titre et son X nommé.
      const panneau = page.getByTestId('section-toc-panel')
      await expect(panneau.getByRole('heading', { name: 'Sommaire' })).toBeVisible()
      await expect(page.getByTestId('section-toc-close')).toHaveAccessibleName('Fermer le sommaire')
    })

    test(`${largeur} px : les ancres portent l’id opaque de leur section, jamais une des sept sections fixes`, async ({ page }) => {
      await ouvrir(page, largeur)
      await expect(page.locator(`[data-section="${SECTION_VIVANT.id}"]`).first()).toBeAttached({ timeout: 15_000 })
      const valeurs = await page.locator('[data-section]').evaluateAll((els) => els.map((e) => e.getAttribute('data-section')))
      expect(valeurs.length).toBeGreaterThan(0)
      for (const v of valeurs) expect(IDS, `ancre inattendue « ${v} »`).toContain(v)
    })
  }

  test('1280 px : le chipset est groupé sur ordinateur aussi, titres et ordre du layout', async ({ page }) => {
    await ouvrir(page, 1280)
    const chipset = page.getByTestId('chipset-sections')
    await expect(chipset).toHaveAttribute('data-groupe', 'oui')
    const titres = await chipset.getByTestId('filter-group').locator('button[aria-expanded]').allTextContents()
    expect(titres.map((t) => t.trim()).filter((t) => t.startsWith(SECTION_VIVANT.titre) || t.startsWith(SECTION_TEMPS.titre))).toHaveLength(2)
    expect(titres.findIndex((t) => t.includes(SECTION_VIVANT.titre))).toBeLessThan(titres.findIndex((t) => t.includes(SECTION_TEMPS.titre)))
  })

  test('390 px : deux gestes suffisent, on atterrit à `scroll-margin-top` sur la première ancre (ex-28-3.2 AC11)', async ({ page }) => {
    await ouvrir(page, 390)
    const urlAvant = page.url()
    // backlog-bandeau-3 : sous 1024 px, les deux gestes passent par le menu de la page.
    await page.getByTestId('menu-page-trigger').click()
    await page.getByTestId('menu-page').locator(`[data-testid="section-toc-entry"][data-section-id="${SECTION_TEMPS.id}"]`).click()
    await expect(page.getByTestId('menu-page'), 'choisir une entrée ferme le menu').toBeHidden()
    // 24 px (`scroll-margin-top: 1.5rem`) plus la barre collée du menu (3,5 rem, sans filtre actif),
    // +8 de tolérance vers le bas, −0,5 d'arrondi sous-pixel.
    await expect
      .poll(async () => page.locator(`[data-section="${SECTION_TEMPS.id}"]`).first().evaluate((e) => e.getBoundingClientRect().top), { timeout: 10_000 })
      .toBeGreaterThanOrEqual(79.5)
    const haut = await page.locator(`[data-section="${SECTION_TEMPS.id}"]`).first().evaluate((e) => e.getBoundingClientRect().top)
    expect(haut).toBeLessThanOrEqual(88)
    expect(page.url(), 'le sommaire ne touche jamais `?stats=`').toBe(urlAvant)
  })

  test('390 px : sauter depuis un groupe FERME la feuille, puis défile jusqu’à la section', async ({ page }) => {
    // ⚠️ DÉFAUT PRÉEXISTANT (28-3.4), hors du périmètre de la story 11a, item `SAUT-FEUILLE-FOCUS` de
    // `deferred-work.md` : `onAvantSaut` ferme la feuille, puis `FocusLock returnFocus` rend le focus
    // au déclencheur en haut de page, et le navigateur y redéfile : le saut est annulé (sondé le
    // 2026-10-19 : `scrollY` reste à 0, focus sur `stats-sheet-trigger`). Ce test énonce la promesse ;
    // il rougira le jour du correctif, qui retire cette annotation.
    test.fail(true, 'SAUT-FEUILLE-FOCUS : le retour du focus annule le saut depuis la feuille')
    await ouvrir(page, 390)
    await page.getByTestId('stats-sheet-trigger').click()
    const feuille = page.getByTestId('stats-sheet')
    await expect(feuille).toBeVisible()
    const saut = feuille.locator(`[data-testid="chipset-saut"][data-section-cible="${SECTION_TEMPS.id}"]`)
    await expect(saut, 'le saut n’existe que vers une section réellement ancrée (D7)').toHaveCount(1, { timeout: 10_000 })
    await saut.click()
    await expect(feuille).toBeHidden()
    // Critère de 28-3.4 (AC10) : la section visée est À L'ÉCRAN après le saut.
    await attendreFinDuDefilement(page)
    const haut = await page.locator(`[data-section="${SECTION_TEMPS.id}"]`).first().evaluate((e) => Math.round(e.getBoundingClientRect().top))
    expect(haut).toBeLessThan(900)
    expect(haut).toBeGreaterThan(-200)
  })
})
