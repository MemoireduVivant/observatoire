// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — story 18-11 : DRILL-DOWN STATUTS (famille B — `listesRouges` RedListBar `onSelect`).
 *
 * PROUVE la chaîne clic→filtre→re-dérive SANS DB : cliquer la barre LR dominante du
 * `listesRouges` pose l'axe `listeRouge` (multi). ⚠️ La barre émet le LIBELLÉ affiché
 * ('Préoccupation mineure') ; le traducteur étendu (18-11) le reconvertit en CODE ('LC',
 * `iucnLabelToCode`) — sans quoi l'axe ne matcherait aucune ligne (KPI → 0 au lieu de re-dériver).
 *
 * Oracle déterministe :
 *   - cube `/statuts` à 2 catégories, LC DOMINANT (2 espèces) > VU (1) ⇒ barre LC = index 0
 *     (`data-testid="bar.item.value.0"`, @nivo/bar) ;
 *   - grain-ligne `/observations-filtrables` à 2 codes : LC 350 + VU 150 = 500.
 *   - KPI non filtré = 500. Clic barre LC ⇒ 350 (< total, AC2). Re-clic ⇒ toggle multi ⇒ 500 (AC4).
 *
 * FILET : si le traducteur n'émettait PAS le code converti (label brut), le filtre `listeRouge`
 * vaudrait 'Préoccupation mineure' ≠ 'LC' renvoyé par l'accesseur ⇒ KPI à 0 — ce spec échouerait.
 *
 * @story 18-11-drill-down-7-cubes-taxo-statuts
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @depends-on src/components/dashboards/presentation/RedListBarPresentation.tsx
 * @depends-on src/components/dashboards/presentation/translators.ts
 * @invariant data-testid="fiche-chart-listesRouges" + barres @nivo/bar `bar.item.value.<index>`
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
  STATUTS_CUBE_LR,
  OBS_FILTRABLES_LR,
  OBS_LR_TOTAL,
  OBS_LR_LC,
} from './ficheFiltresFixtures'

const TAX = FIXTURES_TAXONS_SUPRA.aves

/**
 * Cube `/statuts` qui FRANCHIT la porte de masse du sankey (≥ 5 espèces à statut,
 * `STATUS_MASS_GATE_MIN_SPECIES`). Sous ce seuil, la carte n'est plus remplacée par une mention :
 * elle est absente depuis `backlog-statuts-c3` (`316f0ea1`, 2026-08-05), et `STATUTS_CUBE_LR` n'a
 * qu'une espèce à statut (VU).
 */
const STATUTS_CUBE_MASSE = {
  especes: ['5001', '5002', '5003', '5004', '5005'].map((cd_ref) => ({
    cd_ref, group2_inpn: 'Oiseaux', lrCode: 'VU', protege: false, znieff: false,
    annees: [{ an_obs: 2023, nb_obs: 1 }],
  })),
}

/** Mocke les cubes lazy : statuts (2 catégories LR → RedListBar par défaut), structure/journalier vides. */
async function mockTaxonCubesStatuts(page: Page, rang: string, cdRef: number, statuts: unknown = STATUTS_CUBE_LR) {
  const base = `/api/taxons/${rang}/${cdRef}`
  const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p
  await page.route((url) => samePath(url, `${base}/statuts`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(statuts) }),
  )
  await page.route((url) => samePath(url, `${base}/structure`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ especes: [], saisonnaliteGroupe: [] }) }),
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

test.describe('story 18-11 — drill-down statuts (listesRouges câblé)', () => {
  test('clic barre LR dominante ⇒ KPI re-dérivé (< total) ; re-clic ⇒ toggle, KPI rétabli', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonCubesStatuts(page, TAX.rang, TAX.cdRef)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      stats: { nbObs: OBS_LR_TOTAL, nbEspeces: 2 },
      especes: [],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_LR)

    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    const redlist = page.getByTestId('fiche-chart-listesRouges').first()
    await expect(redlist).toBeVisible({ timeout: 15_000 })

    // État non filtré : KPI = vérité-terrain serveur (500).
    await expect(kpiObsValue(page)).toHaveText(String(OBS_LR_TOTAL))

    // Barre LR dominante = index 0 (LC, 2 espèces > VU 1, tri décroissant `lrCountsByLabel`).
    const barLC = redlist.getByTestId('bar.item.value.0')
    await expect(barLC).toBeVisible()
    await barLC.click()

    // AC2 — le KPI RE-DÉRIVE au sous-ensemble LC (350 < 500). Preuve que le traducteur a converti
    // le libellé en code (sinon : filtre 'Préoccupation mineure' ≠ accesseur 'LC' ⇒ KPI à 0).
    await expect(kpiObsValue(page)).toHaveText(String(OBS_LR_LC))

    // AC4 — re-clic (axe `listeRouge` multi) ⇒ toggle-off ⇒ retour au total.
    await redlist.getByTestId('bar.item.value.0').click()
    await expect(kpiObsValue(page)).toHaveText(String(OBS_LR_TOTAL))
  })
})

// ─── story S7 (ADR-18Cx-01 D2) — sankeyGroupesStatuts GESTUEL (parité chord) ─────────────────
// Le sankey n'est PLUS une source statique : il porte désormais le `drillSlot` (« par groupe » au
// plancher) + le grisage P6, exactement comme le Chord son jumeau. PREUVE DOM robuste SANS dépendre
// des nœuds nivo (sans testid) : la carte du sankey rend le libellé de plancher du drill `par groupe`
// (`data-testid="fiche-drill-floor-label"`, scopé sous `fiche-card-sankeyGroupesStatuts`) — INEXISTANT
// avant S7 (la carte n'avait aucun drillSlot). Le geste nœud→filtre→grisage est verrouillé par les
// tests d'intégration du binding (FicheTaxonCrossFilterBinding.test.tsx) + la porte de capture humaine (AC10).
test.describe('story S7 — sankey gestuel (drillSlot + parité chord)', () => {
  test('la carte sankey porte le libellé de plancher « par groupe » (drillSlot câblé, ≠ source statique 18-11)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonCubesStatuts(page, TAX.rang, TAX.cdRef, STATUTS_CUBE_MASSE)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      stats: { nbObs: OBS_LR_TOTAL, nbEspeces: 2 },
      especes: [],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_LR)

    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    // La carte ENTIÈRE du sankey (titre + chart) est rendue (cluster statuts, seed wahoo).
    const sankeyCard = page.getByTestId('fiche-card-sankeyGroupesStatuts').first()
    await expect(sankeyCard).toBeVisible({ timeout: 15_000 })

    // PREUVE S7 : le slot de drill au plancher affiche « par groupe » DANS le titre de la carte sankey
    // (la carte était statique sans drillSlot avant S7). Scopé à la carte → pas de capture d'un autre chart.
    await expect(sankeyCard.getByTestId('fiche-drill-floor-label')).toHaveText('par groupe')
  })
})
