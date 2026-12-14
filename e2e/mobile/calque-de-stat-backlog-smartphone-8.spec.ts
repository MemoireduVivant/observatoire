// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * LE CALQUE DE STAT (story backlog-smartphone-8, AC3, AC4, AC5, AC6, AC9, AC10, AC11).
 *
 * Ce qui s'ouvre depuis une stat s'ouvre DANS la stat : sous 1024 px, Infos, Vue tableau et le
 * menu d'actions ; à toute largeur au doigt, la liste des filtres de l'entonnoir. Cette spec
 * prouve en vrai moteur ce que jsdom ne voit pas : le calque dans l'écran, ses lignes de 44 px,
 * le plancher de 240 px, la fermeture au toucher d'une autre stat et pas au défilement, le
 * popover au survol intact à la souris.
 *
 * Territoire sur `mockTerritoireAPIs` (route `fiche-territoire` de `ROUTES_VISITEUR`), fiche
 * espèce par le bypass signé. Une donnée absente du harnais (aucun filtre actif, aucune info
 * résolue) donne une annotation « non mesuré », jamais un vert muet.
 *
 * ⛔ Les titres ne contiennent aucun des motifs exclus par le `--grep-invert` de la CI.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from './_fixtures/routes'

test.describe.configure({ timeout: 180_000 })

const routeOu = (id: string): RouteVisiteur => {
  const r = ROUTES_VISITEUR.find((x) => x.id === id)
  if (!r) throw new Error(`[smartphone-8] route introuvable dans ROUTES_VISITEUR : ${id}`)
  return r
}

/** Le gate d'accès a redirigé : rien à mesurer ici (même convention que `routes.ts`). */
function gateActif(page: Page): boolean {
  return page.url().includes('/acces')
}

/**
 * Masque le panneau d'erreurs de `next dev` (`nextjs-portal`). Le mock MapTiler (`abort()`, voir
 * `mock-api.ts`) y loge une erreur console, et à 1280 le panneau s'ouvre parfois en grand par-dessus
 * la page : il intercepte alors les touchers. Artefact du serveur de DÉVELOPPEMENT, étranger au
 * calque ; on le cache plutôt que de laisser un toucher échouer pour une raison qu'il ne nomme pas.
 */
async function preparer(page: Page, id: string) {
  await routeOu(id).preparer(page)
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
}

function nonMesure(raison: string) {
  test.info().annotations.push({ type: 'non mesuré', description: raison })
}

/** La première stat hôte qui expose le ⋯ du calque (une carte de graphique). */
async function premiereStatAvecMenu(page: Page): Promise<Locator> {
  const plus = page.getByRole('button', { name: "Plus d'actions" }).first()
  await plus.waitFor({ timeout: 60_000 })
  const stat = plus.locator('xpath=ancestor::*[@data-stat-calque-hote][1]')
  await stat.scrollIntoViewIfNeeded()
  return stat
}

/**
 * Premier toucher après chargement. Sous `next dev`, la compilation à froid peut re-rendre la
 * carte entre le toucher et l'ouverture (vu une fois sur une passe complète, jamais en isolé).
 * On ne re-touche QUE si aucun calque n'est apparu : jamais un double toucher qui refermerait.
 */
async function ouvrir(bouton: Locator, calque: Locator) {
  await expect(async () => {
    if (!(await calque.isVisible())) await bouton.tap()
    await expect(calque).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 20_000 })
}

/** Aucune barre de défilement horizontale de page (AC11). */
async function pasDeDebordement(page: Page) {
  const { sw, vw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth }))
  expect(sw, `la page déborde de ${sw - vw} px`).toBeLessThanOrEqual(vw)
}

for (const largeur of [390, 768]) {
  test.describe(`${largeur} px au doigt`, () => {
    test.use({ viewport: { width: largeur, height: 844 }, hasTouch: true, isMobile: largeur < 1024 })

    test('territoire : ⋯ ouvre le calque Actions dans la stat, lignes de 44 px dans l\'écran (AC4, AC11)', async ({ page }) => {
      await preparer(page, 'fiche-territoire')
      if (gateActif(page)) return nonMesure('gate d\'accès actif')
      const stat = await premiereStatAvecMenu(page)
      await expect(stat.getByRole('button', { name: "Options d'export" })).toHaveCount(0)
      const calque = stat.getByRole('dialog', { name: /^Actions : / })
      await ouvrir(stat.getByRole('button', { name: "Plus d'actions" }), calque)
      await expect(stat.getByRole('dialog')).toHaveCount(1)
      // Aucun voile sur la page (P7-4).
      await expect(page.locator('.fixed.inset-0.z-40')).toHaveCount(0)
      const lignes = calque.locator('[data-stat-overlay] button, button').filter({ hasNotText: /^$/ })
      const n = await lignes.count()
      for (let i = 0; i < n; i++) {
        const b = (await lignes.nth(i).boundingBox())!
        expect(b.x, 'une ligne du menu sort par la gauche').toBeGreaterThanOrEqual(0)
        expect(b.x + b.width, 'une ligne du menu sort par la droite').toBeLessThanOrEqual(largeur)
      }
      for (const nom of ['Plein écran', 'Vue tableau', 'PNG', 'Exporter les données', 'Code embed']) {
        const l = calque.getByRole('button', { name: nom })
        if (await l.count()) expect((await l.boundingBox())!.height, `${nom} : ligne trop basse`).toBeGreaterThanOrEqual(44)
      }
      // Le titre de la carte reste visible au-dessus du calque.
      // Mesurés dans le MÊME instant : deux `boundingBox()` successifs peuvent encadrer un
      // défilement de page et se décaler de quelques pixels.
      const { basTitre, hautCalque } = await stat.evaluate((el) => ({
        basTitre: el.querySelector('h3')!.getBoundingClientRect().bottom,
        hautCalque: el.querySelector('[role="dialog"]')!.getBoundingClientRect().top,
      }))
      expect(basTitre, 'le calque recouvre le titre').toBeLessThanOrEqual(hautCalque + 1)
      // Une seule croix (le panneau dans le calque n'a plus la sienne).
      await expect(calque.getByRole('button', { name: /^Fermer/ })).toHaveCount(1)
      await pasDeDebordement(page)
    })

    test('territoire : Infos, puis Actions, puis Vue tableau : un seul calque à la fois (AC2)', async ({ page }) => {
      await preparer(page, 'fiche-territoire')
      if (gateActif(page)) return nonMesure('gate d\'accès actif')
      const stat = await premiereStatAvecMenu(page)
      const infos = stat.getByTitle('Informations sur ce graphique')
      if (!(await infos.count())) return nonMesure('aucune info résolue sur la première stat')
      await ouvrir(infos, stat.getByRole('dialog', { name: /^Infos : / }))
      await stat.getByRole('button', { name: "Plus d'actions" }).tap()
      await expect(stat.getByRole('dialog')).toHaveCount(1)
      const tableau = stat.getByRole('dialog').getByRole('button', { name: 'Vue tableau' })
      if (!(await tableau.count())) return nonMesure('Vue tableau désactivée dans ce harnais')
      await tableau.tap()
      await expect(stat.getByRole('dialog', { name: /^Vue tableau : / })).toBeVisible()
      await expect(stat.getByRole('dialog')).toHaveCount(1)
    })

    test('territoire : fermetures (AC3) : X, Échap, même stat, défilement, autre stat', async ({ page }) => {
      await preparer(page, 'fiche-territoire')
      if (gateActif(page)) return nonMesure('gate d\'accès actif')
      const stat = await premiereStatAvecMenu(page)
      const plus = stat.getByRole('button', { name: "Plus d'actions" })
      const calque = stat.getByRole('dialog')

      await ouvrir(plus, calque)
      await calque.getByRole('button', { name: 'Fermer les actions' }).tap()
      await expect(calque).toHaveCount(0)

      await plus.tap()
      await page.keyboard.press('Escape')
      await expect(calque).toHaveCount(0)

      await plus.tap()
      await plus.tap() // re-toucher du bouton d'origine
      await expect(calque).toHaveCount(0)

      await plus.tap()
      await stat.locator('h3').first().tap() // la même stat
      await expect(calque).toHaveCount(1)
      await page.mouse.wheel(0, 300) // défilement de page
      await page.waitForTimeout(300)
      await expect(calque).toHaveCount(1)

      const autre = stat.locator('xpath=following::*[@data-stat-calque-hote][1]')
      await autre.locator('h3').first().scrollIntoViewIfNeeded()
      await autre.locator('h3').first().tap()
      await expect(calque).toHaveCount(0)
    })

    test('fiche espèce : ⋯ ouvre le calque Actions dans la zone graphe (AC4)', async ({ page }) => {
      const route = routeOu('fiche-espece')
      const skip = raisonDeSkip(route)
      test.skip(skip !== null, skip ?? '')
      await preparer(page, 'fiche-espece')
      if (gateActif(page)) return nonMesure('gate d\'accès actif')
      const plus = page.getByRole('button', { name: "Plus d'actions" }).first()
      if (!(await plus.count())) return nonMesure('aucune carte de fiche n\'expose de menu dans ce harnais')
      await plus.scrollIntoViewIfNeeded()
      await plus.tap()
      const calque = page.getByRole('dialog', { name: /^Actions : / })
      await expect(calque).toBeVisible()
      const zone = calque.locator('xpath=..')
      expect(await zone.getAttribute('data-testid')).toMatch(/^fiche-chart-/)
      await pasDeDebordement(page)
    })
  })
}

for (const largeur of [390, 768, 1280]) {
  test.describe(`${largeur} px au doigt : l'entonnoir`, () => {
    test.use({ viewport: { width: largeur, height: 844 }, hasTouch: true, isMobile: largeur < 1024 })

    test('un toucher ouvre le calque Filtres, le popover reste caché, un second ferme (AC5)', async ({ page }) => {
      await preparer(page, 'fiche-territoire')
      if (gateActif(page)) return nonMesure('gate d\'accès actif')
      await page.getByRole('button', { name: /Plus d'actions|Options d'export/ }).first().waitFor({ timeout: 60_000 })
      const pastille = page.getByRole('button', { name: /^Filtres actifs/ }).first()
      if (!(await pastille.count())) return nonMesure('aucun filtre actif dans ce harnais')
      await pastille.scrollIntoViewIfNeeded()
      const calque = page.getByRole('dialog', { name: 'Filtres' })
      await ouvrir(pastille, calque)
      await expect(pastille).toHaveAttribute('aria-expanded', 'true')
      const croix = calque.getByRole('button', { name: /^Supprimer le filtre/ }).first()
      expect((await croix.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      // Le popover de CETTE pastille n'est pas rendu pendant le calque ; ceux des autres stats
      // restent à opacité 0 (`:visible` de Playwright ignore l'opacité : on la lit).
      await expect(pastille.locator('xpath=..').locator('.w-\\[280px\\]')).toHaveCount(0)
      const opacites = await page.locator('.w-\\[280px\\]').evaluateAll((els) =>
        els.map((e) => getComputedStyle(e.parentElement!).opacity))
      expect(opacites.filter((o) => o !== '0'), 'un popover au survol visible pendant le calque').toEqual([])
      await pastille.tap()
      await expect(calque).toHaveCount(0)
    })
  })
}

test.describe('1280 px à la souris : l\'ordinateur inchangé (AC6, AC10)', () => {
  test.use({ viewport: { width: 1280, height: 900 }, hasTouch: false, isMobile: false })

  test('chevron d\'ordinateur, survol de l\'entonnoir, clavier épingle', async ({ page }) => {
    await preparer(page, 'fiche-territoire')
    if (gateActif(page)) return nonMesure('gate d\'accès actif')
    await page.getByRole('button', { name: "Options d'export" }).first().waitFor({ timeout: 60_000 })
    await expect(page.getByRole('button', { name: "Plus d'actions" })).toHaveCount(0)

    const pastille = page.getByRole('button', { name: /^Filtres actifs/ }).first()
    if (!(await pastille.count())) return nonMesure('aucun filtre actif dans ce harnais')
    await pastille.scrollIntoViewIfNeeded()
    await pastille.hover()
    const popover = pastille.locator('xpath=..').locator('.w-\\[280px\\]')
    await expect(popover).toBeVisible()
    await pastille.click()
    await expect(page.getByRole('dialog', { name: 'Filtres' })).toHaveCount(0)
    await expect(pastille).toHaveAttribute('aria-expanded', 'false')

    await page.mouse.move(0, 0)
    await pastille.focus()
    await page.keyboard.press('Enter')
    await expect(pastille).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('Escape')
    await expect(pastille).toHaveAttribute('aria-expanded', 'false')
  })
})

test.describe('390 px : plancher de 240 px, sans boucle ResizeObserver (AC9)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('ouvrir et fermer dix fois : hauteur rendue, aucune erreur ResizeObserver', async ({ page }) => {
    const erreurs: string[] = []
    page.on('console', (m) => { if (/ResizeObserver/.test(m.text())) erreurs.push(m.text()) })
    page.on('pageerror', (e) => { if (/ResizeObserver/.test(e.message)) erreurs.push(e.message) })
    await preparer(page, 'fiche-territoire')
    if (gateActif(page)) return nonMesure('gate d\'accès actif')
    // Une stat à défilement horizontal si le harnais en rend une, sinon la première.
    await page.getByRole('button', { name: "Plus d'actions" }).first().waitFor({ timeout: 60_000 })
    const defilable = page.locator('[data-stat-calque-hote]').filter({ has: page.getByRole('group', { name: /défilable/ }) })
    const stat = (await defilable.count()) ? defilable.first() : await premiereStatAvecMenu(page)
    if (!(await defilable.count())) nonMesure('aucune stat à défilement horizontal rendue à 390 dans ce harnais')
    await stat.scrollIntoViewIfNeeded()
    const zone = stat.locator('[data-chart-key]').first()
    const avant = (await zone.boundingBox())!.height
    const plus = stat.getByRole('button', { name: "Plus d'actions" })
    for (let i = 0; i < 10; i++) {
      await plus.tap()
      await expect(zone).toHaveAttribute('data-overlay-open', '')
      expect((await zone.boundingBox())!.height).toBeGreaterThanOrEqual(240)
      await plus.tap()
      await expect(zone).not.toHaveAttribute('data-overlay-open', /.*/)
    }
    expect(Math.abs((await zone.boundingBox())!.height - avant)).toBeLessThanOrEqual(1)
    expect(erreurs, 'erreur ResizeObserver en console').toEqual([])
  })
})
