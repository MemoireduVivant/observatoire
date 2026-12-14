// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — portage d'« Effort vs Richesse » (`effortRichesse`/`EffortRichesseLine`) en fiche taxon
 * (story 18-57, AC6/AC7/AC9). Sans DB : `withFicheBypass` + mocks `page.route`.
 *
 * Verrouille le CONTRAT OBSERVABLE du portage (4ᵉ consommateur de `annuelFinal`, axe ANNÉE P14) :
 *  - AC6 : PAS de `minRang` — la visu est ÉNUMÉRABLE au chipset + RENDABLE sur une fiche de rang
 *    CLASSE (Aves), où les jumeaux à `minRang:'phylum'` (groupes) seraient masqués mais où
 *    effortRichesse reste visible (axe année, jamais dégénéré par le rang) ;
 *  - AC7 : `defaultVisible:false` en fiche ⇒ chip inactif « Afficher Effort vs Richesse » (anti-doublon
 *    avec observationsAnnuelles + richesseAnnuelle déjà seedées) → toggle ON → la carte se rend ;
 *  - la carte sert `stats.annuel` (effort `nb_obs` + richesse `nb_especes`) — PAS le cube `/structure`.
 *
 * Le cross-filtre du clic point (→ `anneeSelect`, surlignage P14) est verrouillé par les tests UNITAIRES
 * (`FicheTaxonCrossFilterBinding.test.tsx` : 2 séries re-dérivées + SET année surligné ;
 * `EffortRichesseLinePresentation.test.tsx` : `onSelect({dim:'annee'})` au clic). Cibler un point Nivo
 * en headless est fragile → on ne le rejoue pas ici (parité specs `topEspeces`/`scatterRichesse`/`swarmplot`).
 *
 * @story 18-57-port-effort-richesse-fiche-taxon
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @depends-on src/components/dashboards/presentation/EffortRichesseLinePresentation.tsx
 * @invariant data-testid="fiche-stats-toggle" (chipset) · titre carte = libellé territoire
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const AVES = FIXTURES_TAXONS_SUPRA.aves // classe 185961 (PAS de minRang → effortRichesse visible)

const EFFORT_LABEL = 'Effort vs Richesse'

/** Évolution annuelle (effort + richesse) sur 3 années ≥ 2000 → l'axe X tient, pas de NoData. */
const ANNUEL = [
  { an_obs: 2020, nb_obs: 800, nb_especes: 40 },
  { an_obs: 2021, nb_obs: 1200, nb_especes: 55 },
  { an_obs: 2022, nb_obs: 600, nb_especes: 38 },
]

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('18-57 — effortRichesse porté en fiche taxon (PAS de minRang, axe année P14)', () => {
  test('CLASSE (Aves) : chip inactif (defaultVisible:false) → toggle ON → la carte se rend (AC6/AC7)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, AVES.rang, AVES.cdRef, {
      stats: { nbObs: 2600, nbEspeces: 55, annuel: ANNUEL },
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${AVES.rang}/${AVES.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // ⚠️ Attendre la COMPOSITION FINALE avant de toggler (anti-saut C.4, leçon ④/18-47). Une carte
    // annuelle seedée par défaut (« Richesse par année », sert stats.annuel) sert de sentinelle.
    await expect(page.getByRole('heading', { name: 'Richesse par année' })).toBeVisible({ timeout: 15_000 })

    // AC7 — `defaultVisible:false` en fiche ⇒ chip inactif « Afficher … » (anti-doublon avec les annuels).
    const toggleOn = chipset.getByRole('button', { name: `Afficher ${EFFORT_LABEL}` })
    await expect(toggleOn).toBeVisible()

    // Toggle ON → la carte (titre = libellé territoire identique, parité Décision A) se rend.
    await toggleOn.click()
    await expect(page.getByRole('heading', { name: EFFORT_LABEL })).toBeVisible()

    // La carte sert stats.annuel (3 années) ⇒ rendu réel, PAS « Aucune donnée » DANS la carte.
    const erChart = page.getByTestId('fiche-chart-effortRichesse')
    await expect(erChart).toBeVisible()
    await expect(erChart.getByText('Aucune donnée disponible pour cette comparaison', { exact: true })).toHaveCount(0)
  })
})
