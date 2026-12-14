// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — portage des « Groupes taxonomiques » (`groupes`/`GroupBubble`) en fiche taxon
 * (story 18-47, AC7/AC9/AC10). Sans DB : `withFicheBypass` + mocks `page.route`.
 *
 * Verrouille le CONTRAT OBSERVABLE robuste du portage :
 *  - AC7 : gate de rang `minRang:'phylum'` — la visu est ÉNUMÉRABLE au chipset + RENDABLE sur une
 *    fiche de rang ≥ phylum (ici PHYLUM Chordata), et ABSENTE sur une fiche de rang CLASSE (Mammalia) ;
 *  - AC9 : avec le cube `/structure` (`saisonnaliteGroupe` ≥ 2 group2 distincts), la bulle s'affiche
 *    (repli serveur verbatim — saisonnaliteGroupe toujours fetché, gate cardinalité franchi), PAS le
 *    repli « Aucune donnée ».
 *
 * La bulle sert le cube `/structure` (`saisonnaliteGroupe`) VERBATIM à l'état non filtré, et re-dérive
 * du grain-ligne quand un filtre est posé. Le clic-groupe → grisage P6 + cross-filtre `groupe` est
 * couvert par les tests UNITAIRES (`GroupBubblePresentation` `onSelect`/`activeGroupe` +
 * `activeGroupeFromFilters` + binding `promotedSelect`) : cibler un clic sur une bulle SVG Nivo en
 * headless est fragile, on ne le rejoue pas ici (parité avec les autres specs de cubes Nivo).
 *
 * @story 18-47-port-groupes-taxonomiques-fiche-taxon
 * @invariant data-testid="fiche-stats-toggle" (chipset) · titre carte = libellé territoire
 */
import { test, expect, type Page, type Route } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs, mockCubeStatutsSentinelle } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const CHORDATA = FIXTURES_TAXONS_SUPRA.chordata // phylum 185694 (rang ≥ phylum → gate passe)
const MAMMALIA = FIXTURES_TAXONS_SUPRA.mammalia // classe 186206 (gate minRang:'phylum' → masquée)

const GROUPES_LABEL = 'Groupes taxonomiques'

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

/** Cube `/structure` Chordata : saisonnaliteGroupe avec 2 group2 distincts → cardinalité ≥ 2 OK. */
const STRUCTURE_CHORDATA = {
  especes: [
    { cd_ref: '1', nom_valide: 'Columba palumbus', nom_vern: null, group2_inpn: 'Oiseaux', famille: 'Columbidae', ordre: 'Columbiformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2022, nb_obs: 100 }] },
    { cd_ref: '2', nom_valide: 'Vulpes vulpes', nom_vern: null, group2_inpn: 'Mammifères', famille: 'Canidae', ordre: 'Carnivora', classe: 'Mammalia', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2022, nb_obs: 60 }] },
  ],
  saisonnaliteGroupe: [
    { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 100 },
    { mois_obs: 6, group2_inpn: 'Mammifères', nb_obs: 60 },
  ],
}

/** Mocke la route lazy `/structure` (cube alimentant le repli verbatim de la bulle). */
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

test.describe('18-47 — groupes porté en fiche taxon (gate de rang + cardinalité + rendu)', () => {
  test('PHYLUM (Chordata) : chip présent → toggle ON → la bulle se rend avec données (AC7/AC9)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, CHORDATA.rang, CHORDATA.cdRef, {
      stats: { nbObs: 160, nbEspeces: 2 },
      especes: [
        { cdRef: 1, nomValide: 'Columba palumbus', group2: 'Oiseaux', nbObs: 100 },
        { cdRef: 2, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 60 },
      ],
    })
    await mockStructure(page, CHORDATA.rang, CHORDATA.cdRef, STRUCTURE_CHORDATA)
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    // Cube de statuts au-dessus du seuil de masse : compose la sentinelle attendue plus bas.
    await mockCubeStatutsSentinelle(page, CHORDATA.rang, CHORDATA.cdRef)
    if (!(await gotoOrSkip(page, `/taxon/${CHORDATA.rang}/${CHORDATA.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // ⚠️ Attendre que la COMPOSITION FINALE ait eu lieu (anti-saut C.4 : `ficheComposeStatsOrder`
    // s'exécute une fois TOUS les cubes arrivés — statuts en dernier). Toggler `groupes` (hors-défaut)
    // AVANT cette compose ferait réécrire `visibleStats` sans lui (le toggle « sauterait »). Une carte
    // statuts par défaut (`bumpStatutsLR`) sert de sentinelle : sa présence prouve la compose réglée.
    await expect(page.getByRole('heading', { name: 'Évolution des listes rouges' })).toBeVisible({ timeout: 15_000 })

    // AC7 — la visu est énumérable au chipset à rang PHYLUM (gate `minRang:'phylum'` franchi).
    // `defaultVisible:false` ⇒ chip inactif « Afficher … ».
    const toggleOn = chipset.getByRole('button', { name: `Afficher ${GROUPES_LABEL}` })
    await expect(toggleOn).toBeVisible()

    // Toggle ON → la carte (titre = libellé territoire identique, parité Décision A) se rend.
    await toggleOn.click()
    const card = page.getByRole('heading', { name: GROUPES_LABEL })
    await expect(card).toBeVisible()

    // AC9 — cube `/structure` (saisonnaliteGroupe ≥ 2 group2) ⇒ la bulle s'affiche (repli verbatim),
    // PAS de repli « Aucune donnée » DANS LA CARTE GROUPES (scopé au conteneur `fiche-chart-groupes`
    // — d'autres cartes par défaut peuvent légitimement être vides avec ce mock minimal).
    const groupesChart = page.getByTestId('fiche-chart-groupes')
    await expect(groupesChart).toBeVisible()
    await expect(groupesChart.getByText('Aucune donnée disponible', { exact: true })).toHaveCount(0)
  })

  test('CLASSE (Mammalia) : visu ABSENTE du chipset ET de la grille (gate minRang:phylum, AC7)', async ({ page }) => {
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

    // AC7 — sur fiche CLASSE, le gate `minRang:'phylum'` masque `groupes` : ni chip ni carte.
    await expect(chipset.getByText(GROUPES_LABEL, { exact: true })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: GROUPES_LABEL })).toHaveCount(0)
  })
})
