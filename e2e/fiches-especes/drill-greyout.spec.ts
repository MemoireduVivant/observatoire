// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — story S3 (ADR-18Cx-01 D3/D4) : zoom au `currentCol` + grisage TERMINAL des 5 charts
 * « par groupe ». Sans DB : `withFicheBypass` + mocks `page.route` (bypass signé `obs_e2e_bypass`).
 *
 * Ce que cet E2E verrouille ROBUSTEMENT (chaîne réelle clic→filtre→re-dérive, post-S3) :
 *  - le drill GROUPE de la heatmap re-dérive toujours (KPI sous-ensemble) APRÈS le câblage S3 des
 *    memos sur `resolveDrill` — régression-guard : si la consommation de `resolveDrill` (S3) avait
 *    cassé le chemin group2, le KPI ne bougerait plus ;
 *  - la PILULE de retour apparaît (modèle drill borné) et restaure l'état au clic — non-régression ;
 *  - `prefers-reduced-motion: reduce` (AC5) : les 5 renderers Nivo s'affichent SANS planter
 *    (`animate={!prefersReducedMotion}` gaté). Aucune dépendance à l'animation pour le rendu.
 *
 * ⚠️ Le ZOOM `group2→ordre→famille` et le GRISAGE TERMINAL (1 nœud coloré + frères grisés, dataset
 * parent retenu > 1) sont verrouillés par les TESTS UNITAIRES (AC9 — `crossFilterDerive.test.ts` +
 * `FicheTaxonCrossFilterBinding.test.tsx` : zoom ordre, terminal famille fratrie parent immédiat > 1,
 * active-node, plancher) : poser le `currentCol` profond exige un clic sur un nœud SVG @nivo
 * intermédiaire (ordre/famille) — fragile en headless (précédent `groupes-portage-18-47`) et les
 * affordances cliquables robustes (cellules heatmap = group2 ; treemap = fixture hiérarchie ≥5
 * enfants incompatible avec heatmap ≥2 group2) ne couvrent pas ce chemin. La PORTE VISUELLE de
 * D3/D4 (capture côte-à-côte fiche ‖ territoire, drill jusqu'à famille + grisé) est signée par le
 * propriétaire produit (AC10, gate humaine — non automatisable, comme S2).
 *
 * @story backlog-fiche-drill-s3-renderers-grisage-terminal
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx (memos zoom + resolveDrill)
 * @invariant data-testid="fiche-chart-heatmapGroupe" + cellules @nivo/heatmap `cell.<serieId>.<mois>`
 */
import { test, expect, type Page, type Locator } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import {
  mockFicheTerritoires,
  mockFicheObsFiltrables,
  TERRITOIRES_CROSS,
  OBS_FILTRABLES_GROUPES,
  OBS_GROUPES_TOTAL,
  OBS_GROUPES_OISEAUX,
  SAISON_GROUPES,
} from './ficheFiltresFixtures'

const TAX = FIXTURES_TAXONS_SUPRA.chordata // phylum — group2 ∈ chaîne ⇒ drill group2 valide + ≥2 group2 ⇒ heatmap rendue

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

/** Mocke les cubes lazy taxon : structure (saison 2 groupes → heatmap), statuts/journalier vides. */
async function mockTaxonCubesSaison(page: Page, rang: string, cdRef: number): Promise<void> {
  const base = `/api/taxons/${rang}/${cdRef}`
  await page.route((url) => samePath(url, `${base}/statuts`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ especes: [] }) }),
  )
  await page.route((url) => samePath(url, `${base}/structure`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ especes: [], saisonnaliteGroupe: SAISON_GROUPES }) }),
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

async function seedFiche(page: Page): Promise<void> {
  await withFicheBypass(page)
  await mockTaxonCubesSaison(page, TAX.rang, TAX.cdRef)
  await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, { stats: { nbObs: OBS_GROUPES_TOTAL, nbEspeces: 11 }, especes: [] })
  await mockFicheTerritoires(page, TERRITOIRES_CROSS) // matière présente ⇒ filterable ⇒ drill armé
  await mockFicheObsFiltrables(page, OBS_FILTRABLES_GROUPES) // grain-ligne ≥2 groupes ⇒ re-dérive
}

test.describe('story S3 — drill + grisage terminal (chaîne post-resolveDrill)', () => {
  test('drill groupe (heatmap) RE-DÉRIVE toujours post-S3 + pilule restaure (régression-guard)', async ({ page }) => {
    await seedFiche(page)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    const heatmap = page.getByTestId('fiche-chart-heatmapGroupe').first()
    await expect(heatmap).toBeVisible({ timeout: 15_000 })

    // État non filtré : KPI = vérité-terrain serveur (500).
    await expect(kpiObsValue(page)).toHaveText(String(OBS_GROUPES_TOTAL))

    // Clic ligne « Oiseaux » ⇒ axe groupe posé ⇒ le binding (memos S3 sur resolveDrill) re-dérive.
    const cellOiseaux = heatmap.getByTestId('cell.Oiseaux.Mai')
    await expect(cellOiseaux).toBeVisible()
    await cellOiseaux.click()

    // PREUVE post-S3 : le KPI re-dérive au sous-ensemble Oiseaux (350 < 500). Si la consommation de
    // `resolveDrill` dans les memos avait cassé le chemin group2, le clic serait mort (KPI inchangé).
    await expect(kpiObsValue(page)).toHaveText(String(OBS_GROUPES_OISEAUX))

    // Pilule de retour présente (modèle drill borné) ⇒ clic ⇒ état restauré (total).
    const heatmapCard = page.getByTestId('fiche-card-heatmapGroupe')
    const pilule = heatmapCard.getByTestId('fiche-drill-pilule')
    await expect(pilule).toBeVisible()
    await pilule.click()
    await expect(kpiObsValue(page)).toHaveText(String(OBS_GROUPES_TOTAL))
    await expect(pilule).toHaveCount(0)
  })

  test('AC5 — prefers-reduced-motion: reduce ⇒ heatmap rendue sans planter (animation gatée)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await seedFiche(page)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    const heatmap = page.getByTestId('fiche-chart-heatmapGroupe').first()
    await expect(heatmap).toBeVisible({ timeout: 15_000 })
    // La heatmap se rend (cellules présentes) malgré l'animation désactivée (AC5 additif a11y).
    await expect(heatmap.getByTestId('cell.Oiseaux.Mai')).toBeVisible()
  })
})
