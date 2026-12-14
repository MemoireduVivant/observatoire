// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — story 17-6 : carte d'occurrence filtrée côté serveur.
 *
 * Verrouille **sans DB** (bypass `obs_e2e_bypass`) que le hint
 * « Vue d'ensemble — non affectée par les filtres » N'apparaît PAS dans la section
 * Carte d'occurrence, même quand la fiche est filtrable (matière territoriale présente)
 * et qu'un filtre est posé.
 *
 * Historique : retiré du `case 'fiche.map'` en story 17-6 (T6), puis l'étiquette
 * d'honnêteté `FicheNonFiltreeHint` a été SUPPRIMÉE de toute l'UI le 2026-06-21
 * (décombrement). Ce test reste un garde-fou de régression scopé à la carte.
 *
 * @story epic17-6-carte-filtrable-refetch-serveur
 * @depends-on src/components/fiche-taxon/FicheCrossFilterBinding.tsx      (T6)
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx (T6)
 * @invariant aria-label "Section Carte d'occurrence" (espèce)
 * @invariant aria-label "Section Carte de répartition" (taxon supra)
 */
import { test, expect } from '@playwright/test'
import {
  FIXTURES_ESPECES,
  withFicheBypass,
  mockEspeceClientAPIs,
} from './fixtures'
import {
  mockFicheTerritoires,
  TERRITOIRES_YEARS,
  PHENO_CROSS,
  TOP_ITEMS_CROSS,
  KPI_NB_OBS_CROSS,
} from './ficheFiltresFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
const HINT_TEXT = 'Vue d’ensemble — non affectée par les filtres'

test.describe('Story 17-6 — hint carte absent sur fiche filtrée (T6)', () => {
  test("fiche ESPÈCE filtrable : aucun hint dans la section Carte d'occurrence", async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS, topType: 'com', topItems: TOP_ITEMS_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_YEARS)

    await page.goto(`/espece/${ESP.cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (page.url().includes('/acces')) {
      test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
      return
    }

    // Attendre que la zone analytique soit rendue (filterable → charts présents).
    await expect(page.getByRole('region', { name: 'Section Stats relations' })).toBeVisible({ timeout: 15_000 })

    // La section carte doit être présente.
    const mapSection = page.getByRole('region', { name: "Section Carte d'occurrence" })
    await expect(mapSection).toBeVisible()

    // Aucun hint dans la section carte (story 17-6 T6 : hint RETIRÉ du case 'fiche.map').
    await expect(mapSection.getByText(HINT_TEXT)).toHaveCount(0)

    // Même sans filtre actif, le hint ne doit pas apparaître (suppression inconditionnelle).
    const jusque = page.getByLabel(/Jusque l'année/i)
    await jusque.scrollIntoViewIfNeeded()
    await jusque.fill('2015')

    await expect(mapSection.getByText(HINT_TEXT)).toHaveCount(0)
  })
})
