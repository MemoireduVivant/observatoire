// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — portage de « Évolution des groupes » (`evolutionGroupes`/`GroupsEvolutionStream`) en fiche
 * taxon (story 18-53, AC8/AC10/AC12). Sans DB : `withFicheBypass` + mocks `page.route`.
 *
 * Verrouille le CONTRAT OBSERVABLE robuste du portage :
 *  - AC8 : gate de rang `minRang:'phylum'` — la visu est ÉNUMÉRABLE au chipset + RENDABLE sur une
 *    fiche de rang ≥ phylum (ici PHYLUM Chordata), et ABSENTE sur une fiche de rang CLASSE (Mammalia) ;
 *  - AC10 : avec le cube `/structure` (`saisonnaliteGroupe` ≥ 2 group2 distincts ⇒ cardinalité OK,
 *    `especes` multi-group2 multi-année), le stream s'affiche (repli cube `especes` verbatim AVEC axe
 *    année — toujours fetché), PAS le repli « Aucune donnée ».
 *
 * Le stream sert le cube `/structure` (`especes` → `evolutionGroupesFromStructure`) VERBATIM à l'état
 * non filtré, et re-dérive du grain-ligne quand un filtre est posé. Les DEUX gestes (clic LÉGENDE →
 * grisage P6 + cross-filtre `groupe` ; clic GRAPHIQUE → surlignage `anneeSelect`) sont couverts par
 * les tests UNITAIRES (`GroupsEvolutionStreamPresentation` `onSelectGroupe`/`onSelectYear`/`activeGroupe`/
 * `highlightedYears` + `activeGroupeFromFilters` + binding `promotedSelect`) : cibler un clic sur un
 * stream/une légende SVG Nivo en headless est fragile, on ne le rejoue pas ici (parité avec les autres
 * specs de cubes Nivo — groupes 18-47, swarmplot 18-50, chord 18-52).
 *
 * @story 18-53-port-evolution-groupes-fiche-taxon
 * @invariant data-testid="fiche-stats-toggle" (chipset) · titre carte = libellé territoire
 */
import { test, expect, type Page, type Route } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs, mockCubeStatutsSentinelle } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const CHORDATA = FIXTURES_TAXONS_SUPRA.chordata // phylum 185694 (rang ≥ phylum → gate passe)
const MAMMALIA = FIXTURES_TAXONS_SUPRA.mammalia // classe 186206 (gate minRang:'phylum' → masquée)

const EVOLUTION_LABEL = 'Évolution des groupes'

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

/** Cube `/structure` Chordata : 2 group2 distincts × 2 années → cardinalité ≥ 2 OK + axe année. */
const STRUCTURE_CHORDATA = {
  especes: [
    { cd_ref: '1', nom_valide: 'Columba palumbus', nom_vern: null, group2_inpn: 'Oiseaux', famille: 'Columbidae', ordre: 'Columbiformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2021, nb_obs: 80 }, { an_obs: 2022, nb_obs: 100 }] },
    { cd_ref: '2', nom_valide: 'Vulpes vulpes', nom_vern: null, group2_inpn: 'Mammifères', famille: 'Canidae', ordre: 'Carnivora', classe: 'Mammalia', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2021, nb_obs: 40 }, { an_obs: 2022, nb_obs: 60 }] },
  ],
  saisonnaliteGroupe: [
    { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 180 },
    { mois_obs: 6, group2_inpn: 'Mammifères', nb_obs: 100 },
  ],
}

/** Mocke la route lazy `/structure` (cube alimentant le repli verbatim du stream). */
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

test.describe('18-53 — evolutionGroupes porté en fiche taxon (gate de rang + cardinalité + rendu)', () => {
  test('PHYLUM (Chordata) : chip présent → toggle ON → le stream se rend avec données (AC8/AC10)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, CHORDATA.rang, CHORDATA.cdRef, {
      stats: { nbObs: 280, nbEspeces: 2 },
      especes: [
        { cdRef: 1, nomValide: 'Columba palumbus', group2: 'Oiseaux', nbObs: 180 },
        { cdRef: 2, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 100 },
      ],
    })
    await mockStructure(page, CHORDATA.rang, CHORDATA.cdRef, STRUCTURE_CHORDATA)
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    // Cube de statuts au-dessus du seuil de masse : compose la sentinelle attendue plus bas.
    await mockCubeStatutsSentinelle(page, CHORDATA.rang, CHORDATA.cdRef)
    if (!(await gotoOrSkip(page, `/taxon/${CHORDATA.rang}/${CHORDATA.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // ⚠️ Attendre la COMPOSITION FINALE (anti-saut C.4 : `ficheComposeStatsOrder` s'exécute une fois
    // TOUS les cubes arrivés — statuts en dernier). Toggler `evolutionGroupes` (hors-défaut, `defaultVisible:false`)
    // AVANT cette compose ferait « sauter » le toggle. Sentinelle : la carte statuts par défaut visible.
    await expect(page.getByRole('heading', { name: 'Évolution des listes rouges' })).toBeVisible({ timeout: 15_000 })

    // AC8 — la visu est énumérable au chipset à rang PHYLUM (gate `minRang:'phylum'` franchi).
    // `defaultVisible:false` ⇒ chip inactif « Afficher … ».
    const toggleOn = chipset.getByRole('button', { name: `Afficher ${EVOLUTION_LABEL}` })
    await expect(toggleOn).toBeVisible()

    // Toggle ON → la carte (titre = libellé territoire identique, parité Décision A) se rend.
    await toggleOn.click()
    const card = page.getByRole('heading', { name: EVOLUTION_LABEL })
    await expect(card).toBeVisible()

    // AC10 — cube `/structure` (especes 2 group2 × 2 années) ⇒ le stream s'affiche (repli verbatim),
    // PAS de repli « Aucune donnée » DANS LA CARTE evolutionGroupes (scopé au conteneur
    // `fiche-chart-evolutionGroupes` — d'autres cartes par défaut peuvent légitimement être vides).
    const streamChart = page.getByTestId('fiche-chart-evolutionGroupes')
    await expect(streamChart).toBeVisible()
    await expect(streamChart.getByText('Aucune donnée', { exact: false })).toHaveCount(0)
  })

  test('CLASSE (Mammalia) : visu ABSENTE du chipset ET de la grille (gate minRang:phylum, AC8)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, MAMMALIA.rang, MAMMALIA.cdRef, {
      stats: { nbObs: 500, nbEspeces: 2 },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 350 },
        { cdRef: 60630, nomValide: 'Mustela', group2: 'Mammifères', nbObs: 150 },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${MAMMALIA.rang}/${MAMMALIA.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // AC8 — sur fiche CLASSE, le gate `minRang:'phylum'` masque `evolutionGroupes` : ni chip ni carte.
    await expect(chipset.getByText(EVOLUTION_LABEL, { exact: true })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: EVOLUTION_LABEL })).toHaveCount(0)
  })
})
