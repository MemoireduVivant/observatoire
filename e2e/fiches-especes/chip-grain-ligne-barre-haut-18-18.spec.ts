// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — story 18-18 : chip filtre grain-ligne dans la barre globale « Filtres » (barre du HAUT).
 *
 * Bug corrigé : un filtre `listeRouge` posé par un DRILL de cube statut re-dérivait les surfaces
 * (KPI ↓) et apparaissait dans les chips PAR-GRAPHE, MAIS le cadre « Filtres » du HAUT n'affichait
 * de chip que si le CONTRÔLE de sélection LR était monté. Asymétrie drill ↔ barre haut.
 *
 * Ce spec verrouille le flux d'INTÉGRATION end-to-end : DRILL sur le cube `listesRouges` ⇒ le
 * cadre `fiche-filtres` du HAUT (surface globale, distincte des chips par-graphe) porte un chip
 * « Liste rouge : <libellé HUMAIN> » RETIRABLE, dont le × retire le filtre PARTOUT (KPI rétabli,
 * chip disparu). Le libellé HUMAIN (« Préoccupation mineure », pas le code « LC ») est l'amélioration
 * de parité 18-18 — un assert sur le code brut échouerait en pré-18-18 (chip = code) ⇒ vrai garde-fou.
 *
 * Le découplage chip↔contrôle (chip présent même CONTRÔLE non monté) est verrouillé EXHAUSTIVEMENT
 * par les tests unitaires `FicheFiltres.test.tsx` (availableListeRouge=[] + filtre actif) — non
 * répété ici (le contrôle-absent est délicat à monter sans DB ; l'intégration drill→barre est l'oracle).
 *
 * Recette SANS DB (bypass `obs_e2e_bypass` + mocks `page.route`), héritée de drill-statuts-cubes-18-11 :
 *   - `/statuts` (cube) à 2 catégories LR, LC DOMINANT (2 espèces) > VU (1) ⇒ barre LC = index 0 ;
 *   - `/observations-filtrables` cohérent (LC 350 + VU 150 = 500) ⇒ drill LC re-dérive le KPI à 350.
 * CI = source de vérité.
 *
 * @story epic18-18-chip-grain-ligne-barre-haut-decouple-controle
 * @depends-on src/components/fiche-taxon/FicheFiltres.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx
 * @invariant testId fiche-filtres (cadre Filtres du haut) + barres @nivo/bar `bar.item.value.0`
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

/** Mocke les cubes lazy : statuts (2 catégories LR → RedListBar), structure/journalier vides. */
async function mockTaxonCubesStatuts(page: Page, rang: string, cdRef: number) {
  const base = `/api/taxons/${rang}/${cdRef}`
  const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p
  await page.route((url) => samePath(url, `${base}/statuts`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STATUTS_CUBE_LR) }),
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
/** Le cadre « Filtres » du HAUT (surface globale, distincte des chips par-graphe). */
const barreHaut = (page: Page): Locator => page.getByTestId('fiche-filtres')

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('story 18-18 — chip grain-ligne (drill) dans la barre haut, libellé humain + retrait global', () => {
  test('drill statut ⇒ chip « Liste rouge : Préoccupation mineure » dans la barre haut, retirable partout', async ({ page }) => {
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

    // État non filtré : barre haut présente, aucun chip Liste Rouge ; KPI = vérité-terrain (500).
    await expect(barreHaut(page)).toBeVisible({ timeout: 15_000 })
    await expect(barreHaut(page).getByRole('button', { name: /Retirer le filtre Liste rouge/i })).toHaveCount(0)
    await expect(kpiObsValue(page)).toHaveText(String(OBS_LR_TOTAL))

    // DRILL : la barre LC dominante (index 0) du cube listesRouges pose l'axe listeRouge.
    const redlist = page.getByTestId('fiche-chart-listesRouges').first()
    await expect(redlist).toBeVisible({ timeout: 15_000 })
    const barLC = redlist.getByTestId('bar.item.value.0')
    await expect(barLC).toBeVisible()
    await barLC.click()

    // Le filtre est réellement posé : KPI re-dérive au sous-ensemble LC (350 < 500).
    await expect(kpiObsValue(page)).toHaveText(String(OBS_LR_LC))

    // AC1/AC2 — la BARRE HAUT porte le chip « Liste rouge : Préoccupation mineure » (libellé
    // HUMAIN, amélioration 18-18) RETIRABLE.
    const dismiss = barreHaut(page).getByRole('button', { name: 'Retirer le filtre Liste rouge Préoccupation mineure' })
    await expect(dismiss).toBeVisible()
    // La pastille dit sa PORTÉE depuis `backlog-statuts-s2` (`2e5486a5`, 2026-08-05) : « Préoccupation
    // mineure · toutes portées ». Le texte nu correspond aussi à l'option du menu Liste rouge.
    await expect(barreHaut(page).getByText('Préoccupation mineure · toutes portées', { exact: true })).toBeVisible()

    // Le × retire PARTOUT : KPI rétabli (toggle multi -off) + chip disparu de la barre haut.
    await dismiss.click()
    await expect(kpiObsValue(page)).toHaveText(String(OBS_LR_TOTAL))
    await expect(barreHaut(page).getByRole('button', { name: /Retirer le filtre Liste rouge/i })).toHaveCount(0)
  })
})
