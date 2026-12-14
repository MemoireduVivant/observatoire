// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — axe ANNÉE des fiches explorables (Epic 15, story prep-postEpic15-6 — AC6).
 *
 * Verrouille **sans DB** (bypass `obs_e2e_bypass` + mocks `page.route`, patron CS1) la
 * levée du report V1 de l'axe année : saisir une borne « Jusque l'année » re-filtre le
 * KPI des observations (preuve que `filterRows` applique la clause `an_obs` côté client, et que
 * le gate de cross-filtering se déclenche sur l'année comme sur le mois — AC3). Vider
 * l'input rétablit l'état complet (preuve que `null` = borne ouverte).
 *
 * Oracle (fixture `TERRITOIRES_YEARS`) : Abbeville en 2010 (200 obs), Saint-Valery en 2020
 * (300 obs). État non filtré ⇒ KPI = vérité-terrain `/stats` (500) ; « Jusque l'année
 * = 2015 » ⇒ KPI re-dérivé à la seule Abbeville (200) ; vidage ⇒ 500.
 *
 * ⚠️ L'oracle portait sur le classement « top territoires », supprimé de la fiche par 16-11
 * (`8ed5feb1`, 2026-06-13). Reporté sur le KPI le 2026-10-05 (backlog-e2e-reprise-2-fiches),
 * patron de `cross-filtering.spec.ts`.
 *
 * Couvre une surface ESPÈCE (`/espece/[cd_ref]`) ET une surface RANG SUPRA
 * (`/taxon/famille/[id]`) — `<FicheTaxon>` partagé (B.3). 100 % client-side, zéro API.
 *
 * CI = source de vérité (patron 13-6) : la passe sans DB peut diverger localement.
 *
 * @story prep-postepic15-6-axe-annee-filtres-fiche
 * @depends-on src/components/fiche-taxon/FicheFiltres.tsx
 * @depends-on src/lib/fiches/selectors.ts (clause an_obs)
 * @invariant label "Jusque l'année" (input plage année — saisie re-filtre)
 * @invariant data-kpi-valeur (KPI des observations re-dérivé)
 */
import { test, expect, type Page, type Locator } from '@playwright/test'
import {
  FIXTURES_ESPECES,
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
} from './fixtures'
import {
  mockFicheTerritoires,
  mockFicheObsFiltrables,
  grainDepuisTerritoires,
  TERRITOIRES_YEARS,
  PHENO_CROSS,
  TOP_ITEMS_CROSS,
  KPI_NB_OBS_CROSS,
} from './ficheFiltresFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
const TAX = FIXTURES_TAXONS_SUPRA.canidae // famille 186214

/** Navigue et skippe proprement si le gate `site_access` redirige vers /acces. */
async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

/**
 * Valeur du KPI des observations : « Observations totales » au repos, « Observations » (+ « sur N »)
 * sous filtre depuis `f9479dbb` (2026-10-02). Sensible à la casse : « Période d'observation » n'y
 * répond pas.
 */
function kpiObs(page: Page): Locator {
  return page.locator('div.cursor-default').filter({ hasText: /Observations/ }).locator('[data-kpi-valeur]')
}

/**
 * Oracle axe année partagé espèce/supra : « Jusque 2015 » → KPI re-filtré (500→200), vidage → 500.
 * `sectionName` distingue la zone stats (« Stats relations » espèce / « Statistiques » supra).
 */
async function assertFiltreAnnee(page: Page, sectionName: string): Promise<void> {
  await expect(page.getByRole('region', { name: sectionName })).toBeVisible({ timeout: 15_000 })

  // État non filtré : KPI = vérité-terrain `/stats` (500).
  await expect(kpiObs(page)).toHaveText('500', { timeout: 15_000 })

  // Saisir la borne supérieure « Jusque l'année = 2015 » (filtre plage côté client).
  const jusque = page.getByLabel(/Jusque l'année/i)
  await jusque.scrollIntoViewIfNeeded()
  await jusque.fill('2015')
  // Les bornes ne s'appliquent qu'au blur ou à Entrée depuis 18-62 (`ea335873`, 2026-06-26) : la
  // frappe seule laisse le filtre intact (correctif de la corruption de la borne sœur).
  await jusque.press('Enter')

  // Effet AC3 : le KPI se re-dérive à la seule Abbeville (Saint-Valery 2020 > 2015 exclu).
  await expect(kpiObs(page)).toHaveText('200')
  // Corroboration : un filtre est actif → « Tout effacer » apparaît dans la zone Filtres
  // (scopé fiche-filtres car FicheStatsToggle porte son propre « Tout effacer » → strict mode).
  const toutEffacer = page.getByTestId('fiche-filtres').getByRole('button', { name: 'Effacer tous les filtres' })
  await expect(toutEffacer).toBeVisible()

  // Vider l'input (borne ouverte = null) → état complet rétabli.
  await jusque.fill('')
  await jusque.press('Enter')
  await expect(kpiObs(page)).toHaveText('500')
  await expect(toutEffacer).toHaveCount(0)
}

test.describe('Axe année — saisie d\'une borne re-filtre les charts (prep-postEpic15-6)', () => {
  test('fiche ESPÈCE : « Jusque l\'année » → KPI re-filtré + clear (AC6)', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS, topType: 'com', topItems: TOP_ITEMS_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_YEARS)

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    await assertFiltreAnnee(page, 'Section Stats relations')
  })

  test('fiche TAXON SUPRA (famille) : « Jusque l\'année » → KPI re-filtré + clear (AC6)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS, topType: 'com', topItems: TOP_ITEMS_CROSS },
    })
    await mockFicheTerritoires(page, TERRITOIRES_YEARS)
    // Le KPI taxon se re-dérive du grain-ligne : servi calqué sur la matière territoriale.
    await mockFicheObsFiltrables(page, grainDepuisTerritoires(TERRITOIRES_YEARS))

    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await assertFiltreAnnee(page, 'Section Statistiques')
  })
})
