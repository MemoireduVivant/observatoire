// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — portage de « Top espèces » (`topEspeces`/`TopEspecesBar`) en fiche taxon (story 18-56,
 * AC6/AC8/AC10). Sans DB : `withFicheBypass` + mocks `page.route`.
 *
 * Verrouille le CONTRAT OBSERVABLE robuste du portage (NAVIGATION-only, précédent `fiche.especes`) :
 *  - AC6 : PAS de `minRang` — la visu est ÉNUMÉRABLE au chipset + RENDABLE sur une fiche de rang
 *    ORDRE (Carnivora, ≥ 2 espèces), où les jumeaux à `minRang:'ordre'` (scatterRichesse) seraient
 *    eux aussi visibles, mais surtout SANS aucune restriction de rang propre à topEspeces ;
 *  - AC8 : un taxon mono-spécifique (cube `/structure` à 1 `cd_ref`) ⇒ la carte est ABSENTE (gate de
 *    cardinalité espèce ≥ 2), pas une barre unique dégénérée.
 *
 * Le top sert le cube `/structure` (`especes`, AVEC borne année) VERBATIM à l'état non filtré, et se
 * re-dérive du grain-ligne quand un filtre est posé. La NAVIGATION du clic barre (→ `/espece/[cd_ref]`,
 * drilldown `na`, divergence assumée vs territoire) est verrouillée par le test UNITAIRE du binding
 * (`FicheTaxonCrossFilterBinding.test.tsx` : `router.push('/espece/60585?from=…')` + AUCUN store) ainsi
 * que le test de présentation (`onSelect` porte le `cdRef`) : cibler un clic sur un `<rect>` Nivo en
 * headless est fragile, on ne le rejoue pas ici (parité specs `swarmplotEspeces`/`scatterRichesse`).
 *
 * @story 18-56-port-top-especes-fiche-taxon
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @invariant data-testid="fiche-stats-toggle" (chipset) · titre carte = libellé territoire
 */
import { test, expect, type Page, type Route } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs, mockCubeStatutsSentinelle } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const CARNIVORA = FIXTURES_TAXONS_SUPRA.carnivora // ordre 186212 (PAS de minRang → visible)
const CANIDAE = FIXTURES_TAXONS_SUPRA.canidae // famille 186214 (cube mono-espèce → gate masque)

const TOP_LABEL = 'Top espèces'

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

/** Cube `/structure` Carnivora : 2 espèces distinctes → cardinalité espèce ≥ 2 OK. */
const STRUCTURE_CARNIVORA = {
  especes: [
    { cd_ref: '60585', nom_valide: 'Vulpes vulpes', nom_vern: 'Renard roux', group2_inpn: 'Mammifères', famille: 'Canidae', ordre: 'Carnivora', classe: 'Mammalia', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2022, nb_obs: 100 }] },
    { cd_ref: '60630', nom_valide: 'Mustela nivalis', nom_vern: 'Belette', group2_inpn: 'Mammifères', famille: 'Mustelidae', ordre: 'Carnivora', classe: 'Mammalia', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2022, nb_obs: 60 }] },
  ],
  saisonnaliteGroupe: [
    { mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 100 },
  ],
}

/** Cube `/structure` mono-espèce (1 cd_ref) → cardinalité espèce < 2 → topEspeces masqué. */
const STRUCTURE_MONO = {
  especes: [STRUCTURE_CARNIVORA.especes[0]],
  saisonnaliteGroupe: [{ mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 100 }],
}

/** Mocke la route lazy `/structure` (cube alimentant le repli verbatim + le gate cardinalité). */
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

test.describe('18-56 — topEspeces porté en fiche taxon (PAS de minRang + gate cardinalité espèce)', () => {
  test('ORDRE (Carnivora, ≥ 2 espèces) : chip présent → toggle ON → la carte se rend (AC6/AC8)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, CARNIVORA.rang, CARNIVORA.cdRef, {
      stats: { nbObs: 160, nbEspeces: 2 },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 100 },
        { cdRef: 60630, nomValide: 'Mustela nivalis', group2: 'Mammifères', nbObs: 60 },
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
    // TOUS les cubes arrivés). Toggler `topEspeces` (hors-défaut) AVANT cette compose ferait « sauter »
    // le toggle (leçon ④/18-47). Une carte statuts par défaut sert de sentinelle.
    await expect(page.getByRole('heading', { name: 'Évolution des listes rouges' })).toBeVisible({ timeout: 15_000 })

    // AC6 — la visu est énumérable au chipset à rang ORDRE (aucun minRang). `defaultVisible:false` en
    // fiche ⇒ chip inactif « Afficher … » (Décision D, anti-doublon avec la table fiche.especes).
    const toggleOn = chipset.getByRole('button', { name: `Afficher ${TOP_LABEL}` })
    await expect(toggleOn).toBeVisible()

    // Toggle ON → la carte (titre = libellé territoire identique, parité Décision A) se rend.
    await toggleOn.click()
    await expect(page.getByRole('heading', { name: TOP_LABEL })).toBeVisible()

    // AC8 — cube `/structure` à 2 espèces ⇒ la carte s'affiche (repli verbatim), PAS « Aucune donnée »
    // DANS LA CARTE (scopé au conteneur fiche-chart-topEspeces).
    const topChart = page.getByTestId('fiche-chart-topEspeces')
    await expect(topChart).toBeVisible()
    await expect(topChart.getByText('Aucune donnée disponible pour ce classement', { exact: true })).toHaveCount(0)
  })

  test('taxon MONO-SPÉCIFIQUE (cube 1 cd_ref) : visu ABSENTE de la grille, même cochée au chipset (gate cardinalité, AC8)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, CANIDAE.rang, CANIDAE.cdRef, {
      stats: { nbObs: 100, nbEspeces: 1 },
      especes: [{ cdRef: 60585, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 100 }],
    })
    await mockStructure(page, CANIDAE.rang, CANIDAE.cdRef, STRUCTURE_MONO)
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${CANIDAE.rang}/${CANIDAE.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // AC8 — cube mono-espèce ⇒ le gate de cardinalité espèce ≥ 2 masque `topEspeces` à la GRILLE
    // (ABSENCE pure, pas de barre unique dégénérée).
    //
    // ⚠️ « ni chip » ne tenait pas : les portes de cardinalité sont des masquages CÔTÉ DONNÉES, la
    // visu reste énumérable au chipset (invariant 18-6, rappelé par 18-17 au-dessus de
    // `gatedOutStatKeys` dans `FicheTaxonCrossFilterBinding.tsx`) ; la porte runtime 18-56 ne
    // filtre que l'ordre consommé par la grille. Réaligné le 2026-10-05 (backlog-e2e-reprise-2-fiches),
    // avec une preuve plus forte qu'avant : même COCHÉE, la carte ne se rend pas.
    await expect(page.getByRole('heading', { name: TOP_LABEL })).toHaveCount(0)
    const toggleOn = chipset.getByRole('button', { name: `Afficher ${TOP_LABEL}` })
    await expect(toggleOn).toBeVisible()
    await toggleOn.click()
    await expect(chipset.getByRole('button', { name: `Retirer ${TOP_LABEL}` })).toBeVisible()
    // Laisser le rendu asynchrone s'achever avant de conclure à l'absence.
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('heading', { name: TOP_LABEL })).toHaveCount(0)
  })
})
