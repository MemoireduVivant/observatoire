// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'ÉTIQUETTE TACTILE, NON-RÉGRESSION SOURIS (story backlog-smartphone-10, AC12, R-1).
 *
 * Le geste décide, jamais la largeur : à la souris, à 390 comme à 1280, le survol montre
 * l'infobulle avec son pied « Cliquez pour… », le clic filtre directement, et rien de neuf
 * n'apparaît (ni bandeau, ni halo, ni Sommaire masqué).
 *
 * ⛔ Les titres ne contiennent aucun des motifs exclus par le `--grep-invert` de la CI.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from './mobile/_fixtures/routes'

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
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
}

const bandeau = (page: Page) => page.locator('[data-bandeau-etiquette]')

async function compteFiltres(zone: Locator): Promise<string | null> {
  const p = zone.locator('xpath=ancestor::*[@data-stat-calque-hote][1]').locator('[data-entonnoir-stat]')
  return (await p.count()) ? p.first().getAttribute('aria-label') : null
}

for (const largeur of [390, 1280]) {
  test.describe(`${largeur} px à la souris`, () => {
    test.use({ viewport: { width: largeur, height: 900 }, hasTouch: false, isMobile: false })

    test('territoire, bulles : survol = infobulle et son pied, clic = filtre direct, rien de neuf (AC12)', async ({ page }) => {
      await preparer(page, 'fiche-territoire')
      if (gateActif(page)) return nonMesure('gate d\'accès actif')
      await page.locator('[data-chart-key]').first().waitFor({ timeout: 90_000 }).catch(() => {})
      const zone = page.locator('[data-chart-key=groupes]')
      if (!(await zone.count())) return nonMesure('« Groupes taxonomiques » absent de ce harnais')
      const bulle = zone.locator('svg circle').nth(1)
      await bulle.waitFor({ timeout: 30_000 })
      await bulle.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      const sommaire = page.locator('[data-sommaire-flottant]')
      const sommaireAvant = (await sommaire.count()) ? await sommaire.getAttribute('class') : null
      const filtresAvant = await compteFiltres(zone)

      await bulle.hover()
      await expect(page.getByText(/^Cliquez pour filtrer par /).first()).toBeVisible({ timeout: 10_000 })
      await bulle.click()
      await expect.poll(() => compteFiltres(zone), { timeout: 10_000 }).not.toBe(filtresAvant)
      await page.waitForTimeout(300)
      await expect(bandeau(page)).toHaveCount(0)
      await expect(page.locator('[data-halo-etiquette]')).toHaveCount(0)
      if (sommaireAvant !== null) expect(await sommaire.getAttribute('class')).toBe(sommaireAvant)
    })

    test('fiche espèce, phénologie : survol = infobulle, clic = filtre direct, aucun bandeau (AC12)', async ({ page }) => {
      const skip = raisonDeSkip(routeOu('fiche-espece'))
      test.skip(skip !== null, skip ?? '')
      await preparer(page, 'fiche-espece')
      if (gateActif(page)) return nonMesure('gate d\'accès actif')
      const zone = page.locator('[data-testid=fiche-chart-phenologie]')
      await zone.waitFor({ timeout: 60_000 }).catch(() => {})
      if (!(await zone.count())) return nonMesure('« Phénologie mensuelle » absente de ce harnais')
      await zone.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      const points = () => zone.locator('svg circle').evaluateAll((els) => els
        .filter((e) => Number(e.getAttribute('r')) <= 3)
        .map((e) => { const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }))
      await expect.poll(async () => (await points()).length, { timeout: 30_000 }).toBe(12)
      const filtresAvant = await compteFiltres(zone)
      const p = (await points())[2]
      await page.mouse.move(p.x, p.y)
      await expect(page.getByText('Cliquez pour filtrer par ce mois')).toBeVisible({ timeout: 10_000 })
      await page.mouse.click(p.x, p.y)
      await expect.poll(() => compteFiltres(zone), { timeout: 10_000 }).not.toBe(filtresAvant)
      await page.waitForTimeout(300)
      await expect(bandeau(page)).toHaveCount(0)
      await expect(page.locator('[data-halo-etiquette]')).toHaveCount(0)
    })
  })
}
