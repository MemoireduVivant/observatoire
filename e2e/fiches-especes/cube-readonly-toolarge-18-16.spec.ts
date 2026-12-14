// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — story 18-16 : honnêteté d'un taxon `tooLarge` (notice globale + affordance coupée).
 *
 * ⚠️ AMENDÉ par `backlog-pilule-etat-unique` : la pilule PAR CUBE a été retirée du régime
 * consultation (aucun filtre n'y est posable). Ce spec prouve désormais son ABSENCE.
 *
 * PROUVE l'honnêteté UX SANS DB : la route `/territoires` renvoie `{ rows: [], tooLarge: true,
 * count }` (mockFicheTerritoiresTooLarge) ⇒ `filterable=false` ⇒ `readOnlyReason='tooLarge'`.
 * Les cubes drillables restent affichés (cube `/statuts` + `/structure` seedés) mais :
 *   - AUCUN ne porte de pilule d'état (aucun filtre n'est posable ⇒ rien à signaler) ;
 *   - la notice GLOBALE `FicheTropLargeNotice` reste présente UNE fois (AC3, pas de doublon) ;
 *   - aucune affordance de clic « Cliquez pour filtrer » n'est rendue (handler déjà coupé, AC1).
 *
 * Sans DB : `withFicheBypass` + mocks `page.route`. CI = source de vérité.
 *
 * @story 18-16-badge-lecture-seule-cubes-toolarge
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @invariant data-testid="fiche-trop-large" + ABSENCE de data-testid^="non-filtre-"
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import {
  mockFicheTerritoiresTooLarge,
  STATUTS_CUBE_LR,
  SAISON_GROUPES,
} from './ficheFiltresFixtures'

const TAX = FIXTURES_TAXONS_SUPRA.aves

/** Seede les cubes lazy : statuts (2 catégories LR) + structure (saisonnalité) → cubes rendus. */
async function mockTaxonCubes(page: Page, rang: string, cdRef: number) {
  const base = `/api/taxons/${rang}/${cdRef}`
  const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p
  await page.route((url) => samePath(url, `${base}/statuts`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STATUTS_CUBE_LR) }),
  )
  await page.route((url) => samePath(url, `${base}/structure`), (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ especes: STATUTS_CUBE_LR.especes, saisonnaliteGroupe: SAISON_GROUPES }),
    }),
  )
  await page.route((url) => samePath(url, `${base}/journalier`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ journalier: [] }) }),
  )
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

test.describe('story 18-16 (amendée) — honnêteté d\'un cube tooLarge', () => {
  test('tooLarge ⇒ notice globale SEULE, zéro pilule d\'état, aucune affordance de clic', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonCubes(page, TAX.rang, TAX.cdRef)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      stats: { nbObs: 250_000, nbEspeces: 2 },
      especes: [],
    })
    // matière vide `tooLarge` → cross-filtering désactivé (filterable=false).
    await mockFicheTerritoiresTooLarge(page, 277_000)

    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    // AC3 — la notice GLOBALE est présente UNE fois (paragraphe lieu/mois), conservée.
    await expect(page.getByTestId('fiche-trop-large')).toHaveCount(1)

    // ⚠️ ANCRE POSITIVE — les cubes sont RÉELLEMENT rendus. Sans elle, les trois absences qui
    // suivent seraient vertes sur une page vide : c'est précisément le « vert et aveugle » que la
    // story qui a renversé ce test dénonce. Le renversement change le verdict attendu, il ne
    // dispense pas d'avoir un sujet.
    // Volontairement GÉNÉRIQUE (`^fiche-card-`) et non une clé nommée : la composition du seed
    // taxon évolue, et une hiérarchie dégénérée peut retirer une carte précise du DOM (cf.
    // `fiche-promotion-16-7.spec.ts`) — l'ancre rougirait alors pour une raison étrangère au sujet.
    await expect
      .poll(async () => page.locator('[data-testid^="fiche-card-"]').count(), { timeout: 15_000 })
      .toBeGreaterThan(0)

    // ⚠️ story backlog-pilule-etat-unique (AC1) — RENVERSEMENT de l'assertion d'origine, qui
    // exigeait ici un badge « Lecture seule » par cube. En lecture seule stricte la barre de
    // filtres n'est PAS rendue : sans filtre posable depuis l'écran, ces pilules prévenaient d'un
    // problème que le visiteur ne peut pas provoquer, sous la notice globale ci-dessus qui porte
    // SEULE l'explication. Ce que 18-16 prouvait vraiment — l'affordance de clic coupée — reste
    // ci-dessous.
    await expect(page.locator('[data-testid^="non-filtre-"]')).toHaveCount(0)
    await expect(page.getByTestId('especes-non-filtre')).toHaveCount(0)

    // AC1 — aucune affordance de clic. ⚠️ Cette assertion est FAIBLE et le reste : « Cliquez pour
    // filtrer » n'existe dans le DOM que pendant le SURVOL d'une marque (rendu `tooltip=` de Nivo),
    // donc elle est vraie sans survol quel que soit l'état. Conservée pour sa valeur de non-
    // régression en cas de bascule vers un rendu statique de l'affordance, JAMAIS comme preuve
    // autonome — la vraie preuve de l'inertie est l'absence de handler, couverte en unitaire.
    await expect(page.getByText(/cliquez pour filtrer/i)).toHaveCount(0)
  })
})
