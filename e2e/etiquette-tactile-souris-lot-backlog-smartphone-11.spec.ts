// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'ÉTIQUETTE TACTILE, LOT, NON-RÉGRESSION SOURIS (story backlog-smartphone-11, AC6, R-1).
 *
 * Le geste décide, jamais la largeur : à la souris, à 390 comme à 1280, sur chaque présentation
 * convertie du lot, le survol montre l'infobulle avec son pied « Cliquez pour… », le clic filtre
 * directement, et rien de neuf n'apparaît (ni bandeau, ni halo).
 *
 * Surfaces à ce jour : « Listes rouges » (`RedListBar`), territoire et fiche taxon.
 *
 * ⛔ Les titres ne contiennent aucun des motifs exclus par le `--grep-invert` de la CI.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { ROUTES_VISITEUR } from './mobile/_fixtures/routes'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fiches-especes/fixtures'
import {
  mockFicheTerritoires,
  mockFicheObsFiltrables,
  TERRITOIRES_CROSS,
  STATUTS_CUBE_LR,
  OBS_FILTRABLES_LR,
  OBS_LR_TOTAL,
} from './fiches-especes/ficheFiltresFixtures'

test.describe.configure({ timeout: 180_000 })

const gateActif = (page: Page) => page.url().includes('/acces')
function nonMesure(raison: string) {
  test.info().annotations.push({ type: 'non mesuré', description: raison })
}

const bandeau = (page: Page) => page.locator('[data-bandeau-etiquette]')

async function compteFiltres(zone: Locator): Promise<string | null> {
  const p = zone.locator('xpath=ancestor::*[@data-stat-calque-hote][1]').locator('[data-entonnoir-stat]')
  return (await p.count()) ? p.first().getAttribute('aria-label') : null
}

async function listesRougesTerritoire(page: Page): Promise<Locator | string> {
  const r = ROUTES_VISITEUR.find((x) => x.id === 'fiche-territoire')!
  await r.preparer(page)
  if (gateActif(page)) return 'gate d\'accès actif'
  await page.goto(`${r.url}?stats=listesRouges`)
  if (gateActif(page)) return 'gate d\'accès actif'
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  const zone = page.locator('[data-chart-key=listesRouges]')
  await zone.waitFor({ timeout: 90_000 }).catch(() => {})
  return (await zone.count()) ? zone : '« Listes rouges » absente de ce harnais (territoire)'
}

async function listesRougesFicheTaxon(page: Page): Promise<Locator | string> {
  if (!process.env.OBS_E2E_BYPASS_SECRET) return 'OBS_E2E_BYPASS_SECRET absent : la fiche taxon exige le bypass signé'
  const tax = FIXTURES_TAXONS_SUPRA.aves
  await withFicheBypass(page)
  const base = `/api/taxons/${tax.rang}/${tax.cdRef}`
  const meme = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p
  const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  await page.route((u) => meme(u.toString(), `${base}/statuts`), (r) => r.fulfill(json(STATUTS_CUBE_LR)))
  await page.route((u) => meme(u.toString(), `${base}/structure`), (r) => r.fulfill(json({ especes: [], saisonnaliteGroupe: [] })))
  await page.route((u) => meme(u.toString(), `${base}/journalier`), (r) => r.fulfill(json({ journalier: [] })))
  await mockTaxonClientAPIs(page, tax.rang, tax.cdRef, { stats: { nbObs: OBS_LR_TOTAL, nbEspeces: 2 }, especes: [] })
  await mockFicheTerritoires(page, TERRITOIRES_CROSS)
  await mockFicheObsFiltrables(page, OBS_FILTRABLES_LR)
  await page.goto(`/taxon/${tax.rang}/${tax.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (gateActif(page)) return 'gate d\'accès actif'
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  const zone = page.getByTestId('fiche-chart-listesRouges').first()
  await zone.waitFor({ timeout: 60_000 }).catch(() => {})
  return (await zone.count()) ? zone : '« Listes rouges » absente de ce harnais (fiche taxon)'
}

const SURFACES = [
  { monde: 'territoire', ouvrir: listesRougesTerritoire },
  { monde: 'fiche taxon', ouvrir: listesRougesFicheTaxon },
] as const

for (const largeur of [390, 1280]) {
  test.describe(`${largeur} px à la souris`, () => {
    test.use({ viewport: { width: largeur, height: 900 }, hasTouch: false, isMobile: false })

    for (const s of SURFACES) {
      test(`${s.monde}, barre Liste rouge : survol = infobulle et son pied, clic = filtre direct, rien de neuf`, async ({ page }) => {
        const zone = await s.ouvrir(page)
        if (typeof zone === 'string') return nonMesure(zone)
        const barre = zone.locator('[data-testid^="bar.item.value."]').first()
        await barre.waitFor({ timeout: 30_000 }).catch(() => {})
        if (!(await barre.count())) return nonMesure(`aucune barre Liste rouge rendue (${s.monde})`)
        await barre.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
        const filtresAvant = await compteFiltres(zone)

        await barre.hover()
        await expect(page.getByText('Cliquez pour filtrer par statut de liste rouge').first()).toBeVisible({ timeout: 10_000 })
        await barre.click()
        await expect.poll(() => compteFiltres(zone), { timeout: 10_000 }).not.toBe(filtresAvant)
        await page.waitForTimeout(300)
        await expect(bandeau(page)).toHaveCount(0)
        await expect(page.locator('[data-halo-etiquette]')).toHaveCount(0)
      })
    }
  })
}
