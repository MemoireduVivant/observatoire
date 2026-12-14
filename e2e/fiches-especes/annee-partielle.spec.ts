// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — Signalement « année partielle » porté sur la fiche espèce / taxon (story 18-29, P16).
 *
 * Sans DB (CI source de vérité) : `withFicheBypass` pose le cookie HMAC ; `getAdminConfig` tombe
 * alors en `catch → DEFAULT_ADMIN_CONFIG` (`show_incomplete_year: false`). C'est EXACTEMENT le cas
 * DÉCOCHÉ par défaut → `excludeIncompleteYear = true` côté store fiche (parité territoire) :
 *   - AUCUNE pastille « {année} : année partielle » sur les charts à axe année (AC5/AC8) ;
 *   - l'année en cours est EXCLUE de l'univers (ficheBaseUniverse) — testé unitairement (selectors).
 *
 * Le cas COCHÉ (pastille VISIBLE) exige un override admin SSR (extension du bypass, hors périmètre,
 * V4) → couvert par le test composant `FichePromotedChartCard.test.tsx` (T11). Ici on verrouille la
 * NON-RÉGRESSION du défaut : la fiche ne montre JAMAIS la pastille tant que l'admin n'a pas coché.
 *
 * @story 18-29-pastille-annee-partielle-fiche
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @invariant Défaut DÉCOCHÉ (DEFAULT_ADMIN_CONFIG) ⇒ texte /année partielle/ ABSENT (espèce + taxon)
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
  TERRITOIRES_CROSS,
  PHENO_CROSS,
  KPI_NB_OBS_CROSS,
  OBS_FILTRABLES_CANIDAE,
} from './ficheFiltresFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
const TAX = FIXTURES_TAXONS_SUPRA.canidae
const CURRENT_YEAR = new Date().getFullYear()
const PARTIAL_PILL = /année partielle/i

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('18-29 — pastille « année partielle » : défaut DÉCOCHÉ ⇒ jamais de pastille', () => {
  test('ESPÈCE — aucune pastille « année partielle » au défaut (show_incomplete_year=false)', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    await expect(page.getByText('Vulpes vulpes').first()).toBeVisible({ timeout: 15_000 })
    // Défaut DÉCOCHÉ ⇒ `excludeIncompleteYear=true` ⇒ `showPartialYearPill` court-circuite → 0 pastille.
    await expect(page.getByText(PARTIAL_PILL)).toHaveCount(0)
    await expect(page.getByTitle(new RegExp(`Inclut ${CURRENT_YEAR}`))).toHaveCount(0)
  })

  test('TAXON — aucune pastille « année partielle » au défaut, même avec un point année en cours', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      stats: {
        nbObs: 4242,
        pheno: PHENO_CROSS,
        // Série annuelle INCLUANT l'année en cours : la pastille ne doit PAS apparaître au défaut
        // (le verbatim clip resserre la borne max à currentYear-1 → l'année en cours n'est pas affichée).
        annuel: [
          { an_obs: CURRENT_YEAR - 2, nb_obs: 120, nb_especes: 8 },
          { an_obs: CURRENT_YEAR - 1, nb_obs: 140, nb_especes: 9 },
          { an_obs: CURRENT_YEAR, nb_obs: 30, nb_especes: 3 },
        ],
      },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 350 },
        { cdRef: 60577, nomValide: 'Canis lupus', nbObs: 150 },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_CANIDAE)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    // Charts à axe année rendus (matière présente) MAIS aucune pastille au défaut DÉCOCHÉ.
    await expect(page.getByText(PARTIAL_PILL)).toHaveCount(0)
    await expect(page.getByTitle(new RegExp(`Inclut ${CURRENT_YEAR}`))).toHaveCount(0)
  })
})
