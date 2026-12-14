// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — story 18-11 : DRILL-DOWN TAXO (famille A — sunburst `onSelect` + treemap geste STRUCTUREL).
 *
 * PROUVE la chaîne clic→filtre→re-dérive SANS DB (bypass `obs_e2e_bypass` + mocks `page.route`) :
 * cliquer le nœud ordre « Passeriformes » du `treemapTaxo` pose l'axe `taxo` (Option B 18-9,
 * `{col:'ordre', value:'Passeriformes'}`) via le NOUVEAU traducteur structurel
 * `taxoNodeSelectionToFicheFilterEvent` et RE-DÉRIVE le KPI de la page.
 *
 * Oracle déterministe (fiche CLASSE Aves) :
 *   - cube `/structure.especes` à 2 ordres (Passeriformes/Columbiformes) ⇒ gate hiérarchie vrai
 *     ⇒ treemap rendu, nœuds cliquables (`data-testid="node.<id composé>"`, @nivo/treemap) ;
 *   - grain-ligne `/observations-filtrables` cohérent : Passeriformes 350 + Columbiformes 150 = 500.
 *   - KPI « Observations totales » non filtré = 500. Clic nœud « Passeriformes » ⇒ 350 (< total,
 *     AC1). Re-clic ⇒ axe `taxo` single, même valeur ⇒ toggle-off ⇒ retour à 500 (AC4).
 *
 * C'est le FILET du §piège n°1 : si le traducteur structurel (Task 1/2) n'émettait pas l'axe, le
 * clic serait MORT (KPI inchangé) → ce spec échouerait. Le clic sunburst (A1) emprunte le même
 * axe `taxo` via `chartSelectionToFicheFilterEvent` (déjà routé 18-9) — verrouillé en test unitaire
 * (sunburst @nivo/sunburst n'expose PAS de data-testid natif, cf. Completion Notes).
 *
 * @story 18-11-drill-down-7-cubes-taxo-statuts
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @depends-on src/components/dashboards/presentation/TreemapTaxonomiquePresentation.tsx
 * @depends-on src/components/dashboards/presentation/translators.ts
 * @invariant data-testid="fiche-chart-treemapTaxo" + nœuds @nivo/treemap `node.<id>`
 */
import { test, expect, type Page, type Locator } from '@playwright/test'
import {
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockTaxonClientAPIs,
} from './fixtures'
import {
  mockFicheTerritoires,
  mockFicheObsFiltrables,
  TERRITOIRES_CROSS,
  STRUCTURE_TAXO_AVES,
  OBS_FILTRABLES_TAXO,
  OBS_TAXO_TOTAL,
  OBS_TAXO_PASSERIFORMES,
  TREEMAP_NODE_PASSERIFORMES_PREFIX,
} from './ficheFiltresFixtures'

const TAX = FIXTURES_TAXONS_SUPRA.aves // classe — sunburst/treemap default-visibles

/** Mocke les cubes lazy : structure (2 ordres → treemap), statuts/journalier vides. */
async function mockTaxonCubesStructure(page: Page, rang: string, cdRef: number) {
  const base = `/api/taxons/${rang}/${cdRef}`
  const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p
  await page.route((url) => samePath(url, `${base}/statuts`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ especes: [] }) }),
  )
  await page.route((url) => samePath(url, `${base}/structure`), (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ especes: STRUCTURE_TAXO_AVES, saisonnaliteGroupe: [] }),
    }),
  )
  await page.route((url) => samePath(url, `${base}/journalier`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ journalier: [] }) }),
  )
}

function kpiObsValue(page: Page): Locator {
  // « Observations totales » au repos, « Observations » (+ « sur N ») sous filtre depuis `f9479dbb`
  // (2026-10-02, filtres-especes story 11). Sensible à la casse : « Période d'observation » n'y répond pas.
  return page.locator('div.cursor-default').filter({ hasText: /Observations/ }).locator('[data-kpi-valeur]')
}

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('story 18-11 — drill-down taxo (treemap geste structurel)', () => {
  test('clic nœud ordre « Passeriformes » ⇒ KPI re-dérivé (< total) ; re-clic ⇒ toggle, KPI rétabli', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonCubesStructure(page, TAX.rang, TAX.cdRef)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      stats: { nbObs: OBS_TAXO_TOTAL, nbEspeces: 2 },
      especes: [],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS) // matière présente ⇒ filterable=true
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_TAXO) // grain-ligne ≥2 ordres ⇒ re-dérive

    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    const treemap = page.getByTestId('fiche-chart-treemapTaxo').first()
    await expect(treemap).toBeVisible({ timeout: 15_000 })

    // État non filtré : KPI = vérité-terrain serveur (500).
    await expect(kpiObsValue(page)).toHaveText(String(OBS_TAXO_TOTAL))

    // Nœud ordre « Passeriformes » (id composé `Passeriformes|Aves|Chordata|Animalia`). Le nœud
    // parent est visuellement recouvert par ses enfants ⇒ `dispatchEvent('click')` cible le rect
    // porteur du testid directement (déclenche le `onClick` Nivo sans hit-test de surface).
    const ordreNode = treemap.locator(`[data-testid^="${TREEMAP_NODE_PASSERIFORMES_PREFIX}"]`).first()
    await expect(ordreNode).toBeAttached()
    await ordreNode.dispatchEvent('click')

    // AC1 — KPI RE-DÉRIVE au sous-arbre Passeriformes (350 < 500). Preuve que l'axe `taxo` est
    // posé par le geste structurel (sinon : clic mort).
    await expect(kpiObsValue(page)).toHaveText(String(OBS_TAXO_PASSERIFORMES))

    // AC4 — re-clic du MÊME nœud (axe `taxo` single, même valeur) ⇒ toggle-off ⇒ retour au total.
    await ordreNode.dispatchEvent('click')
    await expect(kpiObsValue(page)).toHaveText(String(OBS_TAXO_TOTAL))
  })
})
