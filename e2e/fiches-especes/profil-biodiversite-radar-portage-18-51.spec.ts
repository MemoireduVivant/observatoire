// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — portage de « Profil biodiversité » (`radarComparaison`/`RadarComparaison`) en fiche taxon
 * (story 18-51, AC6/AC8/AC10). DISPLAY-ONLY, séries = familles. Sans DB : `withFicheBypass` + mocks.
 *
 * Verrouille le CONTRAT OBSERVABLE robuste du portage :
 *  - AC8 : gate de rang `minRang:'ordre'` — la visu est ÉNUMÉRABLE au chipset + RENDABLE sur une
 *    fiche de rang ≥ ordre (ici ORDRE Carnivora, grain à ≥ 2 familles), et ABSENTE sur une fiche
 *    de rang FAMILLE (Canidae) ;
 *  - rendu : avec le grain-ligne `/observations-filtrables` (≥ 2 familles), N polygones se rendent
 *    (re-dérivation client `radarFromRows`), PAS « Aucune donnée ». ⚠️ PAS de repli cube `/structure`
 *    (Option A, Décision G) : le radar consomme UNIQUEMENT le grain-ligne.
 *
 * DISPLAY-ONLY (Δ#1) : le radar n'émet AUCUN filtre (pas de clic→re-scope, pas de grisage). C'est
 * couvert par les tests UNITAIRES (`RadarComparaisonPresentation` sans `onClick` + binding sans
 * `onSelect` + contrat de parité `drilldown:'na'`) : on ne rejoue pas un clic SVG Nivo fragile ici
 * (parité avec les specs `scatterRichesse`/`groupes`).
 *
 * @story 18-51-port-radar-profil-biodiversite-fiche-taxon
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @invariant data-testid="fiche-stats-toggle" (chipset) · titre carte = libellé territoire
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs, mockCubeStatutsSentinelle } from './fixtures'
import { mockFicheTerritoires, mockFicheObsFiltrables, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const CARNIVORA = FIXTURES_TAXONS_SUPRA.carnivora // ordre 186212 (rang ≥ ordre → gate passe)
const CANIDAE = FIXTURES_TAXONS_SUPRA.canidae // famille 186214 (gate minRang:'ordre' → masquée)

const RADAR_LABEL = 'Profil biodiversité'

/** Grain-ligne Carnivora à 2 familles distinctes (Canidae + Mustelidae) → ≥ 2 polygones radar. */
const OBS_FILTRABLES_CARNIVORA = {
  rows: [
    { type_territoire: 'com', code_zone: '80021', nom_zone: 'SVS', an_obs: 2023, mois_obs: 5, cd_ref: '1', nom_valide: 'Vulpes vulpes', nom_vern: null, group1_inpn: 'Mammifères', group2_inpn: 'Mammifères', ordre: 'Carnivora', famille: 'Canidae', classe: 'Mammalia', phylum: 'Chordata', regne: 'Animalia', nb_obs: 100 },
    { type_territoire: 'com', code_zone: '80021', nom_zone: 'SVS', an_obs: 2022, mois_obs: 6, cd_ref: '2', nom_valide: 'Mustela nivalis', nom_vern: null, group1_inpn: 'Mammifères', group2_inpn: 'Mammifères', ordre: 'Carnivora', famille: 'Mustelidae', classe: 'Mammalia', phylum: 'Chordata', regne: 'Animalia', nb_obs: 60 },
  ],
  statutsParEspece: {
    '1': { lrCode: 'LC', protege: false, znieff: false },
    '2': { lrCode: 'VU', protege: true, znieff: false },
  },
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

test.describe('18-51 — radarComparaison porté en fiche taxon (gate de rang + rendu, display-only)', () => {
  test('ORDRE (Carnivora) : chip présent → toggle ON → le radar se rend avec données (AC8)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, CARNIVORA.rang, CARNIVORA.cdRef, {
      stats: { nbObs: 160, nbEspeces: 2 },
      especes: [
        { cdRef: 1, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 100 },
        { cdRef: 2, nomValide: 'Mustela nivalis', group2: 'Mammifères', nbObs: 60 },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_CARNIVORA)
    // Cube de statuts au-dessus du seuil de masse : compose la sentinelle attendue plus bas.
    await mockCubeStatutsSentinelle(page, CARNIVORA.rang, CARNIVORA.cdRef)
    if (!(await gotoOrSkip(page, `/taxon/${CARNIVORA.rang}/${CARNIVORA.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // ⚠️ Attendre la COMPOSITION FINALE (anti-saut C.4 ; leçon ④/18-47) AVANT de toggler une carte
    // hors-défaut. Une carte statuts par défaut (`bumpStatutsLR`) sert de sentinelle.
    await expect(page.getByRole('heading', { name: 'Évolution des listes rouges' })).toBeVisible({ timeout: 15_000 })

    // AC8 — énumérable au chipset à rang ORDRE (gate `minRang:'ordre'` franchi). `defaultVisible:false`
    // ⇒ chip inactif « Afficher … ».
    const toggleOn = chipset.getByRole('button', { name: `Afficher ${RADAR_LABEL}` })
    await expect(toggleOn).toBeVisible()

    // Toggle ON → la carte (titre = libellé territoire identique, parité Décision A) se rend.
    await toggleOn.click()
    await expect(page.getByRole('heading', { name: RADAR_LABEL })).toBeVisible()

    // Rendu : grain-ligne (≥ 2 familles) ⇒ le radar s'affiche, PAS « Aucune donnée » DANS la carte
    // radarComparaison (scopé au conteneur `fiche-chart-radarComparaison`).
    const radarChart = page.getByTestId('fiche-chart-radarComparaison')
    await expect(radarChart).toBeVisible()
    await expect(radarChart.getByText('Aucune donnée disponible', { exact: true })).toHaveCount(0)
  })

  test('FAMILLE (Canidae) : visu ABSENTE du chipset ET de la grille (gate minRang:ordre, AC8)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, CANIDAE.rang, CANIDAE.cdRef, {
      stats: { nbObs: 500, nbEspeces: 2 },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 350 },
        { cdRef: 60630, nomValide: 'Canis lupus', group2: 'Mammifères', nbObs: 150 },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${CANIDAE.rang}/${CANIDAE.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // AC8 — sur fiche FAMILLE, le gate `minRang:'ordre'` masque `radarComparaison` : ni chip ni carte.
    await expect(chipset.getByText(RADAR_LABEL, { exact: true })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: RADAR_LABEL })).toHaveCount(0)
  })
})
