// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — story 18-10 : DRILL-DOWN par GROUPE sur `heatmapGroupe` (1ᵉʳ cube taxon-only câblé).
 *
 * PROUVE la chaîne complète clic→filtre→re-dérive SANS DB (bypass `obs_e2e_bypass` +
 * mocks `page.route`) : cliquer une cellule de la heatmap « Saisonnalité par groupe » pose
 * l'axe `groupe` (`group2_inpn`, posé par le moteur 18-9) et RE-DÉRIVE le KPI de la page.
 *
 * Oracle déterministe (`OBS_FILTRABLES_GROUPES`, ≥2 groupes) :
 *   - grain-ligne : Oiseaux 350 obs + Mammifères 150 obs = 500 total ;
 *   - cube `/structure.saisonnaliteGroupe` cohérent (mêmes 2 groupes) ⇒ heatmap rendue,
 *     2 lignes cliquables (`data-testid="cell.<groupe>.<mois>"`).
 *   - KPI « Observations totales » non filtré = 500. Clic ligne « Oiseaux » ⇒ re-dérive à 350
 *     (< total, AC2). Re-clic ⇒ toggle `multi` ⇒ retour à 500 (AC3).
 *
 * C'est le FILET du §piège n°1 : si Task 2 (réveil des gardes `axisHasValue(filters.groupe)` +
 * injection `ficheGroupeAccessor`) manquait, le clic cocherait l'axe SANS bouger le KPI → ce
 * spec échouerait. CI = source de vérité.
 *
 * @story 18-10-drill-down-heatmap-groupe-valide
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @depends-on src/components/dashboards/presentation/HeatmapMoisGroupePresentation.tsx
 * @invariant data-testid="fiche-chart-heatmapGroupe" + cellules @nivo/heatmap `cell.<serieId>.<mois>`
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
  OBS_FILTRABLES_GROUPES,
  OBS_GROUPES_TOTAL,
  OBS_GROUPES_OISEAUX,
  SAISON_GROUPES,
} from './ficheFiltresFixtures'

// drill group2 démontré sur un PHYLUM (chordata) : group2 ∈ chaîne de drill ⇒ le clic pose group2
// et re-dérive. Sur une fiche FAMILLE, group2 serait HORS chaîne (au-dessus de la borne) ⇒ terminal
// d'emblée. Le mécanisme clic→re-dérive reste valide là où group2 ∈ chaîne.
const TAX = FIXTURES_TAXONS_SUPRA.chordata // phylum — group2 dans la chaîne ⇒ drill group2 valide

/** Mocke les cubes lazy taxon : structure (saison 2 groupes → heatmap), statuts/journalier vides. */
async function mockTaxonCubesSaison(page: Page, rang: string, cdRef: number) {
  const base = `/api/taxons/${rang}/${cdRef}`
  const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p
  await page.route((url) => samePath(url, `${base}/statuts`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ especes: [] }) }),
  )
  await page.route((url) => samePath(url, `${base}/structure`), (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ especes: [], saisonnaliteGroupe: SAISON_GROUPES }),
    }),
  )
  await page.route((url) => samePath(url, `${base}/journalier`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ journalier: [] }) }),
  )
}

/** Valeur du KPI « Observations totales » (carte KpiCard `cursor-default`). */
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

test.describe('story 18-10 — drill-down par groupe (heatmapGroupe câblé)', () => {
  test('clic cellule « Oiseaux » ⇒ KPI re-dérivé (< total) ; re-clic ⇒ toggle, KPI rétabli', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonCubesSaison(page, TAX.rang, TAX.cdRef)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      // KPI serveur non filtré = total grain-ligne (500) ⇒ état initial cohérent quel que soit
      // le défaut année (re-dérive = 500 ; verbatim = 500).
      stats: { nbObs: OBS_GROUPES_TOTAL, nbEspeces: 11 },
      especes: [],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS) // matière présente ⇒ filterable=true (clic armé)
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_GROUPES) // grain-ligne ≥2 groupes ⇒ re-dérive

    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    // La fiche monte et la heatmap (cube lazy) se rend.
    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    const heatmap = page.getByTestId('fiche-chart-heatmapGroupe').first()
    await expect(heatmap).toBeVisible({ timeout: 15_000 })

    // État non filtré : KPI = vérité-terrain serveur (500).
    await expect(kpiObsValue(page)).toHaveText(String(OBS_GROUPES_TOTAL))

    // Clic d'une cellule de la ligne « Oiseaux » (mois Mai, 200 obs) → l'axe groupe est posé.
    const cellOiseaux = heatmap.getByTestId('cell.Oiseaux.Mai')
    await expect(cellOiseaux).toBeVisible()
    await cellOiseaux.click()

    // AC2 — le KPI RE-DÉRIVE au sous-ensemble Oiseaux (350 < 500). C'est la preuve que les
    // gardes de re-dérivation ont été réveillées sur `filters.groupe` (sinon : clic mort).
    await expect(kpiObsValue(page)).toHaveText(String(OBS_GROUPES_OISEAUX))

    // story S4 (ADR-18Cx-01 D3) — au terminal (group2 posé), il n'y a PLUS de signalétique « détail
    // maximal » ni de coupure d'affordance : le terminal se rend par le grisage des frères (S3) et la
    // descente s'arrête par le `no-op` gestuel (S2). Le retour BACK-NAV survit (régression-guard AC4) :
    // la PILULE de retour (« ← » + la fiche, où le clic ramène) est présente et fonctionnelle ; clic ⇒ remonte d'un cran ⇒
    // group2 retiré ⇒ KPI rétabli au total. (Le grisage terminal est verrouillé par drill-greyout.spec.ts.)
    const heatmapCard = page.getByTestId('fiche-card-heatmapGroupe')
    const pilule = heatmapCard.getByTestId('fiche-drill-pilule')
    await expect(pilule).toBeVisible()
    // S4 — le testid `fiche-drill-leaf-label` n'est plus rendu nulle part (composant retiré).
    await expect(heatmapCard.getByTestId('fiche-drill-leaf-label')).toHaveCount(0)
    await pilule.click()
    await expect(kpiObsValue(page)).toHaveText(String(OBS_GROUPES_TOTAL))
    await expect(pilule).toHaveCount(0)
  })
})
