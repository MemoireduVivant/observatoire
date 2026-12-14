// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le menu Représentation prend la place de la représentation : story
 * `backlog-smartphone-9-representation-dans-le-calque`.
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 * À 390 et 768 (doigt), sur `/especes` :
 *   - AC1 : toucher « Représentation » ouvre le calque des stats dans la boîte de la vue, à 1 px
 *     près ; en-tête « Représentation », X de 44 px, tuiles sur 2 colonnes, dernière impaire en
 *     pleine largeur ; aucun panneau flottant ;
 *   - AC2 : la vue porte `inert` pendant l'ouverture ; fermée sans choix, c'est le même nœud, et le
 *     zoom (pilule `×N`) est conservé ;
 *   - AC3 : toucher une tuile change `?repr`, ferme, rend le focus au bouton et l'annonce ;
 *   - AC5 : la ligne « comment » au doigt ; aucune pour la Galaxie ;
 *   - AC8 : négatifs visuels (calque dans la carte, sous l'en-tête, aucun défilement ajouté, ni
 *     clic ni molette dans la ligne doigt).
 * À 1280 : avec toucher, panneau flottant et ligne doigt (R-2) ; sans toucher, panneau flottant
 * inchangé, ligne souris, et toucher une tuile applique sans fermer (AC6).
 *
 * ── Ce qu'elle ne prouve PAS ────────────────────────────────────────────────
 * Que les gestes annoncés au doigt marchent sur un iPhone (double toucher pour explorer : F7). C'est
 * le gate AC9, manuel. Sans base, la palette est le défaut du catalogue (7 vues, défaut `tree`).
 * Si le harnais ne rend pas de dessin zoomable, le zoom de l'AC2 est annoté « non mesuré », jamais
 * passé vert en silence.
 */
import { test, expect, type Page, type Locator } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'

test.describe.configure({ timeout: 120_000 })

const ID_CALQUE = 'especes-representation-calque'
const DOIGT_EXPLORATION = /Touchez un groupe pour le sélectionner/
const SOURIS_EXPLORATION = /Double-clic sur un groupe/

/** Le bouton visible (le site large est `hidden lg:flex` sous 1024, l'étroit `lg:hidden` au-delà). */
const bouton = (page: Page) => page.locator('button[aria-label^="Représentation —"]:visible')
const calque = (page: Page) => page.locator(`#${ID_CALQUE}`)
const vue = (page: Page) => page.locator('[data-vue-representation]')
const carteVue = (page: Page) => vue(page).locator('..')

async function preparer(page: Page, query = ''): Promise<boolean> {
  const route = ROUTES_VISITEUR.find((r) => r.id === 'accueil-espece')!
  const raison = raisonDeSkip(route)
  test.skip(raison !== null, raison ?? '')
  await route.preparer(page)
  if (await skipIfAccessGateActive(page)) return false
  if (query) {
    await page.goto(`/especes${query}`)
    await expect(page.getByRole('tree').first()).toBeAttached()
  }
  return true
}

async function boite(l: Locator) {
  const b = await l.boundingBox()
  expect(b, 'élément sans boîte').not.toBeNull()
  return b!
}

for (const [largeur, hauteur] of [
  [390, 844],
  [768, 1024],
] as const) {
  test.describe(`à ${largeur} × ${hauteur} (doigt)`, () => {
    test.use({ viewport: { width: largeur, height: hauteur } })

    test('AC1, AC8 : le menu occupe la boîte de la vue, sans panneau flottant', async ({ page }) => {
      if (!(await preparer(page))) return
      const hauteurPage = await page.evaluate(() => document.documentElement.scrollHeight)
      await bouton(page).tap()
      await expect(calque(page)).toBeVisible()

      const c = await boite(calque(page))
      const carte = await boite(carteVue(page))
      for (const k of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(c[k] - carte[k]), `AC1 · ${k} du calque = celui de la carte à 1 px près`).toBeLessThanOrEqual(1)
      }
      expect(await calque(page).getAttribute('aria-modal'), 'AC1 · calque non modal').toBeNull()
      await expect(calque(page).getByRole('heading', { name: 'Représentation' })).toBeVisible()
      const x = await boite(calque(page).getByRole('button', { name: 'Fermer le choix de représentation' }))
      expect(x.width, 'AC1 · X de 44 px').toBeGreaterThanOrEqual(44)
      expect(x.height, 'AC1 · X de 44 px').toBeGreaterThanOrEqual(44)

      const tuiles = calque(page).getByRole('radio')
      const n = await tuiles.count()
      expect(n, 'palette par défaut sans base').toBeGreaterThanOrEqual(2)
      const [t0, t1] = [await boite(tuiles.nth(0)), await boite(tuiles.nth(1))]
      expect(Math.abs(t0.y - t1.y), 'AC1 · deux colonnes').toBeLessThanOrEqual(1)
      if (n % 2 === 1) {
        const derniere = await boite(tuiles.nth(n - 1))
        expect(derniere.width, 'AC1 · dernière tuile impaire en pleine largeur').toBeGreaterThan(t0.width * 1.8)
      }

      // AC1, AC8 · aucune trace du panneau flottant.
      await expect(page.locator('[role="dialog"][aria-modal="true"]:visible')).toHaveCount(0)
      await expect(page.locator('.w-64[role="dialog"]')).toHaveCount(0)
      // AC8 · le calque reste dans la carte, sous l'en-tête de page, sans défilement ajouté.
      // La ligne du bouton est la dernière de l'en-tête de page (`ligneContexte` d'`AxeBanner`) :
      // un calque qui commence sous elle ne recouvre ni l'en-tête ni la barre de sélection.
      const b = await boite(bouton(page))
      expect(c.y, 'AC8 · le calque ne recouvre pas l’en-tête de page').toBeGreaterThanOrEqual(b.y + b.height)
      const apres = await page.evaluate(() => ({
        h: document.documentElement.scrollHeight,
        debord: document.documentElement.scrollWidth - window.innerWidth,
      }))
      expect(apres.h, 'AC8 · aucune hauteur de page ajoutée').toBeLessThanOrEqual(hauteurPage)
      expect(apres.debord, 'AC8 · aucun défilement horizontal').toBeLessThanOrEqual(0)
      await page.screenshot({ path: test.info().outputPath(`calque-${largeur}.png`) })
    })

    test('AC2 : la vue reste montée, inerte, et garde son zoom', async ({ page }) => {
      if (!(await preparer(page, '?repr=icicle'))) return
      await expect(vue(page)).not.toHaveAttribute('inert')

      // Zoom par la molette sur le dessin (le pincement simulé n'existe pas dans Playwright).
      // Le dessin (sous l'enveloppe `aria-hidden` du host) arrive après le catalogue : on l'attend.
      const dessin = vue(page).locator('[aria-hidden="true"] svg').first()
      let zoomMesure: string | null = null
      if (await dessin.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true, () => false)) {
        const d = await boite(dessin)
        await page.mouse.move(d.x + d.width / 2, d.y + d.height / 2)
        await page.mouse.wheel(0, -400)
        const niveau = carteVue(page).getByTestId('repr-zoom-level')
        // ⚠️ `waitFor`, pas `isVisible` : ce dernier n'attend pas (son `timeout` est ignoré).
        if (await niveau.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true, () => false)) {
          zoomMesure = await niveau.textContent()
        }
      }
      if (zoomMesure === null) {
        test.info().annotations.push({ type: 'non mesuré', description: 'AC2 · zoom : le harnais ne rend pas de dessin zoomable' })
      }
      await page.evaluate(() => {
        ;(window as unknown as { __vue?: Element | null }).__vue = document.querySelector('[data-vue-representation] [aria-hidden="true"]')
      })

      await bouton(page).tap()
      await expect(calque(page)).toBeVisible()
      await expect(vue(page), 'AC2 · inert pendant l’ouverture').toHaveAttribute('inert', '')
      await calque(page).getByRole('button', { name: 'Fermer le choix de représentation' }).tap()
      await expect(calque(page)).toHaveCount(0)
      await expect(vue(page), 'AC2 · plus inert une fois fermé').not.toHaveAttribute('inert')

      const memeNoeud = await page.evaluate(() => {
        const avant = (window as unknown as { __vue?: Element | null }).__vue
        return !!avant && avant === document.querySelector('[data-vue-representation] [aria-hidden="true"]')
      })
      expect(memeNoeud, 'AC2 · la vue n’a pas été remontée').toBe(true)
      if (zoomMesure !== null) {
        await expect(carteVue(page).getByTestId('repr-zoom-level'), 'AC2 · zoom conservé').toHaveText(zoomMesure)
      }
    })

    test('AC3 : toucher une tuile applique, ferme, rend le focus et annonce', async ({ page }) => {
      if (!(await preparer(page))) return
      await bouton(page).tap()
      await calque(page).getByRole('radio', { name: /Rayonner/ }).tap()

      await expect(calque(page)).toHaveCount(0)
      await expect.poll(() => new URL(page.url()).searchParams.get('repr')).toBe('sunburst')
      await expect(page.getByRole('status').filter({ hasText: 'Représentation : Rayonnement' }).first()).toBeAttached()
      const focus = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))
      expect(focus, 'AC3 · focus sur le bouton Représentation').toBe('Représentation — Rayonnement')

      // La tuile active ferme sans rien changer.
      await bouton(page).tap()
      await calque(page).getByRole('radio', { name: /Rayonner/ }).tap()
      await expect(calque(page)).toHaveCount(0)
      expect(new URL(page.url()).searchParams.get('repr')).toBe('sunburst')
    })

    test('AC5, AC8 : la ligne « comment » au doigt, aucune pour la Galaxie', async ({ page }) => {
      if (!(await preparer(page, '?repr=icicle'))) return
      await bouton(page).tap()
      const actif = calque(page).getByRole('radio', { checked: true })
      const description = calque(page).locator(`[id="${await actif.getAttribute('aria-describedby')}"]`)
      await expect(description, 'AC5 · ligne doigt, reliée au radio actif').toContainText(DOIGT_EXPLORATION)
      const texte = (await description.textContent()) ?? ''
      expect(texte, 'AC8 · ni clic, ni double-clic, ni molette au doigt').not.toMatch(/clic|molette/i)

      // ← applique sans fermer : la Galaxie n'annonce aucun geste.
      await calque(page).getByRole('radio', { name: /Contempler/ }).focus()
      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press('ArrowRight')
      await expect(calque(page)).toBeVisible()
      const galaxie = calque(page).getByRole('radio', { name: /Contempler/ })
      await expect(galaxie).toHaveAttribute('aria-checked', 'true')
      const ligneGalaxie = calque(page).locator(`[id="${await galaxie.getAttribute('aria-describedby')}"]`)
      await expect(ligneGalaxie).not.toContainText(/Touchez|Pincez|Double-clic|Molette/)
    })
  })
}

test.describe('à 1280 × 800, avec toucher (iPad paysage, R-2)', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('AC5 : panneau flottant, ligne doigt', async ({ page }) => {
    if (!(await preparer(page, '?repr=icicle'))) return
    await bouton(page).tap()
    const panneau = page.locator('[role="dialog"][aria-modal="true"]')
    await expect(panneau).toBeVisible()
    await expect(panneau).toHaveClass(/w-64/)
    await expect(calque(page)).toHaveCount(0)
    await expect(panneau).toContainText(DOIGT_EXPLORATION)
  })
})

test.describe('à 1280 × 800, sans toucher (ordinateur)', () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false })

  test('AC5, AC6 : panneau flottant inchangé, ligne souris, toucher une tuile applique sans fermer', async ({ page }) => {
    if (!(await preparer(page, '?repr=icicle'))) return
    await bouton(page).click()
    const panneau = page.locator('[role="dialog"][aria-modal="true"]')
    await expect(panneau).toBeVisible()
    await expect(panneau).toHaveClass(/absolute top-full right-0/)
    await expect(panneau).toContainText(SOURIS_EXPLORATION)
    await expect(calque(page)).toHaveCount(0)

    await panneau.getByRole('radio', { name: /Rayonner/ }).click()
    await expect.poll(() => new URL(page.url()).searchParams.get('repr')).toBe('sunburst')
    await expect(panneau, 'AC6 · le panneau flottant reste ouvert').toBeVisible()
    await page.screenshot({ path: test.info().outputPath('flottant-1280.png') })
    // Clic extérieur : ferme, comme avant.
    await page.mouse.click(5, 790)
    await expect(panneau).toHaveCount(0)
  })
})
