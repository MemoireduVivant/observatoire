// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — portage de la « Répartition groupes » (`pieGroupes`/`PieGroupes`) en fiche taxon
 * (story 18-55, AC7/AC9/AC11). Sans DB : `withFicheBypass` + mocks `page.route`.
 *
 * JUMEAU quasi-clone de `groupes-portage-18-47.spec.ts` : MÊME axe `group2_inpn`, MÊME cube
 * `/structure` (`saisonnaliteGroupe`), MÊMES gates (rang `minRang:'phylum'` + cardinalité). Delta :
 * forme camembert (`fiche-chart-pieGroupes`) + libellé « Répartition groupes ».
 *
 * Verrouille le CONTRAT OBSERVABLE robuste du portage :
 *  - AC7 : gate de rang `minRang:'phylum'` — la visu est ÉNUMÉRABLE au chipset + RENDABLE sur une
 *    fiche de rang ≥ phylum (PHYLUM Chordata), et ABSENTE sur une fiche de rang CLASSE (Mammalia) ;
 *  - AC9 : avec le cube `/structure` (`saisonnaliteGroupe` ≥ 2 group2 distincts), le camembert s'affiche
 *    (repli serveur verbatim — gate cardinalité franchi), PAS le repli « Aucune donnée ».
 *
 * Le clic-secteur → grisage P6 + cross-filtre `groupe` est couvert par les tests UNITAIRES
 * (`PieGroupesPresentation` `onSelect`/`activeGroupe` + `activeGroupeFromFilters` + binding
 * `promotedSelect`) : cibler un clic sur un arc SVG Nivo en headless est fragile, on ne le rejoue
 * pas ici (parité avec les autres specs de cubes Nivo, dont 18-47).
 *
 * @story 18-55-port-pie-groupes-fiche-taxon
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @invariant data-testid="fiche-stats-toggle" (chipset) · titre carte = libellé territoire
 */
import { test, expect, type Page, type Route } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs, mockCubeStatutsSentinelle } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const CHORDATA = FIXTURES_TAXONS_SUPRA.chordata // phylum 185694 (rang ≥ phylum → gate passe)
const MAMMALIA = FIXTURES_TAXONS_SUPRA.mammalia // classe 186206 (gate minRang:'phylum' → masquée)

const PIE_LABEL = 'Répartition groupes'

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

/** Mocke la route lazy `/structure` (cube alimentant le repli verbatim du camembert). */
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

test.describe('18-55 — pieGroupes porté en fiche taxon (gate de rang + cardinalité + rendu)', () => {
  test('PHYLUM (Chordata) : chip présent → toggle ON → le camembert se rend avec données (AC7/AC9)', async ({ page }) => {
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
    // s'exécute une fois TOUS les cubes arrivés — statuts en dernier). Toggler `pieGroupes` (hors-défaut)
    // AVANT cette compose ferait réécrire `visibleStats` sans lui (le toggle « sauterait »). Une carte
    // statuts par défaut (`bumpStatutsLR`) sert de sentinelle : sa présence prouve la compose réglée.
    await expect(page.getByRole('heading', { name: 'Évolution des listes rouges' })).toBeVisible({ timeout: 15_000 })

    // AC7 — la visu est énumérable au chipset à rang PHYLUM (gate `minRang:'phylum'` franchi).
    // `defaultVisible:false` ⇒ chip inactif « Afficher … ».
    const toggleOn = chipset.getByRole('button', { name: `Afficher ${PIE_LABEL}` })
    await expect(toggleOn).toBeVisible()

    // Toggle ON → la carte (titre = libellé territoire identique, parité Décision A) se rend.
    await toggleOn.click()
    const card = page.getByRole('heading', { name: PIE_LABEL })
    await expect(card).toBeVisible()

    // AC9 — cube `/structure` (saisonnaliteGroupe ≥ 2 group2) ⇒ le camembert s'affiche (repli verbatim),
    // PAS de repli « Aucune donnée » DANS LA CARTE pieGroupes (scopé au conteneur `fiche-chart-pieGroupes`
    // — d'autres cartes par défaut peuvent légitimement être vides avec ce mock minimal).
    const pieChart = page.getByTestId('fiche-chart-pieGroupes')
    await expect(pieChart).toBeVisible()
    await expect(pieChart.getByText('Aucune donnée disponible', { exact: true })).toHaveCount(0)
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

    // AC7 — sur fiche CLASSE, le gate `minRang:'phylum'` masque `pieGroupes` : ni chip ni carte.
    await expect(chipset.getByText(PIE_LABEL, { exact: true })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: PIE_LABEL })).toHaveCount(0)
  })
})
