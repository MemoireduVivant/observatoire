// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — story 16-7 : promotion des stats territoire au catalogue fiche + application des
 * gates de dégénérescence. Servi SANS DB via le bypass HMAC `obs_e2e_bypass`
 * (`withFicheBypass`) + mocks `page.route` des routes client (`mockEspeceClientAPIs` /
 * `mockTaxonClientAPIs` + cubes lazy 16-2/16-3 mockés vides ici).
 *
 * ⚠️ Périmètre 16-7 (décision dev 2026-06-12) : la BASCULE du défaut-visible vers la phéno
 * promue est DÉFÉRÉE à 16-11 — en 16-7 les stats promues sont « offertes » (catalogue) mais
 * non visibles par défaut (pas de plomberie `?preview` côté fiche pour les forcer en E2E sans
 * DB). Ce spec verrouille donc ce qui est observable en 16-7 :
 *  - NON-RÉGRESSION : la grille demi-écran promue (`getColSpan`) monte la fiche sans crash —
 *    le moteur analytique (carte de répartition, binding) reste fonctionnel ;
 *  - FICHE DIGNE / GATE (A.10) : sur une fiche taxon de bas rang (famille), AUCUNE forme
 *    hiérarchique dégénérée n'apparaît (`sunburstTaxo`/`treemapTaxo` absents du DOM). Depuis
 *    18-3 (wahoo), `sunburstTaxo` ET `treemapTaxo` SONT seedés au défaut taxon (paire de
 *    composition forme-contrastée), mais restent absents ICI PAR CONSTRUCTION : gate hiérarchique
 *    faux à famille (`DEGENERATE_RANGS`) + cube structure mocké vide → clés gatées hors
 *    `statsOrder`. Le gate, pas la curation, est ce que ce spec verrouille.
 */
import { test, expect, type Page } from '@playwright/test'
import {
  FIXTURES_ESPECES,
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
} from './fixtures'

/** Mocke les routes cube lazy (statuts/structure/journalier 16-2/16-3/16-1) en réponses
 *  vides 200 — évite de taper le serveur réel (sans DB). */
async function mockTaxonCubes(page: Page, rang: string, cdRef: number) {
  const base = `/api/taxons/${rang}/${cdRef}`
  await page.route((url) => new URL(url).pathname.replace(/\/$/, '') === `${base}/statuts`, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ especes: [] }) }),
  )
  await page.route((url) => new URL(url).pathname.replace(/\/$/, '') === `${base}/structure`, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ especes: [], saisonnaliteGroupe: [] }) }),
  )
  await page.route((url) => new URL(url).pathname.replace(/\/$/, '') === `${base}/journalier`, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ journalier: [] }) }),
  )
}

function skipIfGated(page: Page): boolean {
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return true
  }
  return false
}

test('non-régression : la fiche espèce monte avec la grille promue (carte rendue, pas de crash)', async ({ page }) => {
  const ESP = FIXTURES_ESPECES.lutraLutra
  await withFicheBypass(page)
  await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 800 }, espece: ESP })

  const response = await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return
  expect(response?.status()).toBe(200)

  // Le moteur analytique reste fonctionnel : section carte d'occurrence rendue par le binding
  // (désormais en grille demi-écran getColSpan — story 16-7).
  await expect(page.getByRole('region', { name: "Section Carte d'occurrence" })).toBeVisible({ timeout: 15_000 })
})

test('non-régression : la fiche taxon (rang riche) monte avec la grille promue', async ({ page }) => {
  const fx = FIXTURES_TAXONS_SUPRA.mammalia // classe
  await withFicheBypass(page)
  await mockTaxonCubes(page, fx.rang, fx.cdRef)
  await mockTaxonClientAPIs(page, fx.rang, fx.cdRef, { stats: { nbObs: 4200, nbEspeces: 24 }, especes: [] })

  const response = await page.goto(`/taxon/${fx.rang}/${fx.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return
  expect(response?.status()).toBe(200)

  await expect(page.getByRole('region', { name: 'Section Carte de répartition' })).toBeVisible({ timeout: 15_000 })
})

test('gate dégénérescence / fiche digne : taxon famille → sunburst/treemap ABSENTS du DOM', async ({ page }) => {
  const fx = FIXTURES_TAXONS_SUPRA.canidae // famille → gate hiérarchique faux + non visibles par défaut
  await withFicheBypass(page)
  await mockTaxonCubes(page, fx.rang, fx.cdRef)
  await mockTaxonClientAPIs(page, fx.rang, fx.cdRef, { stats: { nbObs: 4200, nbEspeces: 8 }, especes: [] })

  const response = await page.goto(`/taxon/${fx.rang}/${fx.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return
  expect(response?.status()).toBe(200)

  // La fiche se rend dignement (carte présente)…
  await expect(page.getByRole('region', { name: 'Section Carte de répartition' })).toBeVisible({ timeout: 15_000 })
  // …mais AUCUNE forme hiérarchique dégénérée (cartes sunburst/treemap absentes du DOM).
  await expect(page.getByRole('heading', { name: 'Composition taxonomique', level: 3 })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Arbre de composition', level: 3 })).toHaveCount(0)
})
