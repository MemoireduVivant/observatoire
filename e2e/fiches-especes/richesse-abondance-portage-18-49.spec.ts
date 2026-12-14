// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — portage de « Richesse vs Abondance » (`scatterRichesse`/`ScatterRichesseAbondance`) en
 * fiche taxon (story 18-49, AC7/AC9/AC10). Sans DB : `withFicheBypass` + mocks `page.route`.
 *
 * Verrouille le CONTRAT OBSERVABLE robuste du portage :
 *  - AC7 : gate de rang `minRang:'ordre'` — la visu est ÉNUMÉRABLE au chipset + RENDABLE sur une
 *    fiche de rang ≥ ordre (ici ORDRE Carnivora, ≥ 2 familles), et ABSENTE sur une fiche de rang
 *    FAMILLE (Canidae) où le nuage dégénère ;
 *  - AC9 : avec le cube `/structure` (`especes` ≥ 2 familles distinctes → gate cardinalité franchi),
 *    le nuage s'affiche (repli serveur verbatim — `especes` toujours fetché), PAS « Aucune donnée ».
 *
 * Le scatter sert le cube `/structure` (`especes`) VERBATIM à l'état non filtré, et re-dérive du
 * grain-ligne quand un filtre est posé. Le clic-point → grisage P6 + cross-filtre `taxo` (col
 * `famille`) est couvert par les tests UNITAIRES (`ScatterRichesseAbondancePresentation`
 * `onSelect`/`activeFamille` + `activeFamilleFromFilters` + binding `promotedSelect` + contrat
 * de parité G2) : cibler un clic sur un point SVG Nivo en headless est fragile, on ne le rejoue
 * pas ici (parité avec les specs `groupes`/`bumpFamilles` des cubes Nivo).
 *
 * @story 18-49-port-richesse-abondance-fiche-taxon
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @invariant data-testid="fiche-stats-toggle" (chipset) · titre carte = libellé territoire
 */
import { test, expect, type Page, type Route } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs, mockCubeStatutsSentinelle } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const CARNIVORA = FIXTURES_TAXONS_SUPRA.carnivora // ordre 186212 (rang ≥ ordre → gate passe)
const CANIDAE = FIXTURES_TAXONS_SUPRA.canidae // famille 186214 (gate minRang:'ordre' → masquée)

const SCATTER_LABEL = 'Richesse vs Abondance'

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

/** Cube `/structure` Carnivora : especes avec 2 familles distinctes → cardinalité famille ≥ 2 OK. */
const STRUCTURE_CARNIVORA = {
  especes: [
    { cd_ref: '1', nom_valide: 'Vulpes vulpes', nom_vern: null, group2_inpn: 'Mammifères', famille: 'Canidae', ordre: 'Carnivora', classe: 'Mammalia', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2022, nb_obs: 100 }] },
    { cd_ref: '2', nom_valide: 'Mustela nivalis', nom_vern: null, group2_inpn: 'Mammifères', famille: 'Mustelidae', ordre: 'Carnivora', classe: 'Mammalia', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2022, nb_obs: 60 }] },
  ],
  saisonnaliteGroupe: [
    { mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 160 },
  ],
}

/** Mocke la route lazy `/structure` (cube alimentant le repli verbatim du nuage). */
async function mockStructure(page: Page, rang: string, cdRef: number, payload: unknown): Promise<void> {
  await page.route((url) => samePath(url, `/api/taxons/${rang}/${cdRef}/structure`), (r: Route) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) }),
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

test.describe('18-49 — scatterRichesse porté en fiche taxon (gate de rang + cardinalité + rendu)', () => {
  test('ORDRE (Carnivora) : chip présent → toggle ON → le nuage se rend avec données (AC7/AC9)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, CARNIVORA.rang, CARNIVORA.cdRef, {
      stats: { nbObs: 160, nbEspeces: 2 },
      especes: [
        { cdRef: 1, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 100 },
        { cdRef: 2, nomValide: 'Mustela nivalis', group2: 'Mammifères', nbObs: 60 },
      ],
    })
    await mockStructure(page, CARNIVORA.rang, CARNIVORA.cdRef, STRUCTURE_CARNIVORA)
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    // Cube de statuts au-dessus du seuil de masse : compose la sentinelle attendue plus bas.
    await mockCubeStatutsSentinelle(page, CARNIVORA.rang, CARNIVORA.cdRef)
    if (!(await gotoOrSkip(page, `/taxon/${CARNIVORA.rang}/${CARNIVORA.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // ⚠️ Attendre la COMPOSITION FINALE (anti-saut C.4 : `ficheComposeStatsOrder` s'exécute une fois
    // TOUS les cubes arrivés). Toggler `scatterRichesse` (hors-défaut) AVANT cette compose ferait
    // « sauter » le toggle. Une carte statuts par défaut (`bumpStatutsLR`) sert de sentinelle.
    await expect(page.getByRole('heading', { name: 'Évolution des listes rouges' })).toBeVisible({ timeout: 15_000 })

    // AC7 — la visu est énumérable au chipset à rang ORDRE (gate `minRang:'ordre'` franchi).
    // `defaultVisible:false` ⇒ chip inactif « Afficher … ».
    const toggleOn = chipset.getByRole('button', { name: `Afficher ${SCATTER_LABEL}` })
    await expect(toggleOn).toBeVisible()

    // Toggle ON → la carte (titre = libellé territoire identique, parité Décision A) se rend.
    await toggleOn.click()
    const card = page.getByRole('heading', { name: SCATTER_LABEL })
    await expect(card).toBeVisible()

    // AC9 — cube `/structure` (especes ≥ 2 familles) ⇒ le nuage s'affiche (repli verbatim), PAS de
    // repli « Aucune donnée » DANS LA CARTE scatterRichesse (scopé au conteneur `fiche-chart-scatterRichesse`).
    const scatterChart = page.getByTestId('fiche-chart-scatterRichesse')
    await expect(scatterChart).toBeVisible()
    await expect(scatterChart.getByText('Aucune donnée disponible', { exact: true })).toHaveCount(0)
  })

  test('FAMILLE (Canidae) : visu ABSENTE du chipset ET de la grille (gate minRang:ordre, AC7)', async ({ page }) => {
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

    // AC7 — sur fiche FAMILLE, le gate `minRang:'ordre'` masque `scatterRichesse` : ni chip ni carte.
    await expect(chipset.getByText(SCATTER_LABEL, { exact: true })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: SCATTER_LABEL })).toHaveCount(0)
  })
})
