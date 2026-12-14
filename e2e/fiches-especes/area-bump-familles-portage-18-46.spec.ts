// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — portage de l'« Évolution des 10 familles les plus observées » (`areaBumpFamilles`,
 * streamgraph VOLUME) en fiche taxon (story 18-46, AC7/AC9/AC10). Sans DB : `withFicheBypass` +
 * mocks `page.route`. Miroir de `bump-familles-portage-18-45.spec.ts` (jumeau rang `bumpFamilles`).
 *
 * Verrouille le CONTRAT OBSERVABLE robuste du portage :
 *  - AC7 : gate de rang `minRang:'ordre'` — la visu est ÉNUMÉRABLE au chipset + RENDABLE sur une
 *    fiche de rang ≥ ordre (ici CLASSE Aves), et ABSENTE sur une fiche de rang FAMILLE (Canidae) ;
 *  - AC9 : avec le cube `/structure` (≥ 2 familles × ≥ 3 années), le streamgraph s'affiche (repli
 *    serveur verbatim — toujours fetché, même en dégradé volume — pas le repli « Données insuffisantes »).
 *
 * Le streamgraph sert le cube `/structure` VERBATIM à l'état non filtré (patron sunburst/treemap),
 * et re-dérive du grain-ligne quand un filtre est posé. Le clic-ruban → grisage P6 + cross-filtre
 * `taxo` est couvert par les tests UNITAIRES (`AreaBumpFamillesPresentation` `onSelect`/`activeFamille`
 * + `activeFamilleFromFilters` + binding `promotedSelect`) : cibler un clic sur un ruban SVG Nivo
 * en headless est fragile, on ne le rejoue pas ici (parité avec les autres specs de cubes Nivo).
 *
 * @story 18-46-port-area-bump-familles-fiche-taxon
 * @invariant data-testid="fiche-stats-toggle" (chipset) · titre carte = libellé territoire
 */
import { test, expect, type Page, type Route } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const AVES = FIXTURES_TAXONS_SUPRA.aves // classe 185961 (rang ≥ ordre → gate passe)
const CANIDAE = FIXTURES_TAXONS_SUPRA.canidae // famille 186214 (gate minRang:'ordre' → masquée)

const AREA_BUMP_LABEL = 'Évolution des 10 familles les plus observées'

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

/** Cube `/structure` Aves : 2 familles (Columbidae, Corvidae) sur 3 années → le streamgraph s'affiche. */
function structEspece(cd_ref: string, nom: string, famille: string, annees: [number, number][]) {
  return {
    cd_ref, nom_valide: nom, nom_vern: null, group2_inpn: 'Oiseaux',
    famille, ordre: 'Columbiformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia',
    annees: annees.map(([an_obs, nb_obs]) => ({ an_obs, nb_obs })),
  }
}
const STRUCTURE_AVES = {
  especes: [
    structEspece('1', 'Columba palumbus', 'Columbidae', [[2021, 100], [2022, 90], [2023, 80]]),
    structEspece('2', 'Corvus corone', 'Corvidae', [[2021, 40], [2022, 70], [2023, 95]]),
  ],
  saisonnaliteGroupe: [],
}

/** Mocke la route lazy `/structure` (cube alimentant le repli verbatim du streamgraph). */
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

test.describe('18-46 — areaBumpFamilles porté en fiche taxon (gate de rang + rendu)', () => {
  test('CLASSE (Aves) : chip présent → toggle ON → la carte se rend avec données (AC7/AC9)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, AVES.rang, AVES.cdRef, {
      stats: { nbObs: 475, nbEspeces: 2 },
      especes: [
        { cdRef: 1, nomValide: 'Columba palumbus', group2: 'Oiseaux', nbObs: 270 },
        { cdRef: 2, nomValide: 'Corvus corone', group2: 'Oiseaux', nbObs: 205 },
      ],
    })
    await mockStructure(page, AVES.rang, AVES.cdRef, STRUCTURE_AVES)
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${AVES.rang}/${AVES.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // AC7 — la visu est énumérable au chipset à rang CLASSE (gate `minRang:'ordre'` franchi).
    // `defaultVisible:false` ⇒ chip inactif « Afficher … ».
    const toggleOn = chipset.getByRole('button', { name: `Afficher ${AREA_BUMP_LABEL}` })
    await expect(toggleOn).toBeVisible()

    // Toggle ON → la carte (titre = libellé territoire identique, parité Décision A) se rend.
    await toggleOn.click()
    const card = page.getByRole('heading', { name: AREA_BUMP_LABEL })
    await expect(card).toBeVisible()

    // AC9 — cube `/structure` ≥ 2 familles × 3 années ⇒ la carte affiche l'évolution (repli
    // verbatim), PAS de repli « Données insuffisantes » ni « Aucune donnée ».
    // ⚠️ Scopé au conteneur de LA carte (patron de 18-53, `5e6cc15b`) : la « Richesse par année »,
    // affichée par défaut sur la fiche taxon et nourrie d'un `annuel` vide par ce mock, rend
    // légitimement « Aucune donnée disponible ». Lue sur toute la page, l'assertion rougissait sur
    // une autre carte que celle qu'elle prouve (backlog-e2e-reprise-2-fiches, 2026-10-05).
    const carte = page.getByTestId('fiche-chart-areaBumpFamilles')
    await expect(carte).toBeVisible()
    await expect(carte.getByText('Données insuffisantes pour afficher', { exact: false })).toHaveCount(0)
    await expect(carte.getByText('Aucune donnée', { exact: false })).toHaveCount(0)
  })

  test('FAMILLE (Canidae) : visu ABSENTE du chipset ET de la grille (gate minRang:ordre, AC7)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, CANIDAE.rang, CANIDAE.cdRef, {
      stats: { nbObs: 500, nbEspeces: 2 },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 350 },
        { cdRef: 60577, nomValide: 'Canis lupus', group2: 'Mammifères', nbObs: 150 },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${CANIDAE.rang}/${CANIDAE.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // AC7 — sur fiche FAMILLE, l'évolution des familles dégénère → gate `minRang:'ordre'` :
    // ni chip (actif ou inactif) ni carte.
    await expect(chipset.getByText(AREA_BUMP_LABEL, { exact: true })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: AREA_BUMP_LABEL })).toHaveCount(0)
  })
})
