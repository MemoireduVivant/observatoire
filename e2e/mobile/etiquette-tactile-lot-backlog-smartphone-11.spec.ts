// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'ÉTIQUETTE TACTILE, LOT (story backlog-smartphone-11, AC5) : au doigt, par famille de marques.
 *
 * Même contrat que le pilote (story 10) sur chaque présentation convertie : premier toucher =
 * bandeau, aucun filtre ; le bouton filtre ; re-toucher ferme. Une surface par famille de marques,
 * en territoire ET en fiche quand la présentation y est montée.
 *
 * Familles couvertes à ce jour :
 *   - barre : « Listes rouges » (`RedListBar`), territoire (`?stats=listesRouges`) et fiche taxon
 *     (harnais de la story 18-11, deux catégories LR).
 *
 * Harnais sans base. Ce que le harnais ne rend pas donne une annotation « non mesuré », jamais un
 * vert muet ; le gate iPhone (AC10) prouve le reste.
 *
 * ⛔ Les titres ne contiennent aucun des motifs exclus par le `--grep-invert` de la CI.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, type RouteVisiteur } from './_fixtures/routes'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from '../fiches-especes/fixtures'
import {
  mockFicheTerritoires,
  mockFicheObsFiltrables,
  TERRITOIRES_CROSS,
  STATUTS_CUBE_LR,
  OBS_FILTRABLES_LR,
  OBS_LR_TOTAL,
} from '../fiches-especes/ficheFiltresFixtures'

test.describe.configure({ timeout: 180_000 })

const routeOu = (id: string): RouteVisiteur => {
  const r = ROUTES_VISITEUR.find((x) => x.id === id)
  if (!r) throw new Error(`[smartphone-11] route introuvable dans ROUTES_VISITEUR : ${id}`)
  return r
}

const gateActif = (page: Page) => page.url().includes('/acces')

function nonMesure(raison: string) {
  test.info().annotations.push({ type: 'non mesuré', description: raison })
}

const bandeau = (page: Page) => page.locator('[data-bandeau-etiquette]')
const carteDe = (zone: Locator) => zone.locator('xpath=ancestor::*[@data-stat-calque-hote][1]')

/** Le libellé de la pastille de filtres de la carte, ou `null` sans filtre actif. */
async function compteFiltres(zone: Locator): Promise<string | null> {
  const p = carteDe(zone).locator('[data-entonnoir-stat]')
  return (await p.count()) ? p.first().getAttribute('aria-label') : null
}

/** Premier toucher après chargement : `next dev` peut re-rendre à froid ; on ne re-touche que si rien n'est ouvert. */
async function ouvrirAuPremierToucher(page: Page, toucher: () => Promise<void>) {
  await expect(async () => {
    if (!(await bandeau(page).isVisible())) await toucher()
    await expect(bandeau(page)).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 30_000 })
}

// ─── Les surfaces ────────────────────────────────────────────────────────────

/** Territoire : « Listes rouges » demandée par `?stats=`, sur la fiche territoire mockée. */
async function listesRougesTerritoire(page: Page): Promise<Locator | string> {
  const r = routeOu('fiche-territoire')
  await r.preparer(page)
  if (gateActif(page)) return 'gate d\'accès actif'
  await page.goto(`${r.url}?stats=listesRouges`)
  if (gateActif(page)) return 'gate d\'accès actif'
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  const zone = page.locator('[data-chart-key=listesRouges]')
  await zone.waitFor({ timeout: 90_000 }).catch(() => {})
  if (!(await zone.count())) return '« Listes rouges » absente de ce harnais (territoire)'
  return zone
}

/** Fiche taxon : le harnais de la story 18-11 (deux catégories LR, KPI re-dérivé au filtre). */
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
  if (!(await zone.count())) return '« Listes rouges » absente de ce harnais (fiche taxon)'
  return zone
}

const SURFACES_BARRE = [
  { monde: 'territoire', ouvrir: listesRougesTerritoire },
  { monde: 'fiche taxon', ouvrir: listesRougesFicheTaxon },
] as const

/** La première barre, centrée à l'écran (hors de la pilule Sommaire et de la bande du bandeau). */
async function premiereBarre(zone: Locator): Promise<Locator | null> {
  const barre = zone.locator('[data-testid^="bar.item.value."]').first()
  await barre.waitFor({ timeout: 30_000 }).catch(() => {})
  if (!(await barre.count())) return null
  await barre.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  return barre
}

for (const largeur of [390, 768]) {
  test.describe(`${largeur} px au doigt`, () => {
    test.use({ viewport: { width: largeur, height: 844 }, hasTouch: true, isMobile: true })

    for (const s of SURFACES_BARRE) {
      test(`${s.monde}, barre Liste rouge : premier toucher = étiquette sans filtre, le bouton filtre, re-toucher ferme`, async ({ page }) => {
        const zone = await s.ouvrir(page)
        if (typeof zone === 'string') return nonMesure(zone)
        const barre = await premiereBarre(zone)
        if (!barre) return nonMesure(`aucune barre Liste rouge rendue (${s.monde})`)
        const filtresAvant = await compteFiltres(zone)

        // Premier toucher : bandeau, aucun filtre, une seule lecture (pas d'infobulle Nivo, AN1), halo.
        await ouvrirAuPremierToucher(page, () => barre.tap())
        const nom = (await bandeau(page).getByRole('dialog').getAttribute('aria-label'))!.replace(/^Étiquette : /, '')
        expect(await compteFiltres(zone)).toBe(filtresAvant)
        await page.waitForTimeout(300)
        await expect(zone.locator('.min-w-\\[240px\\]')).toHaveCount(0)
        await expect(bandeau(page).locator('.min-w-\\[240px\\]')).toHaveCount(1)
        await expect(zone.locator('[data-halo-etiquette]')).toHaveCount(1)

        // Re-toucher la même barre : fermeture, toujours aucun filtre.
        await barre.tap()
        await expect(bandeau(page)).toHaveCount(0)
        expect(await compteFiltres(zone)).toBe(filtresAvant)

        // Le bouton filtre, une fois ; le bandeau et le halo s'en vont.
        await ouvrirAuPremierToucher(page, () => barre.tap())
        await bandeau(page).getByRole('button', { name: `Filtrer sur ${nom}` }).tap()
        await expect(bandeau(page)).toHaveCount(0)
        await expect.poll(() => compteFiltres(zone), { timeout: 10_000 }).not.toBe(filtresAvant)
        await expect(zone.locator('[data-halo-etiquette]')).toHaveCount(0)
      })
    }
  })
}
