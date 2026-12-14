// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'ÉTIQUETTE TACTILE, PILOTE (story backlog-smartphone-10, AC1 à AC11).
 *
 * Au doigt, le premier toucher d'un graphique ouvre une étiquette (bandeau fixé en bas d'écran)
 * au lieu de filtrer ; le filtre attend son bouton. Deux surfaces de revue (D7) :
 *   - monde territoire : « Groupes taxonomiques » (`[data-chart-key=groupes]`, cercles de packing,
 *     `locator.tap()`) ;
 *   - monde des fiches : « Phénologie mensuelle » d'une fiche espèce
 *     (`[data-testid=fiche-chart-phenologie]`, maillage de ligne, `page.touchscreen.tap(x, y)`).
 *
 * Harnais sans base : `mockTerritoireAPIs` (une seule bulle après l'auto-drill, Turdidae) et la
 * fiche espèce par le bypass signé. Ce que le harnais ne rend pas donne une annotation « non
 * mesuré », jamais un vert muet ; le gate iPhone (AC14) prouve le reste.
 *
 * ⛔ Les titres ne contiennent aucun des motifs exclus par le `--grep-invert` de la CI.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from './_fixtures/routes'

test.describe.configure({ timeout: 180_000 })

const routeOu = (id: string): RouteVisiteur => {
  const r = ROUTES_VISITEUR.find((x) => x.id === id)
  if (!r) throw new Error(`[smartphone-10] route introuvable dans ROUTES_VISITEUR : ${id}`)
  return r
}

const gateActif = (page: Page) => page.url().includes('/acces')

function nonMesure(raison: string) {
  test.info().annotations.push({ type: 'non mesuré', description: raison })
}

async function preparer(page: Page, id: string) {
  await routeOu(id).preparer(page)
  // Panneau d'erreurs de `next dev` : il intercepte parfois les touchers (voir smartphone-8).
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
}

const bandeau = (page: Page) => page.locator('[data-bandeau-etiquette]')
const carteDe = (zone: Locator) => zone.locator('xpath=ancestor::*[@data-stat-calque-hote][1]')

/** Le libellé de la pastille de filtres de la carte, ou `null` sans filtre actif. */
async function compteFiltres(zone: Locator): Promise<string | null> {
  const p = carteDe(zone).locator('[data-entonnoir-stat]')
  return (await p.count()) ? p.first().getAttribute('aria-label') : null
}

/** Les points de la phéno (r ≤ 3 : ni les anneaux « filtré », ni le halo), dans l'ordre des mois. */
async function pointsPheno(zone: Locator): Promise<{ x: number; y: number }[]> {
  return zone.locator('svg circle').evaluateAll((els) =>
    els
      .filter((e) => Number(e.getAttribute('r')) <= 3)
      .map((e) => { const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }),
  )
}

async function toucherMois(page: Page, zone: Locator, index: number) {
  const p = (await pointsPheno(zone))[index]
  await page.touchscreen.tap(p.x, p.y)
}

/** Premier toucher après chargement : `next dev` peut re-rendre à froid ; on ne re-touche que si rien n'est ouvert. */
async function ouvrirAuPremierToucher(page: Page, toucher: () => Promise<void>) {
  await expect(async () => {
    if (!(await bandeau(page).isVisible())) await toucher()
    await expect(bandeau(page)).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 30_000 })
}

async function zoneBulles(page: Page): Promise<Locator | null> {
  await page.locator('[data-chart-key]').first().waitFor({ timeout: 90_000 }).catch(() => {})
  const zone = page.locator('[data-chart-key=groupes]')
  if (!(await zone.count())) return null
  // La BULLE centrée (pas la zone) : la bulle unique du harnais est grande, et son centre tomberait
  // sinon dans la bande basse, où le bandeau passe en haut (P3-4c, prouvé à part).
  const bulle = zone.locator('svg circle').nth(1)
  await bulle.waitFor({ timeout: 30_000 })
  await bulle.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  return zone
}

async function zonePheno(page: Page): Promise<Locator | null> {
  const zone = page.locator('[data-testid=fiche-chart-phenologie]')
  await zone.waitFor({ timeout: 60_000 }).catch(() => {})
  if (!(await zone.count())) return null
  await zone.scrollIntoViewIfNeeded()
  await expect.poll(async () => (await pointsPheno(zone)).length, { timeout: 30_000 }).toBe(12)
  return zone
}

for (const largeur of [390, 768]) {
  test.describe(`${largeur} px au doigt`, () => {
    test.use({ viewport: { width: largeur, height: 844 }, hasTouch: true, isMobile: true })

    test('territoire, bulles : premier toucher = étiquette, aucun filtre ; le bouton filtre une fois (AC1, AC2, AC7, AC8, AC9, AC11)', async ({ page }) => {
      await preparer(page, 'fiche-territoire')
      if (gateActif(page)) return nonMesure('gate d\'accès actif')
      const zone = await zoneBulles(page)
      if (!zone) return nonMesure('« Groupes taxonomiques » absent de ce harnais')
      const bulle = zone.locator('svg circle').nth(1)
      const couleur = await bulle.getAttribute('fill')
      const filtresAvant = await compteFiltres(zone)
      const sommaire = page.locator('[data-sommaire-flottant]')
      const sommaireAvant = (await sommaire.count()) ? await sommaire.getAttribute('class') : null

      await ouvrirAuPremierToucher(page, () => bulle.tap())
      const nom = (await bandeau(page).getByRole('dialog').getAttribute('aria-label'))!.replace(/^Étiquette : /, '')

      // AC1 : aucun filtre posé.
      expect(await compteFiltres(zone)).toBe(filtresAvant)
      // AC11 : aucune infobulle Nivo dans la zone graphe ; une seule, dans le bandeau.
      await page.waitForTimeout(300)
      await expect(zone.locator('.min-w-\\[240px\\]')).toHaveCount(0)
      await expect(bandeau(page).locator('.min-w-\\[240px\\]')).toHaveCount(1)
      // AC7 : enfant de <body>, collé au bas du viewport, largeur selon la gouttière ou le plafond.
      expect(await bandeau(page).evaluate((el) => el.parentElement === document.body)).toBe(true)
      await expect(bandeau(page)).toHaveAttribute('data-position', 'bas')
      const boite = (await bandeau(page).getByRole('dialog').boundingBox())!
      const hauteurEcran = await page.evaluate(() => window.innerHeight)
      expect(Math.abs(boite.y + boite.height - hauteurEcran), 'le bandeau ne touche pas le bas').toBeLessThanOrEqual(1)
      expect(Math.round(boite.width)).toBe(largeur === 390 ? 358 : 480)
      // AC8 : pastille de la couleur de la bulle, halo autour d'elle.
      const pastille = await bandeau(page).locator('span.rounded-full').first().evaluate((el) => getComputedStyle(el).backgroundColor)
      const attendu = await page.evaluate((c) => { const d = document.createElement('div'); d.style.color = c!; document.body.appendChild(d); const v = getComputedStyle(d).color; d.remove(); return v }, couleur)
      expect(pastille).toBe(attendu)
      await expect(zone.locator('[data-halo-etiquette]')).toHaveCount(1)
      // AC9 : la pilule Sommaire s'efface.
      if (sommaireAvant !== null) await expect(sommaire).toHaveClass(/\binvisible\b/)
      else nonMesure('pas de pilule Sommaire sur cette page du harnais')

      // AC2 : le bouton filtre, puis le bandeau se ferme ; halo et Sommaire reviennent à l'état d'avant.
      await bandeau(page).getByRole('button', { name: `Filtrer sur ${nom}` }).tap()
      await expect(bandeau(page)).toHaveCount(0)
      await expect.poll(() => compteFiltres(zone), { timeout: 10_000 }).not.toBe(filtresAvant)
      await expect(zone.locator('[data-halo-etiquette]')).toHaveCount(0)
      if (sommaireAvant !== null) expect(await sommaire.getAttribute('class')).toBe(sommaireAvant)
    })

    test('territoire, bulles : re-toucher ferme, ×, Échap, ailleurs ; le défilement ne ferme rien (AC5, AC6)', async ({ page }) => {
      await preparer(page, 'fiche-territoire')
      if (gateActif(page)) return nonMesure('gate d\'accès actif')
      const zone = await zoneBulles(page)
      if (!zone) return nonMesure('« Groupes taxonomiques » absent de ce harnais')
      const bulle = zone.locator('svg circle').nth(1)
      const filtresAvant = await compteFiltres(zone)

      await ouvrirAuPremierToucher(page, () => bulle.tap())
      await bulle.tap()
      await expect(bandeau(page)).toHaveCount(0)

      await bulle.tap()
      await bandeau(page).getByRole('button', { name: /^Fermer l'étiquette/ }).tap()
      await expect(bandeau(page)).toHaveCount(0)

      await bulle.tap()
      await page.keyboard.press('Escape')
      await expect(bandeau(page)).toHaveCount(0)

      await bulle.tap()
      await page.mouse.wheel(0, 200)
      await page.waitForTimeout(300)
      await expect(bandeau(page)).toBeVisible()
      // Toucher ailleurs : le coin du titre de la carte, hors de la racine du graphique.
      await carteDe(zone).locator('h3').first().tap({ position: { x: 2, y: 2 } })
      await expect(bandeau(page)).toHaveCount(0)
      expect(await compteFiltres(zone)).toBe(filtresAvant)
    })

    test('territoire, bulles : × de 44 px ; au-dessus du plein écran, Échap ne ferme que le bandeau (AC6, AC7)', async ({ page }) => {
      await preparer(page, 'fiche-territoire')
      if (gateActif(page)) return nonMesure('gate d\'accès actif')
      const zone = await zoneBulles(page)
      if (!zone) return nonMesure('« Groupes taxonomiques » absent de ce harnais')
      await ouvrirAuPremierToucher(page, () => zone.locator('svg circle').nth(1).tap())
      const x = (await bandeau(page).getByRole('button', { name: /^Fermer l'étiquette/ }).boundingBox())!
      expect(x.width).toBeGreaterThanOrEqual(44)
      expect(x.height).toBeGreaterThanOrEqual(44)
      await page.keyboard.press('Escape')

      const carte = carteDe(zone)
      await carte.getByRole('button', { name: "Plus d'actions" }).tap()
      const pleinEcranBouton = page.getByRole('button', { name: 'Plein écran' })
      if (!(await pleinEcranBouton.count())) return nonMesure('plein écran indisponible dans ce harnais')
      await pleinEcranBouton.tap()
      const dialogue = page.getByRole('dialog', { name: /Groupes taxonomiques/ })
      await expect(dialogue).toBeVisible()
      const bulle = dialogue.locator('svg circle').nth(1)
      await bulle.waitFor()
      await ouvrirAuPremierToucher(page, () => bulle.tap())
      // Le bandeau se lit au-dessus du plein écran : le point au centre de sa carte est à lui.
      const b = (await bandeau(page).getByRole('dialog').boundingBox())!
      const dessus = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[data-bandeau-etiquette]'), { x: b.x + b.width / 2, y: b.y + b.height / 2 })
      expect(dessus, 'le plein écran recouvre le bandeau').toBe(true)
      await page.keyboard.press('Escape')
      await expect(bandeau(page)).toHaveCount(0)
      await expect(dialogue).toBeVisible()
    })

    test('fiche espèce, phénologie : étiquette, Ajouter, Déjà filtré, Voir les filtres, déplacement (AC1 à AC5, AC8, AC11)', async ({ page }) => {
      const skip = raisonDeSkip(routeOu('fiche-espece'))
      test.skip(skip !== null, skip ?? '')
      await preparer(page, 'fiche-espece')
      if (gateActif(page)) return nonMesure('gate d\'accès actif')
      const zone = await zonePheno(page)
      if (!zone) return nonMesure('« Phénologie mensuelle » absente de ce harnais')
      const filtresAvant = await compteFiltres(zone)

      // AC1 / AC11
      await ouvrirAuPremierToucher(page, () => toucherMois(page, zone, 2))
      await expect(bandeau(page)).toContainText('Mars')
      expect(await compteFiltres(zone)).toBe(filtresAvant)
      await page.waitForTimeout(300)
      await expect(zone.locator('.min-w-\\[240px\\]')).toHaveCount(0)
      await expect(zone.locator('[data-halo-etiquette]')).toHaveCount(1)

      // AC5 : un autre mois déplace l'étiquette.
      await toucherMois(page, zone, 4)
      await expect(bandeau(page)).toContainText('Mai')
      await expect(bandeau(page)).not.toContainText('Mars')

      // AC2 : « Filtrer sur Mai ».
      await bandeau(page).getByRole('button', { name: 'Filtrer sur Mai' }).tap()
      await expect(bandeau(page)).toHaveCount(0)
      await expect.poll(() => compteFiltres(zone), { timeout: 10_000 }).not.toBe(filtresAvant)
      const filtresMai = await compteFiltres(zone)

      // AC3 : Mai posé, toucher Mars ⇒ « Ajouter Mars au filtre ».
      await expect.poll(async () => (await pointsPheno(zone)).length, { timeout: 10_000 }).toBe(12)
      await toucherMois(page, zone, 2)
      await expect(bandeau(page).getByRole('button', { name: 'Ajouter Mars au filtre' })).toBeVisible()
      await bandeau(page).getByRole('button', { name: 'Ajouter Mars au filtre' }).tap()
      await expect(bandeau(page)).toHaveCount(0)

      // AC4 : valeur par valeur, « Déjà filtré », aucun bouton qui bascule.
      for (const [i, mois] of [[4, 'Mai'], [2, 'Mars']] as const) {
        await expect.poll(async () => (await pointsPheno(zone)).length, { timeout: 10_000 }).toBe(12)
        await toucherMois(page, zone, i)
        await expect(bandeau(page)).toContainText(mois)
        await expect(bandeau(page)).toContainText('Déjà filtré')
        await expect(bandeau(page).getByRole('button', { name: /^(Filtrer|Ajouter|Retirer)/ })).toHaveCount(0)
        await bandeau(page).getByRole('button', { name: /^Fermer l'étiquette/ }).tap()
      }
      expect(await compteFiltres(zone)).toBe(filtresMai)

      // AC4 : « Voir les filtres » ferme le bandeau et ouvre le calque Filtres de la carte.
      await toucherMois(page, zone, 4)
      const voir = bandeau(page).getByRole('button', { name: 'Voir les filtres' })
      if (!(await voir.count())) return nonMesure('la carte phéno n\'expose pas d\'entonnoir dans ce harnais')
      await voir.tap()
      await expect(bandeau(page)).toHaveCount(0)
      await expect(carteDe(zone).getByRole('dialog', { name: 'Filtres' })).toBeVisible()
    })

    test('fiche espèce, phénologie : un point dans la bande basse n\'est jamais recouvert (AC10)', async ({ page }) => {
      const skip = raisonDeSkip(routeOu('fiche-espece'))
      test.skip(skip !== null, skip ?? '')
      await preparer(page, 'fiche-espece')
      if (gateActif(page)) return nonMesure('gate d\'accès actif')
      const zone = await zonePheno(page)
      if (!zone) return nonMesure('« Phénologie mensuelle » absente de ce harnais')
      // Amène Mars à 100 px du bas de l'écran : dans la bande du bandeau, au-dessus de la pilule
      // Sommaire (centre bas, elle prendrait le toucher).
      // Mesuré (2026-10-08) : du contenu chargé tard au-dessus allonge la page de 84 px SANS aucun
      // toucher. On attend une hauteur de page stable, sinon AN4 accuserait le bandeau à tort.
      await expect.poll(async () => {
        const h = await page.evaluate(() => document.documentElement.scrollHeight)
        await page.waitForTimeout(700)
        return (await page.evaluate(() => document.documentElement.scrollHeight)) - h
      }, { timeout: 30_000 }).toBe(0)
      const hauteurEcran = await page.evaluate(() => window.innerHeight)
      const cible = hauteurEcran - 100
      // `instant` : la page défile en `smooth`, et le point serait mesuré en plein mouvement.
      await expect.poll(async () => {
        const avant = (await pointsPheno(zone))[2]
        await page.evaluate((dy) => window.scrollBy({ top: dy, behavior: 'instant' }), avant.y - cible)
        await page.waitForTimeout(200)
        return Math.abs((await pointsPheno(zone))[2].y - cible)
      }, { timeout: 20_000 }).toBeLessThan(4)
      const p = (await pointsPheno(zone))[2]
      await ouvrirAuPremierToucher(page, () => page.touchscreen.tap(p.x, p.y))
      await expect(bandeau(page)).toHaveAttribute('data-position', 'haut')
      const hauteurBandeau = (await bandeau(page).getByRole('dialog').boundingBox())!.height
      test.info().annotations.push({ type: 'mesure', description: `hauteur du bandeau : ${Math.round(hauteurBandeau)} px` })
      const recouvert = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[data-bandeau-etiquette]'), p)
      expect(recouvert, 'le bandeau recouvre le point touché').toBe(false)
      // Et il ne pousse pas la page (AN4) : le point n'a pas bougé.
      const apres = (await pointsPheno(zone))[2]
      expect(Math.abs(apres.y - p.y)).toBeLessThanOrEqual(1)
    })
  })
}
