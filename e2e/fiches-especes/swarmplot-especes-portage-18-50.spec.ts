// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — portage de « Distribution individuelle espèces » (`swarmplotEspeces`/`SwarmplotEspeces`) en
 * fiche taxon (story 18-50, AC7/AC9/AC11). Sans DB : `withFicheBypass` + mocks `page.route`.
 *
 * Verrouille le CONTRAT OBSERVABLE robuste du portage (JUMEAU de `groupes`/18-47, gate group2) :
 *  - AC7 : gate de rang `minRang:'phylum'` — la visu est ÉNUMÉRABLE au chipset + RENDABLE sur une
 *    fiche de rang ≥ phylum (ici PHYLUM Chordata, ≥ 2 group2), et ABSENTE sur une fiche de rang
 *    CLASSE (Mammalia) où le gate de rang la masque ;
 *  - AC9 : avec le cube `/structure` (`saisonnaliteGroupe` ≥ 2 group2 distincts → gate cardinalité
 *    franchi), le swarm s'affiche (repli serveur verbatim via `especes`), PAS « Aucune donnée ».
 *
 * Le swarm sert le cube `/structure` (`especes`) VERBATIM à l'état non filtré (SANS borne année,
 * Décision I), et re-dérive du grain-ligne quand un filtre est posé. Le clic-point → grisage P6 +
 * cross-filtre `groupe` (chemin heavy `{dim:'group2'}`) est couvert par les tests UNITAIRES
 * (`SwarmplotEspecesPresentation` `onSelect`/`activeGroupe` + `activeGroupeFromFilters` + binding
 * `promotedSelect('swarmplotEspeces', true)` + contrat de parité G2) : cibler un clic sur un cercle
 * SVG Nivo en headless est fragile, on ne le rejoue pas ici (parité specs `groupes`/`scatterRichesse`).
 *
 * @story 18-50-port-swarmplot-especes-fiche-taxon
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @invariant data-testid="fiche-stats-toggle" (chipset) · titre carte = libellé territoire
 */
import { test, expect, type Page, type Route } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs, mockCubeStatutsSentinelle } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const CHORDATA = FIXTURES_TAXONS_SUPRA.chordata // phylum 185694 (rang ≥ phylum → gate passe)
const MAMMALIA = FIXTURES_TAXONS_SUPRA.mammalia // classe 186206 (gate minRang:'phylum' → masquée)

const SWARM_LABEL = 'Distribution individuelle espèces'

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

/** Cube `/structure` Chordata : especes avec 2 group2 distincts (saison aussi) → cardinalité group2 ≥ 2 OK. */
const STRUCTURE_CHORDATA = {
  especes: [
    { cd_ref: '1', nom_valide: 'Vulpes vulpes', nom_vern: null, group2_inpn: 'Mammifères', famille: 'Canidae', ordre: 'Carnivora', classe: 'Mammalia', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2022, nb_obs: 100 }] },
    { cd_ref: '2', nom_valide: 'Turdus merula', nom_vern: 'Merle noir', group2_inpn: 'Oiseaux', famille: 'Turdidae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2022, nb_obs: 60 }] },
  ],
  saisonnaliteGroupe: [
    { mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 100 },
    { mois_obs: 6, group2_inpn: 'Oiseaux', nb_obs: 60 },
  ],
}

/** Mocke la route lazy `/structure` (cube alimentant le repli verbatim du swarm). */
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

test.describe('18-50 — swarmplotEspeces porté en fiche taxon (gate de rang + cardinalité + rendu)', () => {
  test('PHYLUM (Chordata) : chip présent → toggle ON → le swarm se rend avec données (AC7/AC9)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, CHORDATA.rang, CHORDATA.cdRef, {
      stats: { nbObs: 160, nbEspeces: 2 },
      especes: [
        { cdRef: 1, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 100 },
        { cdRef: 2, nomValide: 'Turdus merula', group2: 'Oiseaux', nbObs: 60 },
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
    // TOUS les cubes arrivés). Toggler `swarmplotEspeces` (hors-défaut) AVANT cette compose ferait
    // « sauter » le toggle (leçon 18-47 note ④). Une carte statuts par défaut sert de sentinelle.
    await expect(page.getByRole('heading', { name: 'Évolution des listes rouges' })).toBeVisible({ timeout: 15_000 })

    // AC7 — la visu est énumérable au chipset à rang PHYLUM (gate `minRang:'phylum'` franchi).
    // `defaultVisible:false` ⇒ chip inactif « Afficher … ».
    const toggleOn = chipset.getByRole('button', { name: `Afficher ${SWARM_LABEL}` })
    await expect(toggleOn).toBeVisible()

    // Toggle ON → la carte (titre = libellé territoire identique, parité Décision A) se rend.
    await toggleOn.click()
    const card = page.getByRole('heading', { name: SWARM_LABEL })
    await expect(card).toBeVisible()

    // AC9 — cube `/structure` (especes ≥ 1 group2, saison ≥ 2 group2) ⇒ le swarm s'affiche (repli
    // verbatim), PAS de repli « Aucune donnée » DANS LA CARTE (scopé au conteneur fiche-chart-swarmplotEspeces).
    const swarmChart = page.getByTestId('fiche-chart-swarmplotEspeces')
    await expect(swarmChart).toBeVisible()
    await expect(swarmChart.getByText('Aucune donnée disponible', { exact: true })).toHaveCount(0)
  })

  test('CLASSE (Mammalia) : visu ABSENTE du chipset ET de la grille (gate minRang:phylum, AC7)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, MAMMALIA.rang, MAMMALIA.cdRef, {
      stats: { nbObs: 500, nbEspeces: 2 },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 350 },
        { cdRef: 60630, nomValide: 'Mustela nivalis', group2: 'Mammifères', nbObs: 150 },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${MAMMALIA.rang}/${MAMMALIA.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // AC7 — sur fiche CLASSE, le gate `minRang:'phylum'` masque `swarmplotEspeces` : ni chip ni carte.
    await expect(chipset.getByText(SWARM_LABEL, { exact: true })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: SWARM_LABEL })).toHaveCount(0)
  })
})
