// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — cross-filtering des fiches explorables (Epic 15, story 15-11 — AC1/AC2/AC5).
 *
 * Verrouille **CS1** sans DB (bypass `obs_e2e_bypass` + mocks `page.route`) : cliquer
 * une barre de mois sur la phénologie re-filtre une AUTRE surface (le KPI des observations), et
 * re-cliquer rétablit l'état complet (toggle ⇒ preuve qu'`applyFilterEvent` est le
 * chemin, pas `setFilter`). Couvre une surface **espèce** (`/espece/[cd_ref]`,
 * câblage 15-10a) ET une surface **rang supra** (`/taxon/famille/[id]`, 15-10b) —
 * `<FicheTaxon>` est partagé : un ajout apparaît sur 6 surfaces (B.3).
 *
 * Oracle (D2) : la fixture `TERRITOIRES_CROSS` met Abbeville en mai (200 obs) et
 * Saint-Valery en juin (300 obs). À l'état non filtré le KPI tient la vérité-terrain `/stats`
 * (500) ; cliquer « Mai » (filtre temporel) le re-dérive à la seule Abbeville (200) ;
 * re-cliquer « Mai » rétablit 500.
 *
 * ⚠️ L'oracle portait sur le classement « top territoires », supprimé de la fiche par 16-11
 * (`8ed5feb1`, 2026-06-13). Reporté sur le KPI le 2026-10-05 (backlog-e2e-reprise-2-fiches) :
 * même fixture, même geste (clic de BARRE, pas le menu déroulant que couvre
 * `cross-filter-recalc.spec.ts`), surface qui existe encore sur les deux fiches.
 *
 * Scan axe (AC5) : états nominal + filtré, 0 NOUVEAU critical/serious (seule
 * exclusion = la dette Nivo `svg-img-alt` pré-existante, cf. e2e/a11y/axe-pages.spec.ts).
 *
 * CI = source de vérité (patron 13-6) : la passe sans DB peut diverger localement.
 *
 * @story epic15-11-e2e-etats-filtres-cross-filtering
 * @depends-on src/components/fiche-taxon/FicheFiltres.tsx
 * @invariant data-testid="fiche-chart-phenologie" (courbe PhenoLine, point de mai cliqué — clic cross-filtre)
 * @invariant data-kpi-valeur (KPI des observations re-dérivé — effet observable CS1)
 */
import { test, expect, type Page, type Locator } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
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
  TERRITOIRES_CROSS,
  PHENO_CROSS,
  TOP_ITEMS_CROSS,
  KPI_NB_OBS_CROSS,
} from './ficheFiltresFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
const TAX = FIXTURES_TAXONS_SUPRA.canidae // famille 186214

/**
 * WCAG tags + règles exclues = dette Nivo STRUCTURELLE (pas une régression de cette story) :
 *   - `svg-img-alt` : dette pré-existante (svg role=img sans <title>), cf. e2e/a11y/axe-pages.spec.ts.
 *   - `aria-prohibited-attr` : les barres `<rect>` rendues FOCUSABLES par `isFocusable` (15-7,
 *     pour le clic/tab cross-filtering) portent un `aria-label` que Nivo n'assortit d'aucun
 *     `role` → axe interdit l'`aria-label` sur un `<rect>` nu. C'est inhérent au composant Nivo
 *     partagé `EspecePhenoMois`/`TopTerritoiresBar` (HORS périmètre src de cette story de PREUVE,
 *     §Périmètre OUT) → dette acceptée tracée dans deferred-work.md (hardening chart fiche). On
 *     conserve le scan STRICT sur toute AUTRE règle (détecte une 3ᵉ famille introduite).
 */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const KNOWN_RULES_TO_DISABLE = ['svg-img-alt', 'aria-prohibited-attr']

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
 * Clique le point de MAI de la phénologie (`PhenoLine`, maillage Nivo).
 *
 * La phéno de fiche était un graphe en barres (`EspecePhenoMois`), chaque barre portant
 * « Mai : 200 observations » ; 16-11 (`8ed5feb1`, 2026-06-13) l'a remplacé par la courbe promue,
 * qui n'expose aucun nom accessible par mois. Le maillage (couche au-dessus des points) rattache
 * un clic au point le plus proche : on clique donc le CENTRE RÉEL du 5ᵉ point, dans l'ordre des
 * mois de la série.
 */
async function cliqueMaiPheno(page: Page): Promise<void> {
  const point = page.getByTestId('fiche-chart-phenologie').first().locator('svg circle').nth(4)
  await point.scrollIntoViewIfNeeded()
  const box = await point.boundingBox()
  if (!box) throw new Error('point de mai de la phénologie introuvable')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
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
 * Oracle CS1 partagé espèce/supra : clic « Mai » → KPI re-dérivé (500→200) ; re-clic → 500.
 * `sectionName` distingue la zone stats (« Stats relations » espèce / « Statistiques » supra).
 */
async function assertCrossFiltering(page: Page, sectionName: string): Promise<void> {
  // Zone stats rendue (charts cross-interactifs, pas de fallback).
  await expect(page.getByRole('region', { name: sectionName })).toBeVisible({ timeout: 15_000 })

  // État non filtré : KPI = vérité-terrain `/stats` (500).
  await expect(kpiObs(page)).toHaveText('500', { timeout: 15_000 })

  // Clic « Mai » sur la phéno → filtre temporel.
  await cliqueMaiPheno(page)

  // Effet CS1 : le KPI se re-dérive à la seule Abbeville (Saint-Valery n'a aucune obs en mai).
  await expect(kpiObs(page)).toHaveText('200')
  // Corroboration : un filtre est actif — « Tout effacer » apparaît dans la zone Filtres
  // (prep-postEpic15-5 AC3 ; scopé fiche-filtres car FicheStatsToggle porte son propre
  // « Tout effacer » → strict mode).
  const toutEffacer = page.getByTestId('fiche-filtres').getByRole('button', { name: 'Effacer tous les filtres' })
  await expect(toutEffacer).toBeVisible()

  // Re-clic « Mai » (toggle via applyFilterEvent, jamais setFilter) → état complet rétabli.
  await cliqueMaiPheno(page)
  await expect(kpiObs(page)).toHaveText('500')
  await expect(toutEffacer).toHaveCount(0)
}

test.describe('Cross-filtering — clic-chart re-filtre les autres charts (CS1)', () => {
  test('fiche ESPÈCE : clic mois phéno → KPI re-filtré + toggle (AC1)', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS, topType: 'com', topItems: TOP_ITEMS_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    await assertCrossFiltering(page, 'Section Stats relations')
  })

  test('fiche TAXON SUPRA (famille) : clic mois phéno → KPI re-filtré + toggle (AC2)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS, topType: 'com', topItems: TOP_ITEMS_CROSS },
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    // Le KPI taxon se re-dérive du grain-ligne : servi calqué sur la matière territoriale.
    await mockFicheObsFiltrables(page, grainDepuisTerritoires(TERRITOIRES_CROSS))

    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await assertCrossFiltering(page, 'Section Statistiques')
  })
})

test.describe('Scan axe-core — fiche explorable filtrable (AC5)', () => {
  /** Scanne axe, exige 0 violation critical/serious (hors dette Nivo pré-existante). */
  async function scanFiche(page: Page, label: string): Promise<void> {
    const results = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .disableRules(KNOWN_RULES_TO_DISABLE)
      .analyze()
    const criticalSerious = results.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious',
    )
    if (criticalSerious.length > 0) {
      console.error(
        `\n${label} : ${criticalSerious.length} violation(s) critical/serious :\n` +
          criticalSerious
            .map(
              (v) =>
                `  [${v.impact}] ${v.id}: ${v.description}\n    ${v.nodes
                  .map((n) => n.target.join(' '))
                  .join('\n    ')}`,
            )
            .join('\n'),
      )
    }
    expect(criticalSerious, `${label} : 0 violation critical/serious`).toEqual([])
  }

  // Rouge `color-contrast` jusqu'au 2026-10-05 : le bouton « Infos » des cartes portait `text-white/80`
  // sur l'accent (3,57 < 4,5). Corrigé dans `ChartExportButton` (backlog-e2e-reprise-3-a11y-axe).
  test('états nominal + filtré (espèce) — 0 nouveau critical/serious', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS, topType: 'com', topItems: TOP_ITEMS_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    // État NOMINAL (charts cross-interactifs rendus).
    await expect(page.getByRole('region', { name: 'Section Stats relations' })).toBeVisible({ timeout: 15_000 })
    await expect(kpiObs(page)).toHaveText('500', { timeout: 15_000 })
    await page.waitForTimeout(500) // stabilité layout post-hydratation (charts Nivo)
    await scanFiche(page, 'fiche espèce — état nominal filtrable')

    // État FILTRÉ (un mois sélectionné → KPI re-dérivé).
    await cliqueMaiPheno(page)
    await expect(kpiObs(page)).toHaveText('200')
    await page.waitForTimeout(500)
    await scanFiche(page, 'fiche espèce — état filtré (mois sélectionné)')
  })
})
