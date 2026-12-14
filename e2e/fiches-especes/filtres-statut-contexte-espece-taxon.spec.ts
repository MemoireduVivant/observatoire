// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — filtres statut contextuels espèce/taxon (Epic 18, story 18-2, AC2/AC3).
 *
 * Sans DB : `withFicheBypass` (garde SSR signée) + mocks `page.route`. Verrouille la
 * séparation DÉCLARATIVE durcie par 18-2 :
 *   - fiche ESPÈCE (mono-cd_ref) : les contrôles filtres « Liste Rouge » / « Statut
 *     réglementaire » sont ABSENTS du DOM (toHaveCount(0)) — désormais porté par la
 *     donnée de contexte (`FICHE_FILTER_REGISTRY.contexts`), plus par l'omission de props.
 *   - fiche TAXON supra (multi-espèces) : ces contrôles restent RENDUS à l'identique
 *     (gating `availableAxes` ≥2 + cube `/statuts` ⇒ `hasStatutViz`, inchangé — recette TR3
 *     du doc 18-0 : mock `/statuts` ≥1 espèce à statut + domaine LR ≥2).
 *
 * story epic18-39b — les contrôles LR/réglementaire sont passés de chips (`role="group"`)
 * à un dropdown partagé `CustomSelect` (`role="combobox"`, parité look territoire). Les
 * sélecteurs ci-dessous ciblent désormais le combobox nommé par son placeholder.
 *
 * CI = source de vérité. `withFicheBypass` TOUJOURS avant `goto`.
 *
 * @story epic18-2-robustesse-separation-espece-taxon
 * @depends-on src/components/fiche-taxon/FicheFiltres.tsx
 * @depends-on src/lib/filterConfig.ts
 * @invariant combobox name="Statuts de listes rouges" (contrôle LR — absent espèce / présent taxon)
 */
import { test, expect, type Page } from '@playwright/test'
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
  OBS_FILTRABLES_CANIDAE,
  TERRITOIRES_CROSS,
  PHENO_CROSS,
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

const lrGroup = (page: Page) => page.getByRole('combobox', { name: 'Statuts de listes rouges' })
const reglGroup = (page: Page) => page.getByRole('combobox', { name: 'Statuts réglementaires' })

/**
 * Cube `/statuts` taxon NON vide (recette TR3) — fait entrer `listesRouges` dans
 * `statsOrder` (`hasStatutViz`), cohérent avec `OBS_FILTRABLES_CANIDAE` (LR {LC,VU},
 * protège {false,true}). Sans ce mock, `showLrAxis` est faux (cf. 18-0 §TR3).
 */
async function mockTaxonStatutsCube(page: Page, rang: string, cdRef: number): Promise<void> {
  const base = `/api/taxons/${rang}/${cdRef}`
  await page.route(
    (url) => new URL(url).pathname.replace(/\/$/, '') === `${base}/statuts`,
    (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          especes: [
            { cd_ref: '60585', group2_inpn: 'Mammifères', lrCode: 'LC', protege: false, znieff: false, annees: [{ an_obs: 2023, nb_obs: 350 }] },
            { cd_ref: '60577', group2_inpn: 'Mammifères', lrCode: 'VU', protege: true, znieff: false, annees: [{ an_obs: 2023, nb_obs: 150 }] },
          ],
        }),
      }),
  )
}

test.describe('18-2 — filtres statut : absent sur espèce, présent sur taxon', () => {
  test('fiche ESPÈCE → groupes filtres statut LR / réglementaire ABSENTS du DOM (AC2)', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    // La fiche espèce est rendue, la zone filtres existe (axes lieu/mois/année)…
    await expect(page.getByText('Vulpes vulpes').first()).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('fiche-filtres')).toBeVisible()
    // story 18-21 — MOIS = dropdown partagé (`MonthSelect`) : le contrôle est le combobox.
    await expect(page.getByRole('combobox', { name: "Mois d'observation" })).toBeVisible()
    // …mais les groupes filtres STATUT (taxon-only) sont absents du DOM (pas masqués CSS).
    await expect(lrGroup(page)).toHaveCount(0)
    await expect(reglGroup(page)).toHaveCount(0)
  })

  test('fiche TAXON supra → groupes filtres statut LR / réglementaire PRÉSENTS (non-régression AC2)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      stats: { nbObs: 500, pheno: PHENO_CROSS },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 350, lrCode: 'LC' },
        { cdRef: 60577, nomValide: 'Canis lupus', nbObs: 150, lrCode: 'VU', protege: true },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_CANIDAE)
    await mockTaxonStatutsCube(page, TAX.rang, TAX.cdRef)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    // Le contenu taxon est rendu, et les groupes filtres statut sont présents (gating inchangé).
    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    await expect(lrGroup(page)).toBeVisible({ timeout: 15_000 })
    await expect(reglGroup(page)).toBeVisible()
  })
})
