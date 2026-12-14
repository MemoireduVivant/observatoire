// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — portage du « Rythme de découverte » (`decouvertesAnnuelles`/`DecouvertesAnnuellesBar`) en
 * fiche taxon (story 18-58, AC6/AC8/AC9). Sans DB : `withFicheBypass` + mocks `page.route`.
 *
 * Verrouille le CONTRAT OBSERVABLE du portage (axe ANNÉE P14, série dédiée `decouvertes`) :
 *  - AC8 : PAS de `minRang` — la visu est ÉNUMÉRABLE au chipset + RENDABLE sur une fiche de rang
 *    CLASSE (Aves), où les jumeaux à `minRang:'phylum'` (groupes) seraient masqués mais où
 *    decouvertesAnnuelles reste visible (axe année, jamais dégénéré par le rang) ;
 *  - AC9 : `defaultVisible:false` en fiche ⇒ chip inactif « Afficher Rythme de découverte » (hors seed
 *    par défaut) → toggle ON → la carte se rend ;
 *  - la carte sert la série `stats.decouvertes` (within-window) — PAS le cube `/structure`.
 *
 * Le cross-filtre du clic barre (→ `anneeSelect`, surlignage P14) est verrouillé par les tests UNITAIRES
 * (`FicheTaxonCrossFilterBinding.test.tsx` : première année re-dérivée + SET année surligné ;
 * `DecouvertesAnnuellesBarPresentation.test.tsx` : `onSelect({dim:'annee'})` au clic). Cibler une barre
 * Nivo en headless est fragile → on ne le rejoue pas ici (parité specs `effortRichesse`/`topEspeces`).
 *
 * @story 18-58-port-decouvertes-annuelles-fiche-taxon
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @depends-on src/components/dashboards/presentation/DecouvertesAnnuellesBarPresentation.tsx
 * @invariant data-testid="fiche-stats-toggle" (chipset) · titre carte = libellé territoire
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const AVES = FIXTURES_TAXONS_SUPRA.aves // classe 185961 (PAS de minRang → decouvertesAnnuelles visible)

const DECOUVERTES_LABEL = 'Rythme de découverte'

/** Rythme de découverte sur 3 années ≥ 2000 → l'axe X tient, pas de NoData. */
const DECOUVERTES = [
  { an_obs: 2020, nb_especes: 12 },
  { an_obs: 2021, nb_especes: 7 },
  { an_obs: 2022, nb_especes: 3 },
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

test.describe('18-58 — decouvertesAnnuelles porté en fiche taxon (PAS de minRang, axe année P14)', () => {
  test('CLASSE (Aves) : chip inactif (defaultVisible:false) → toggle ON → la carte se rend (AC8/AC9)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, AVES.rang, AVES.cdRef, {
      stats: { nbObs: 2600, nbEspeces: 55, decouvertes: DECOUVERTES },
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${AVES.rang}/${AVES.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // ⚠️ Attendre la COMPOSITION FINALE avant de toggler (anti-saut C.4, leçon ④/18-47). Une carte
    // annuelle seedée par défaut (« Richesse par année ») sert de sentinelle.
    await expect(page.getByRole('heading', { name: 'Richesse par année' })).toBeVisible({ timeout: 15_000 })

    // AC9 — `defaultVisible:false` en fiche ⇒ chip inactif « Afficher … » (hors seed par défaut).
    const toggleOn = chipset.getByRole('button', { name: `Afficher ${DECOUVERTES_LABEL}` })
    await expect(toggleOn).toBeVisible()

    // Toggle ON → la carte (titre = libellé territoire identique, parité Décision A) se rend.
    await toggleOn.click()
    await expect(page.getByRole('heading', { name: DECOUVERTES_LABEL })).toBeVisible()

    // La carte sert stats.decouvertes (3 années) ⇒ rendu réel, PAS « Aucune donnée » DANS la carte.
    const decChart = page.getByTestId('fiche-chart-decouvertesAnnuelles')
    await expect(decChart).toBeVisible()
    await expect(decChart.getByText('Aucune donnée de découverte disponible', { exact: true })).toHaveCount(0)
  })
})
