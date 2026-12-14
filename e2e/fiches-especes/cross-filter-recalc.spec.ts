// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — RE-DÉRIVATION RÉELLE des chiffres de fiche (prep-postepic16-6, P3/P4).
 *
 * Plainte utilisateur (reconnaissance 2026-06-16) : sur `/espece/[cd_ref]`, cliquer un mois
 * COCHAIT le mois mais ne RECALCULAIT ni le KPI ni l'annuel, et n'ajoutait aucune pastille.
 * Ce spec verrouille la correction sans DB (bypass `obs_e2e_bypass` + mocks `page.route`) :
 *
 *   1. AC1 — cliquer un mois RECALCULE le KPI « Observations totales » (et < total).
 *   2. AC5 — une pastille « Mois : … » révocable apparaît ; sa croix rétablit le total
 *            ET dé-presse le bouton mois (source unique `filters`).
 *   3. AC6 — cliquer un LIEU recalcule aussi le KPI.
 *   (AC7 — l'étiquette « non affectée par les filtres » sur les surfaces non filtrables a été
 *    retirée de l'UI le 2026-06-21 ; le test associé est supprimé.)
 *
 * Oracle (TERRITOIRES_CROSS) : Abbeville (Mai, 200 obs) + Saint-Valery (Juin, 300 obs).
 * KPI serveur non filtré = 500. Cliquer « Mai » ⇒ KPI re-dérivé = 200 (Abbeville seule).
 *
 * CI = source de vérité (patron 13-6). À combiner TOUJOURS avec `withFicheBypass` AVANT goto.
 *
 * @story prep-postepic16-6-filtrage-reel-chiffres-fiche
 * @depends-on src/components/fiche-taxon/FicheCrossFilterBinding.tsx
 * @depends-on src/components/fiche-taxon/FicheFiltres.tsx
 * @invariant data-testid="fiche-filtres" (zone filtres — la pastille mois et le typeahead lieu y vivent ; KPI re-dérivé par le binding)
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
  TERRITOIRES_CROSS,
  PHENO_CROSS,
  TOP_ITEMS_CROSS,
  KPI_NB_OBS_CROSS,
} from './ficheFiltresFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
const TAX = FIXTURES_TAXONS_SUPRA.canidae // famille 186214

/** Navigue ; skip propre si le gate `site_access` redirige vers /acces. */
async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

/** Valeur du KPI « Observations totales » (carte KpiCard `cursor-default`). */
function kpiObsValue(page: Page): Locator {
  // « Observations totales » au repos, « Observations » (+ « sur N ») sous filtre depuis `f9479dbb`
  // (2026-10-02, filtres-especes story 11). Sensible à la casse : « Période d'observation » n'y répond pas.
  return page.locator('div.cursor-default').filter({ hasText: /Observations/ }).locator('[data-kpi-valeur]')
}

/** story 18-21 — le MOIS est passé d'un bouton `aria-pressed` à un dropdown partagé
 *  (`MonthSelect` = `CustomSelect`). Toggle = ouvrir le dropdown, cliquer l'option, refermer
 *  (sinon le portail du listbox masque les éléments dessous lors des actions suivantes). */
async function toggleMois(page: Page, name: string): Promise<void> {
  const trigger = page.getByRole('combobox', { name: "Mois d'observation" })
  // ⚠️ Clic sur la ZONE LABEL (haut-gauche) du trigger, jamais le centre : quand un mois est
  // déjà sélectionné, la croix « Effacer le filtre » occupe le centre-droit et un clic centre
  // viderait le filtre au lieu d'ouvrir/fermer le dropdown.
  await trigger.click({ position: { x: 6, y: 8 } })
  await page.getByRole('option', { name, exact: true }).click()
  await trigger.click({ position: { x: 6, y: 8 } })
}
/** Pastille de retrait MOIS — surface de retrait + preuve user-facing « mois actif ». */
function moisDismiss(page: Page): Locator {
  return page.getByTestId('fiche-filtres').getByRole('button', { name: 'Retirer le filtre mois' })
}

async function setupEspece(page: Page): Promise<void> {
  await withFicheBypass(page)
  await mockEspeceClientAPIs(page, ESP.cdRef, {
    stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS, topType: 'com', topItems: TOP_ITEMS_CROSS },
    espece: ESP,
  })
  await mockFicheTerritoires(page, TERRITOIRES_CROSS)
}

test.describe('prep-postepic16-6 — les filtres recalculent les chiffres de fiche', () => {
  test('clic mois ⇒ KPI recalculé + pastille mois révocable (AC1/AC5)', async ({ page }) => {
    await setupEspece(page)
    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    // État non filtré : KPI = vérité-terrain serveur (500).
    await expect(kpiObsValue(page)).toHaveText('500', { timeout: 15_000 })

    // Sélection « Mai » (dropdown) → le KPI RECALCULE (Abbeville seule en mai = 200 < 500).
    await toggleMois(page, 'Mai')
    await expect(kpiObsValue(page)).toHaveText('200')

    // Une pastille « Mois » révocable apparaît (preuve « mois actif »).
    const dismiss = moisDismiss(page)
    await expect(dismiss).toBeVisible()

    // Croix ⇒ retour au total (recalcul inverse) + pastille partie (mois retiré).
    await dismiss.click()
    await expect(kpiObsValue(page)).toHaveText('500')
    await expect(dismiss).toHaveCount(0)
  })

  test('clic lieu ⇒ KPI recalculé sur la zone (AC6)', async ({ page }) => {
    await setupEspece(page)
    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    await expect(kpiObsValue(page)).toHaveText('500', { timeout: 15_000 })

    // Sélection d'un lieu via le typeahead (clavier : commit au mousedown sinon, fragile en
    // Playwright) → KPI re-dérivé sur Abbeville (200 obs).
    // story 18-21 — la zone filtres contient désormais 2 comboboxes (territoire + MOIS) :
    // on cible explicitement le typeahead territoire (nommé par son placeholder).
    const combo = page.getByTestId('fiche-filtres').getByRole('combobox', { name: /territoire/i })
    await combo.fill('Abbeville')
    await combo.press('ArrowDown')
    await combo.press('Enter')
    await expect(kpiObsValue(page)).toHaveText('200')
  })
})

// ─── prep-postepic16-8 — le câblage cross-filter existe AUSSI sur la fiche TAXON ──────────────
// Preuve « clic rep A → DOM rep B » sur le MOTEUR FACTORISÉ côté taxon (le binding taxon partage
// désormais `FicheCrossFilterBindingBase`) : cliquer une représentation temporelle (bouton mois)
// re-dérive l'état partagé du moteur — la pastille révocable apparaît et le mois se presse, via
// `applyFilterEvent` (jamais `setFilter`). La re-dérivation FINE des séries (phéno) est verrouillée
// par le test d'interaction unitaire `FicheCrossFilterBindingBase.interaction.test.tsx` (AC5).
test.describe('prep-postepic16-8 — câblage cross-filter sur la fiche taxon (moteur factorisé)', () => {
  test('clic mois ⇒ pastille mois révocable + bouton pressé (parité espèce)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS, topType: 'com', topItems: TOP_ITEMS_CROSS },
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)

    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    // Zone filtres rendue (charts cross-interactifs, pas de fallback).
    await expect(page.getByTestId('fiche-filtres')).toBeVisible({ timeout: 15_000 })

    // Sélection « Mai » (dropdown) → le filtre temporel transite par le moteur factorisé partagé.
    await toggleMois(page, 'Mai')
    const dismiss = moisDismiss(page)
    await expect(dismiss).toBeVisible()

    // Croix ⇒ pastille partie (recalcul inverse, source unique `filters`).
    await dismiss.click()
    await expect(dismiss).toHaveCount(0)
  })
})
