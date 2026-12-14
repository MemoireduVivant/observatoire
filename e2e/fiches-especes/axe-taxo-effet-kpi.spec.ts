// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — EFFET VISIBLE de l'axe taxo « Affiner sous… » sur les chiffres re-dérivés + DELTA de
 * chip (story 18-0, cellule TROU TESTABLE de la matrice de couverture).
 *
 * Pourquoi ce spec ? `axe-taxo-single.spec.ts` verrouille la PRÉSENCE du contrôle taxo, le
 * remplacement de branche (single) et l'anti-vide — mais PAS l'effet de re-dérivation sur une
 * surface (le « filtre inerte », piège #1 de port-territoire-chart-to-fiche.md). Ce spec ferme
 * ce trou avec un oracle NUMÉRIQUE robuste (le KPI taxon re-dérivé du grain-ligne 17-2).
 *
 * ⚠️ MISE À JOUR story 18-4 (TR3) : l'axe `taxo` est DÉSORMAIS un `FicheChipAxis` — la
 * re-dérivation des cartes affectées (richesse/phéno/annuel/statuts) porte un chip entonnoir.
 * L'ancien DELTA « taxo re-dérive MAIS aucun chip » (mouvement silencieux) est CLOS : ce spec
 * vérifie maintenant que le chip APPARAÎT au clic et DISPARAÎT au retrait de l'affinage.
 *
 * Oracle (OBS_FILTRABLES_CANIDAE) : famille Canidae, grain-ligne 2 espèces
 *   - Vulpes vulpes (60585) → 200 + 150 = 350 obs
 *   - Canis lupus  (60577) → 80 + 70  = 150 obs
 *   Σ = 500 = `stats.kpi.nb_obs` mocké (invariant cohérent). Cliquer « Vulpes vulpes » →
 *   `deriveTaxonKpiFromRows` filtre au seul sous-groupe ⇒ Observations 500→350, Espèces 12→1.
 *
 * Sans DB : `withFicheBypass` (garde SSR signée) + mocks `page.route`. CI = source de vérité.
 *
 * @story 18-0-matrice-couverture-filtres-fiche
 * @depends-on src/components/fiche-taxon/sections/FicheAffinerSousTaxon.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @invariant data-testid="fiche-affiner-taxo" (contrôle taxo ancré sous le fil d'Ariane)
 */
import { test, expect, type Page, type Locator } from '@playwright/test'
import {
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockTaxonClientAPIs,
  chipsEntonnoir,
} from './fixtures'
import {
  mockFicheTerritoires,
  mockFicheObsFiltrables,
  OBS_FILTRABLES_CANIDAE,
  TERRITOIRES_CROSS,
  PHENO_CROSS,
} from './ficheFiltresFixtures'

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

const affinerCtrl = (page: Page) => page.getByTestId('fiche-affiner-taxo')
/** Valeur d'une carte KPI (`cursor-default` + attribut de contrat `data-kpi-valeur`, backlog-mobile-5) ciblée par son libellé. */
const kpiValue = (page: Page, label: string | RegExp): Locator =>
  page.locator('div.cursor-default').filter({ hasText: label }).locator('[data-kpi-valeur]')
/**
 * Carte des observations : « Observations totales » au repos, « Observations » (+ « sur N ») sous
 * filtre depuis `f9479dbb` (2026-10-02, filtres-especes story 11). Sensible à la casse : la carte
 * « Période d'observation » n'y répond pas.
 */
const KPI_OBS = /Observations/
/** Chips entonnoir (icône lucide Filter, classe `lucide-funnel` : voir `chipsEntonnoir`) — la SEULE source sur une fiche est le chip P7. */
const funnelChips = (scope: Page | Locator): Locator => chipsEntonnoir(scope)

test.describe('18-0 — axe taxo : effet re-dérivation KPI + delta de chip', () => {
  test('clic « Vulpes vulpes » ⇒ KPI re-dérivé (500→350, espèces 12→1) ET chip entonnoir taxo (18-4)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      // nb_obs cohérent avec Σ OBS_FILTRABLES_CANIDAE (500) ; nb_especes défaut 12 (buildTaxonStatsPayload).
      stats: { nbObs: 500, pheno: PHENO_CROSS },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 350 },
        { cdRef: 60577, nomValide: 'Canis lupus', nbObs: 150, lrCode: 'VU', protege: true },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_CANIDAE)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    // État non filtré : le KPI sert la vérité-terrain `/stats` (Observations 500, Espèces 12).
    await expect(kpiValue(page, KPI_OBS)).toHaveText('500', { timeout: 15_000 })
    await expect(kpiValue(page, 'Espèces présentes')).toHaveText('12')
    // Aucun chip entonnoir à l'état non filtré (le chip ne ment jamais sur un filtre inactif).
    await expect(funnelChips(page)).toHaveCount(0)

    // Pose l'axe taxo single (radio « Vulpes vulpes ») — DOIT re-dériver le KPI du grain-ligne.
    const ctrl = affinerCtrl(page)
    await expect(ctrl).toBeVisible({ timeout: 15_000 })
    await ctrl.getByRole('radio', { name: 'Vulpes vulpes' }).check({ force: true })

    // EFFET VISIBLE (anti « filtre inerte ») : Observations 500→350, Espèces 12→1 (Vulpes seul).
    await expect(kpiValue(page, KPI_OBS)).toHaveText('350')
    await expect(kpiValue(page, 'Espèces présentes')).toHaveText('1')

    // Story 18-4 (TR3) — l'axe taxo est désormais un FicheChipAxis : la re-dérivation porte un
    // chip entonnoir sur les cartes affectées (richesse annuelle seedée par défaut, phéno…).
    // Le mouvement n'est plus silencieux (faux négatif de 18-0 corrigé).
    await expect(funnelChips(page).first()).toBeVisible()
    expect(await funnelChips(page).count()).toBeGreaterThan(0)

    // Réversibilité : la croix de l'affinage rétablit la vérité-terrain (Observations 500) ET
    // retire le chip (plus aucun axe affectant actif).
    await page.getByRole('button', { name: "Retirer l'affinage Vulpes vulpes" }).click()
    await expect(kpiValue(page, KPI_OBS)).toHaveText('500')
    await expect(kpiValue(page, 'Espèces présentes')).toHaveText('12')
    await expect(funnelChips(page)).toHaveCount(0)
  })
})
