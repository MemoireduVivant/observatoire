// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — transition d'honnêteté du re-fetch serveur (Epic 17, story 17-7, AC-7.6).
 *
 * Sur un taxon DÉGRADÉ (`donneesVolumineuses:true` ⇒ matière grain-ligne jamais fetchée),
 * la story 17-7 (Option C) re-fetche les surfaces lourdes DÉJÀ FILTRÉES côté serveur dès
 * qu'un filtre est posé. La transition d'honnêteté est observée sur la REQUÊTE : AVEC filtre,
 * override ACTIF (server-backed) ⇒ `/stats?mois=…` part vers le serveur + aucune étiquette
 * « non affectée » sur le KPI (retirée de l'UI le 2026-06-21). Le bandeau « mode exploration »
 * qui servait de témoin a été retiré du monde espèce le 2026-10-12.
 *
 * Le mock `mockTaxonClientAPIs` matche par PATH (query ignorée) ⇒ le re-fetch `/stats?mois=…`
 * résout le même payload.
 *
 * MAJ story opt-in #3 — depuis 18-42 le dégradé est en lecture seule stricte par défaut ; le test
 * arme d'abord l'opt-in (bouton « Activer les filtres ») pour ré-armer l'override 17-7 (AC4/AC7).
 *
 * Sans DB : `withFicheBypass` + mocks `page.route`. CI = source de vérité.
 *
 * @story prep-postepic17-7-stats-filtrables-refetch-serveur
 * @depends-on src/hooks/useFicheStatsRefetch.ts
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @invariant re-fetch `/stats?mois=` après filtre + fiche-kpi-surface sans « non affectée »
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS, PHENO_CROSS } from './ficheFiltresFixtures'

const TAX = FIXTURES_TAXONS_SUPRA.canidae
const HINT = /non affectée par les filtres/i

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

const kpiSurface = (page: Page) => page.getByTestId('fiche-kpi-surface')
// story 18-21 — MOIS = dropdown partagé (`MonthSelect`). Toggle = ouvrir / cliquer / refermer.
async function toggleMois(page: Page, name: string): Promise<void> {
  const trigger = page.getByRole('combobox', { name: "Mois d'observation" })
  // Clic ZONE LABEL (haut-gauche), jamais le centre : la croix « Effacer le filtre » occupe
  // le centre-droit dès qu'un mois est sélectionné (un clic centre viderait le filtre).
  await trigger.click({ position: { x: 6, y: 8 } })
  await page.getByRole('option', { name, exact: true }).click()
  await trigger.click({ position: { x: 6, y: 8 } })
}

test.describe('17-7 — override serveur filtré : transition d\'honnêteté', () => {
  test('TAXON DÉGRADÉ + FILTRÉ → badge KPI éteint + re-fetch serveur filtré', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      // Dégradé : obsFiltrables jamais fetché ⇒ sans filtre, badge présent.
      stats: { nbObs: 250_000, donneesVolumineuses: true, pheno: PHENO_CROSS },
      especes: [{ cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 150_000 }],
    })
    // Le re-fetch override interroge aussi /statuts (taxon) — mock gracieux (cube vide).
    await page.route(
      (url) => new URL(url).pathname.replace(/\/+$/, '') === `/api/taxons/${TAX.rang}/${TAX.cdRef}/statuts`,
      (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ especes: [] }) }),
    )
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    // story opt-in #3 — depuis 18-42, un taxon dégradé part en LECTURE SEULE STRICTE (override
    // désarmé, barre de filtres collapsée). On arme l'opt-in (« Activer les filtres ») pour
    // ré-armer l'override serveur 17-7 et révéler la barre, AVANT de poser le filtre mois.
    await page.getByTestId('fiche-optin-bouton').click()
    await expect(page.getByTestId('fiche-filtres')).toBeVisible({ timeout: 15_000 })

    // Pose un filtre mois ⇒ override serveur ACTIF (debounce 300 ms + re-fetch).
    // AC-7.6b — preuve de l'override : le `/stats` filtré part, il ne partirait pas sans override.
    const statsFiltre = page.waitForRequest((req) => {
      const u = new URL(req.url())
      return u.pathname.replace(/\/+$/, '') === `/api/taxons/${TAX.rang}/${TAX.cdRef}/stats` && u.searchParams.has('mois')
    })
    await toggleMois(page, 'Mai')
    await statsFiltre

    // AC-7.6a — régression anti-clutter : aucune étiquette « non affectée » sur le KPI (retirée).
    await expect(kpiSurface(page).getByText(HINT)).toHaveCount(0)
  })
})
