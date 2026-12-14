// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — audit de CLÔTURE « aucune carte ne ment » (story 18-38, AC4).
 *
 * Gros taxon en MODE DÉGRADÉ VOLUME (`donneesVolumineuses:true`, modèle Columbidae ~107 k) :
 *   1. Un filtre descend jusqu'au `/stats` SERVEUR (override 17-7 étendu 18-38, O-B) et le KPI
 *      REFLÈTE le payload BORNÉ — vérification COMPORTEMENTALE (le KPI CHANGE vers la valeur
 *      bornée servie par la route), jamais par un texte d'étiquette (les libellés « non affectée »
 *      ont été retirés le 2026-06-21 — aucune assertion de texte ici).
 *   2. Les surfaces GRAIN-LIGNE non re-fetchables (table espèces) grisent honnêtement leur chip :
 *      pilule CANONIQUE « Non filtré » (message unique, backlog-pilule-etat-unique) — 0 chip actif-mais-inerte.
 *
 * Sans DB : `withFicheBypass` + mocks `page.route` (la route `/stats` est surchargée par une
 * variante QUERY-AWARE pour distinguer URL nue vs filtrée). CI = source de vérité.
 *
 * @story epic18-38-polish-mode-degrade-cloture-parite-filtrage-taxon
 * @depends-on src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @invariant dégradé : clic filtre → KPI reflète le /stats borné (override) ; table espèces grisée (pilule canonique), 0 chip menteur
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS, PHENO_CROSS } from './ficheFiltresFixtures'

const TAX = FIXTURES_TAXONS_SUPRA.canidae

/** Modèle Columbidae : total dégradé non borné vs payload borné servi par /stats sur filtre. */
const NB_OBS_TOTAL = 107_000
const NB_OBS_BORNE = 64_200

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

// story 18-21 — MOIS = dropdown partagé (`MonthSelect`). Toggle = ouvrir / cliquer / refermer.
async function toggleMois(page: Page, name: string): Promise<void> {
  const trigger = page.getByRole('combobox', { name: "Mois d'observation" })
  await trigger.click({ position: { x: 6, y: 8 } })
  await page.getByRole('option', { name, exact: true }).click()
  await trigger.click({ position: { x: 6, y: 8 } })
}

/**
 * Opt-in conscient (story opt-in #3, `439123e4`, 2026-06-23) — un taxon `donneesVolumineuses` part
 * en LECTURE SEULE STRICTE : barre de filtres absente tant que « Activer les filtres » n'est pas
 * cliqué. Ces specs, écrites avant, posaient un mois directement ; l'override serveur qu'elles
 * prouvent n'est armé qu'après ce geste.
 */
async function activerLesFiltres(page: Page): Promise<void> {
  await page.getByTestId('fiche-optin-bouton').click()
  await expect(page.getByTestId('fiche-filtres')).toBeVisible({ timeout: 15_000 })
}

/** /stats QUERY-AWARE : filtré (mois/annee_min/…) ⇒ payload BORNÉ ; URL nue ⇒ total dégradé. */
async function mockStatsQueryAware(page: Page): Promise<void> {
  const path = `/api/taxons/${TAX.rang}/${TAX.cdRef}/stats`
  await page.route(
    (url) => new URL(url).pathname.replace(/\/+$/, '') === path,
    (route) => {
      const sp = new URL(route.request().url()).searchParams
      const filtered =
        sp.has('mois') || sp.has('annee_min') || sp.has('annee_max') || sp.has('annees') || sp.has('lieu')
      const nbObs = filtered ? NB_OBS_BORNE : NB_OBS_TOTAL
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          kpi: { nb_obs: nbObs, nb_especes: 50, an_min: 1998, an_max: 2024, nb_zones: 38 },
          donneesVolumineuses: true,
          pheno: PHENO_CROSS,
          annuel: [],
          anMois: [],
          topTerritoires: { type: 'com', items: [] },
        }),
      })
    },
  )
}

test.describe('18-38 — audit clôture : borne au /stats serveur en dégradé + grisage canonique', () => {
  test('gros taxon dégradé : un filtre descend au /stats (override) → le KPI reflète le payload borné', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      stats: { nbObs: NB_OBS_TOTAL, donneesVolumineuses: true, pheno: PHENO_CROSS },
      especes: [{ cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 60_000 }],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    // Surcharge query-aware APRÈS le mock pathname-only (Playwright : dernière route = prioritaire).
    await mockStatsQueryAware(page)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    const kpi = page.getByTestId('fiche-kpi-surface')
    // Au montage (URL nue) : total dégradé non borné.
    await expect(kpi).toContainText(/107\s?000/)

    // Clic « Mai » ⇒ override fetche /stats?mois=5 ⇒ le KPI REFLÈTE le payload borné servi.
    await activerLesFiltres(page)
    await toggleMois(page, 'Mai')
    await expect(kpi).toContainText(/64\s?200/)
  })

  test('gros taxon dégradé + filtre user ⇒ table espèces grisée (pilule CANONIQUE, 0 chip menteur)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      stats: { nbObs: NB_OBS_TOTAL, donneesVolumineuses: true, pheno: PHENO_CROSS },
      especes: [{ cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 60_000 }],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    // Filtre utilisateur posé ⇒ la table espèces (grain-ligne, non re-fetchable) grise son chip.
    await activerLesFiltres(page)
    await toggleMois(page, 'Mai')

    // story backlog-pilule-etat-unique — testid + libellé re-pointés : la pilule grisée
    // « Filtres indisponibles » a été absorbée par la pilule d'état unique « Non filtré ».
    const pill = page.getByTestId('especes-non-filtre')
    await expect(pill).toBeVisible()
    // Message CANONIQUE partagé — la CONSÉQUENCE de lecture d'abord, le seuil ensuite (D1).
    await expect(pill.locator('[title]')).toHaveAttribute(
      'title',
      /ne tient pas compte des filtres actifs/,
    )
    // EXACTEMENT une pilule d'état sur cette surface (AC2) — jamais deux empilées.
    await expect(page.getByTestId('especes-non-filtre')).toHaveCount(1)
    // 0 chip menteur : aucun chip actif « Supprimer le filtre » coexistant avec la pilule.
    await expect(pill.getByRole('button', { name: /Supprimer le filtre/ })).toHaveCount(0)
  })
})
