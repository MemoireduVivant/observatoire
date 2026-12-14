// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-5-contenant-bandeau` : le bandeau latéral de la page territoire, par
 * `?preview=` sans base (AC6, AC7, AC8, AC9, AC10, AC12, AC18).
 *
 * Ce que jsdom ne voit pas : la colonne de 320 px à gauche à partir de 1024 px et rien de plus sous
 * 1024 px (`max-lg:contents`), aucun défilement horizontal, un seul `<nav>` exposé, l'écran
 * « Filtres » ouvert dans le bandeau latéral. Le nombre de colonnes de graphiques (une sous le seuil,
 * deux au-dessus, D-S31) est prouvé par `demi-largeurs-lateral-bandeau-9.spec.ts`, qui remplace
 * l'AC11 de cette story. Les cartes qui défilent dans leur carte (`MobileScrollContainer`) sont
 * listées dans la console du rapport (AC12) : sans base, les graphiques rendent leur état vide.
 *
 * `BANDEAU_CAPTURES=<dossier>` : écrit les captures du gate (T12).
 */
import { test, expect, type Page } from '@playwright/test'
import { join } from 'node:path'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import { avecLayoutSections, LAYOUT_SECTIONS_E2E, SECTION_TEMPS, SECTION_VIVANT } from './_fixtures/layoutSections'

const TYPE = 'znieff'
const CHEMIN = `/territoire/${TYPE}/${MOCK_ZONE_CODE}`
const CAPTURES = process.env.BANDEAU_CAPTURES

function layout(disposition: 'classique' | 'lateral', sectionsOuvertes: 'visiteur' | 'toutes' = 'visiteur') {
  const t = LAYOUT_SECTIONS_E2E.mondes.territoire
  return {
    version: 1,
    mondes: { territoire: { blocs: t.blocs, presentation: { disposition, sections_ouvertes: sectionsOuvertes, titres: 'page' } } },
  } as const
}

async function ouvrirLaPage(page: Page, largeur: number, opts: { disposition?: 'classique' | 'lateral'; regle?: 'visiteur' | 'toutes' } = {}) {
  await page.setViewportSize({ width: largeur, height: 900 })
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  await page.goto(avecLayoutSections(CHEMIN, layout(opts.disposition ?? 'lateral', opts.regle)))
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 45_000 })
  await expect(page.locator('[data-section-entete]').first()).toBeAttached({ timeout: 15_000 })
}

const bandeau = (page: Page) => page.locator('[data-bandeau-lateral]')
const pasDeDebordement = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

/** Les cartes dont le contenu défile dans la carte (`MobileScrollContainer`), par clé. */
const cartesQuiDefilent = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-chart-key]')]
      .filter((carte) => [...carte.querySelectorAll('*')].some((n) => n instanceof HTMLElement && n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== 'visible' && getComputedStyle(n).overflowX !== 'hidden'))
      .map((carte) => carte.getAttribute('data-chart-key')),
  )

/** Le nombre de pistes de colonne des grilles de groupe visibles. */
const pistesDesGrilles = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-groupe-affiche]')]
      .filter((g) => g.offsetParent !== null)
      .map((g) => getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length),
  )

test.describe('backlog-bandeau-5 : le bandeau latéral (aperçu lateral)', () => {
  test.setTimeout(90_000)
  test.describe.configure({ retries: 2 })

  for (const largeur of [1024, 1280, 1440]) {
    test(`${largeur} px : la colonne de gauche, rien qui déborde`, async ({ page }) => {
      await ouvrirLaPage(page, largeur)
      const b = bandeau(page)
      await expect(b).toBeVisible()
      const boite = (await b.boundingBox())!
      expect(Math.round(boite.width)).toBe(320)
      const colonne = (await page.locator('[data-une-colonne]').boundingBox())!
      expect(boite.x + boite.width).toBeLessThanOrEqual(colonne.x)

      // Dans l'ordre : la tête (le seul `h1`), le résumé des filtres, le sommaire.
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
      await expect(b.locator('[data-tete-fiche]')).toBeVisible()
      const resume = page.locator('[data-testid="menu-filtres-resume"]:visible')
      await expect(resume).toHaveCount(1)
      await expect(b.getByTestId('menu-filtres-resume')).toBeVisible()
      await expect(b.getByTestId('bandeau-lateral-sommaire')).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Sections de la page' })).toHaveCount(1)

      // Plus de bouton flottant, plus de barre du menu (AC10).
      await expect(page.getByTestId('section-toc-trigger')).toHaveCount(0)
      await expect(page.locator('[data-sommaire-reserve]')).toHaveCount(0)
      await expect(page.getByTestId('menu-page-trigger')).toBeHidden()

      // Le nombre de colonnes de graphiques (l'ancien AC11, une seule colonne) : remplacé par le
      // gardien de D-S31, `demi-largeurs-lateral-bandeau-9.spec.ts` (story `backlog-bandeau-9`).

      expect(await pasDeDebordement(page)).toBe(true)
      const bandeauSansDebordement = await b.evaluate((n) => n.scrollWidth <= n.clientWidth + 1)
      expect(bandeauSansDebordement).toBe(true)
      console.log(`[AC12] ${largeur} px, cartes qui défilent dans leur carte : ${JSON.stringify(await cartesQuiDefilent(page))}`)
      if (CAPTURES) await page.screenshot({ path: join(CAPTURES, `bandeau-lateral-${largeur}.png`), fullPage: false })
    })
  }

  test('1440 px : choisir une section dans le bandeau latéral l’ouvre, focus sur son titre, fragment écrit', async ({ page }) => {
    await ouvrirLaPage(page, 1440)
    const sommaire = bandeau(page).getByTestId('bandeau-lateral-sommaire')
    await expect(sommaire.getByRole('switch', { name: 'Une à la fois' })).toHaveAttribute('aria-checked', 'true')
    // AC18 : les cartes montées à l'arrivée (une section ouverte), avant tout geste.
    const uneALaFois = await page.locator('[data-chart-key]').count()
    await sommaire.getByTestId('section-toc-entry').filter({ hasText: SECTION_TEMPS.titre }).click()
    await expect(page.locator(`[data-groupe-page="${SECTION_TEMPS.id}"]`)).toBeVisible()
    await expect(page.locator(`[data-groupe-page="${SECTION_VIVANT.id}"]`)).toBeHidden()
    await expect(page.getByRole('heading', { level: 2, name: SECTION_TEMPS.titre })).toBeFocused()
    expect(new URL(page.url()).hash).toBe(`#${SECTION_TEMPS.id}`)
    await expect(sommaire.getByTestId('section-toc-entry').filter({ hasText: SECTION_TEMPS.titre })).toHaveAttribute('aria-current', 'true')

    // « Toutes » : toutes les sections montées.
    await sommaire.getByRole('switch', { name: 'Une à la fois' }).click()
    await expect(page.locator(`[data-groupe-page="${SECTION_VIVANT.id}"]`)).toBeVisible()
    const toutes = await page.locator('[data-chart-key]').count()
    console.log(`[AC18] coquille latérale, cartes [data-chart-key] montées à l'arrivée : une à la fois = ${uneALaFois}, toutes = ${toutes}`)
    expect(uneALaFois).toBeLessThan(toutes)
  })

  test('1440 px : « Modifier les filtres » ouvre l’écran dans le bandeau latéral, Retour y revient', async ({ page }) => {
    await ouvrirLaPage(page, 1440)
    const b = bandeau(page)
    const modifier = b.getByTestId('menu-filtres-modifier')
    await expect(modifier).toBeVisible()
    await modifier.click()
    const ecran = b.getByTestId('menu-filtres-ecran')
    await expect(ecran).toBeVisible()
    // L'écran couvre le bandeau latéral, pas la page ; la page n'est pas modale. Mesuré une fois
    // l'entrée finie (`animate-ecran-suivant` glisse depuis la droite).
    const bb = (await b.boundingBox())!
    await expect.poll(async () => Math.abs((await ecran.boundingBox())!.x - bb.x), { timeout: 5_000 }).toBeLessThanOrEqual(1)
    expect(Math.abs((await ecran.boundingBox())!.width - bb.width)).toBeLessThanOrEqual(1)
    await expect(page.locator('[role="dialog"][aria-modal="true"]')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(ecran).toHaveCount(0)
    await expect(modifier).toBeFocused()
    if (CAPTURES) await page.screenshot({ path: join(CAPTURES, 'bandeau-lateral-filtres-1440.png') })
  })

  for (const largeur of [390, 834]) {
    test(`${largeur} px : la page d’aujourd’hui, le menu porte les filtres et le sommaire`, async ({ page }) => {
      await ouvrirLaPage(page, largeur)
      await expect(page.locator('[data-tete-fiche]')).toBeVisible()
      await expect(page.locator('[data-bandeau-lateral-outils]')).toBeHidden()
      await expect(page.getByRole('navigation', { name: 'Sections de la page' })).toHaveCount(0)
      // La barre du menu suit la tête, comme en `classique`.
      const tete = (await page.locator('[data-tete-fiche]').boundingBox())!
      const barre = (await page.locator('[data-menu-page-barre]').boundingBox())!
      expect(barre.y).toBeGreaterThanOrEqual(tete.y + tete.height)
      await page.getByTestId('menu-page-trigger').click()
      await expect(page.getByTestId('menu-page')).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Sections de la page' })).toHaveCount(1)
      expect(await pasDeDebordement(page)).toBe(true)
      if (CAPTURES) await page.screenshot({ path: join(CAPTURES, `bandeau-lateral-${largeur}-menu.png`) })
    })
  }

  // Correctif D-S37 (AC12 bis) : en `lateral`, les pilules et le « Tout effacer » de section vivent dans
  // l'arbre du bandeau latéral à partir de 1024 px ; sous 1024 px, la page reste celle de `classique`.
  test('1280 px : aucune rangée de pilules dans la page, le « Tout effacer » de l’arbre efface sa section', async ({ page }) => {
    await ouvrirLaPage(page, 1280)
    await expect(page.locator('[data-pilules-page]').first()).toBeAttached()
    await expect(page.locator('[data-pilules-page]:visible')).toHaveCount(0)
    const noeud = bandeau(page).getByTestId('bandeau-lateral-sommaire').locator('li').filter({ has: page.locator(`[data-section-id="${SECTION_VIVANT.id}"]`) })
    const pilules = noeud.getByTestId('sommaire-pilule')
    await expect(pilules.first()).toBeVisible()
    expect(await noeud.locator('[data-testid="sommaire-pilule"][aria-pressed="true"]').count()).toBeGreaterThan(0)
    const effacer = noeud.getByRole('button', { name: `Tout effacer les statistiques de la section ${SECTION_VIVANT.titre}` })
    await expect(effacer).toBeVisible()
    await effacer.click()
    await expect(noeud.locator('[data-testid="sommaire-pilule"][aria-pressed="true"]')).toHaveCount(0)
    await expect(noeud.getByTestId('section-toc-entry')).toHaveAttribute('data-section-count', '0')
    await expect(page.locator(`[data-groupe-page="${SECTION_VIVANT.id}"] [data-chart-key]`)).toHaveCount(0)
    await expect(pilules.first()).toBeFocused()
    await expect(effacer).toHaveCount(0)
    if (CAPTURES) await page.screenshot({ path: join(CAPTURES, 'bandeau-lateral-tout-effacer-1280.png') })
  })

  test('390 px : la rangée de pilules de la section reste dans la page', async ({ page }) => {
    await ouvrirLaPage(page, 390)
    await expect(page.locator(`[data-groupe-page="${SECTION_VIVANT.id}"] [data-pilules-page]`)).toBeVisible()
  })

  test('classique, 1440 px : ni bandeau latéral, ni colonne unique, le bouton Sommaire à sa place', async ({ page }) => {
    await ouvrirLaPage(page, 1440, { disposition: 'classique' })
    await expect(page.locator('[data-bandeau-lateral]')).toHaveCount(0)
    await expect(page.locator('[data-une-colonne]')).toHaveCount(0)
    const pistes = await pistesDesGrilles(page)
    expect(pistes.length).toBeGreaterThan(0)
    expect(pistes.every((n) => n === 2)).toBe(true)
    await expect(page.getByTestId('section-toc-trigger')).toBeAttached()
  })
})
