// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — VENTILATION par groupe de « Observations par année » (story 18-67, AC1/AC2/AC8).
 * Sans DB : bypass HMAC `obs_e2e_bypass` (`withFicheBypass`) + mocks `page.route`.
 *
 * Verrouille le CONTRAT OBSERVABLE du portage :
 *  - AC1/AC2 (TAXON) : sur une fiche CLASSE (Mammalia) avec matière grain-ligne à ≥2 ORDRES, le graphe
 *    « Observations par année » est rendu en BARRES EMPILÉES par le niveau d'empilement courant = le
 *    `floor` du moteur de drill (18-63) qui SAUTE group2 ⇒ empile par ORDRE. La LÉGENDE (clés = noms
 *    d'ordres, rendus en `<text>` SVG par la couche `legends` de Nivo) liste les 2 ordres ⇒ ventilé.
 *  - AC8 (ESPÈCE) : la fiche espèce garde « Observations par année » en MONO-SÉRIE — aucune
 *    ventilation (binding espèce INCHANGÉ par 18-67), et aucune légende (série seule inerte,
 *    backlog-mobile-3 `ec1ba84c`).
 *
 * Les mécaniques de clic (barre → année LIGHT ; légende → drill HEAVY) et l'invariant de PARITÉ TOTALE
 * (Σ segments empilés = total mono-série, AC5) sont couverts par les tests UNITAIRES (sélecteur
 * `annuelGroupeFromRows` Σ ≡ `annuelFromRows` ; `chartSelectionToFicheFilterEvent` group2/ordre/famille ;
 * `ObservationsAnnuellesBarPresentation` `onSelect`/`legendDim`) : cibler un clic sur une légende SVG Nivo
 * en headless est fragile, on ne le rejoue pas ici (parité avec evolution-groupes 18-53 / groupes 18-47).
 *
 * @story 18-67-ventilation-observations-annuelles-groupe-fiche-taxon
 * @invariant data-testid="fiche-chart-observationsAnnuelles" + clés de légende = niveau d'empilement courant
 */
import { test, expect, type Page, type Route } from '@playwright/test'
import {
  FIXTURES_TAXONS_SUPRA,
  FIXTURES_ESPECES,
  withFicheBypass,
  mockTaxonClientAPIs,
  mockEspeceClientAPIs,
} from './fixtures'
import {
  mockFicheTerritoires,
  mockFicheObsFiltrables,
  TERRITOIRES_CROSS,
  type ObsFiltrableRowFixture,
} from './ficheFiltresFixtures'

const MAMMALIA = FIXTURES_TAXONS_SUPRA.mammalia // CLASSE (cd_ref 186206) → floor du drill = ORDRE (saute group2)
const OBS_ANNUELLES_LABEL = 'Observations par année'
const RICHESSE_ANNUELLE_LABEL = 'Richesse par année'
const FICHE_OBSERVATIONS_KEY = 'Observations' // clé mono-série (repli taxon ; sans légende sur l'espèce depuis ec1ba84c)
const FICHE_RICHESSE_KEY = 'Espèces' // clé mono-série richesse (repli taxon)

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

/**
 * Grain-ligne Mammalia à DEUX ORDRES (Carnivora + Rodentia) × DEUX années (2021/2022). Empilé par ORDRE
 * (floor d'une fiche classe). Totaux par année : 2021 = 100+40 = 140 ; 2022 = 60+80 = 140.
 */
function obsRow(
  cd_ref: string, nom_valide: string, ordre: string, famille: string,
  an_obs: number, mois_obs: number, nb_obs: number,
): ObsFiltrableRowFixture {
  return {
    type_territoire: 'com', code_zone: '80021', nom_zone: 'Saint-Valery-sur-Somme',
    an_obs, mois_obs, cd_ref, nom_valide, nom_vern: null,
    group1_inpn: 'Mammifères', group2_inpn: 'Mammifères',
    ordre, famille, classe: 'Mammalia', phylum: 'Chordata', regne: 'Animalia', nb_obs,
  }
}

const GRAIN_MAMMALIA: {
  rows: ObsFiltrableRowFixture[]
  statutsParEspece: Record<string, { lrCode: string | null; protege: boolean; znieff: boolean }>
} = {
  rows: [
    obsRow('60585', 'Vulpes vulpes', 'Carnivora', 'Canidae', 2021, 5, 100),
    obsRow('60585', 'Vulpes vulpes', 'Carnivora', 'Canidae', 2022, 6, 60),
    obsRow('61057', 'Sciurus vulgaris', 'Rodentia', 'Sciuridae', 2021, 5, 40),
    obsRow('61057', 'Sciurus vulgaris', 'Rodentia', 'Sciuridae', 2022, 6, 80),
  ],
  statutsParEspece: {
    '60585': { lrCode: 'LC', protege: false, znieff: false },
    '61057': { lrCode: 'LC', protege: false, znieff: false },
  },
}

/** Mocke les cubes lazy taxon (structure/statuts/journalier) vides — la ventilation lit le GRAIN, pas les cubes. */
async function mockTaxonCubesEmpty(page: Page, rang: string, cdRef: number): Promise<void> {
  const base = `/api/taxons/${rang}/${cdRef}`
  const fulfill = (body: unknown) => (r: Route) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  await page.route((url) => samePath(url, `${base}/statuts`), fulfill({ especes: [] }))
  await page.route((url) => samePath(url, `${base}/structure`), fulfill({ especes: [], saisonnaliteGroupe: [] }))
  await page.route((url) => samePath(url, `${base}/journalier`), fulfill({ journalier: [] }))
}

/** Textes des `<text>` SVG d'un graphe annuel ciblé (ticks + valeurs + clés de légende). */
async function chartSvgTexts(page: Page, statKey: string): Promise<string[]> {
  const container = page.getByTestId(`fiche-chart-${statKey}`).first()
  await expect(container).toBeVisible({ timeout: 15_000 })
  // `allTextContents` (PAS `allInnerTexts` : `innerText` est undefined sur les `<text>` SVG).
  return container.locator('svg text').allTextContents()
}

/** Raccourci historique 18-67 — graphe « Observations par année ». */
const annuelSvgTexts = (page: Page) => chartSvgTexts(page, 'observationsAnnuelles')

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('18-67 — ventilation par groupe de « Observations par année »', () => {
  test('TAXON CLASSE (Mammalia) : barres EMPILÉES par ordre + légende ≥ 2 entrées (AC1/AC2)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, MAMMALIA.rang, MAMMALIA.cdRef, {
      stats: { nbObs: 280, nbEspeces: 2, annuel: [{ an_obs: 2021, nb_obs: 140, nb_especes: 2 }, { an_obs: 2022, nb_obs: 140, nb_especes: 2 }] },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 160 },
        { cdRef: 61057, nomValide: 'Sciurus vulgaris', group2: 'Mammifères', nbObs: 120 },
      ],
    })
    await mockTaxonCubesEmpty(page, MAMMALIA.rang, MAMMALIA.cdRef)
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    await mockFicheObsFiltrables(page, GRAIN_MAMMALIA)
    if (!(await gotoOrSkip(page, `/taxon/${MAMMALIA.rang}/${MAMMALIA.cdRef}`))) return

    // La carte annuelle est seedée VISIBLE par défaut (registry order 30) — pas de toggle nécessaire.
    await expect(page.getByRole('heading', { name: OBS_ANNUELLES_LABEL })).toBeVisible({ timeout: 15_000 })

    const texts = await annuelSvgTexts(page)
    // AC1/AC2 — empilé par ORDRE (floor saute group2) : la légende liste les 2 ordres.
    expect(texts, 'légende doit porter l\'ordre Carnivora').toContain('Carnivora')
    expect(texts, 'légende doit porter l\'ordre Rodentia').toContain('Rodentia')
    // Ventilé ⇒ PAS la clé mono-série « Observations » (≠ le libellé d'axe « Nombre d'observations »).
    expect(texts, 'aucune clé mono-série en mode ventilé').not.toContain(FICHE_OBSERVATIONS_KEY)
    // Axe X = années bornées (cold-start « Depuis 2000 » ⇒ 2021/2022 conservées).
    expect(texts).toContain('2021')
    expect(texts).toContain('2022')
  })

  test('ESPÈCE : « Observations par année » reste en MONO-SÉRIE (AC8)', async ({ page }) => {
    const ESP = FIXTURES_ESPECES.vulpesVulpes
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 1200 }, espece: ESP })
    // Surcharge `/stats` espèce avec un payload PORTANT `annuel` (LIFO Playwright) — sinon NoData.
    await page.route((url) => samePath(url, `/api/especes/${ESP.cdRef}/stats`), (r: Route) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          kpi: { nb_obs: 1200, nb_communes: 42, an_min: 2021, an_max: 2022 },
          pheno: Array.from({ length: 12 }, (_, i) => ({ mois_obs: i + 1, nb_obs: (i + 1) * 10 })),
          annuel: [{ an_obs: 2021, nb_obs: 140 }, { an_obs: 2022, nb_obs: 160 }],
          topTerritoires: { type: 'com', items: [{ code_zone: '80021', nom_zone: 'Saint-Valery', nb_obs: 320 }] },
        }),
      }),
    )
    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    // Sur ESPÈCE, `observationsAnnuelles` est OPT-IN (absent de FICHE_DEFAULT_VISIBLE.espece) → on l'active
    // depuis le chipset. Sentinelle de compose finale : la phéno (défaut-visible espèce) est rendue.
    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('heading', { name: 'Phénologie', exact: true })).toBeVisible({ timeout: 15_000 })
    await chipset.getByRole('button', { name: `Afficher ${OBS_ANNUELLES_LABEL}` }).click()
    await expect(page.getByRole('heading', { name: OBS_ANNUELLES_LABEL })).toBeVisible({ timeout: 15_000 })

    const texts = await annuelSvgTexts(page)
    // AC8 — mono-série : AUCUN nom d'ordre (pas de ventilation). La clé unique « Observations »
    // n'est plus rendue depuis `ec1ba84c` (backlog-mobile-3, D1) : une série seule et inerte
    // n'a plus de légende, et la marge qu'elle réservait part avec elle. Son absence est donc
    // aussi la signature de la mono-série.
    expect(texts, 'mono-série inerte : aucune légende').not.toContain(FICHE_OBSERVATIONS_KEY)
    expect(texts, 'espèce : jamais de ventilation par ordre').not.toContain('Carnivora')
    expect(texts).toContain('2021')
    expect(texts).toContain('2022')
  })
})

test.describe('18-68 — ventilation par groupe de « Richesse par année » (COUNT DISTINCT, jumelle 18-67)', () => {
  test('TAXON CLASSE (Mammalia) : richesse EMPILÉE par ordre + légende ≥ 2 entrées (AC1/AC4)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, MAMMALIA.rang, MAMMALIA.cdRef, {
      stats: { nbObs: 280, nbEspeces: 2, annuel: [{ an_obs: 2021, nb_obs: 140, nb_especes: 2 }, { an_obs: 2022, nb_obs: 140, nb_especes: 2 }] },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 160 },
        { cdRef: 61057, nomValide: 'Sciurus vulgaris', group2: 'Mammifères', nbObs: 120 },
      ],
    })
    await mockTaxonCubesEmpty(page, MAMMALIA.rang, MAMMALIA.cdRef)
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    await mockFicheObsFiltrables(page, GRAIN_MAMMALIA)
    if (!(await gotoOrSkip(page, `/taxon/${MAMMALIA.rang}/${MAMMALIA.cdRef}`))) return

    // `richesseAnnuelle` est seedée VISIBLE par défaut sur taxon (registry order 34, FICHE_DEFAULT_VISIBLE).
    await expect(page.getByRole('heading', { name: RICHESSE_ANNUELLE_LABEL })).toBeVisible({ timeout: 15_000 })

    const texts = await chartSvgTexts(page, 'richesseAnnuelle')
    // AC1/AC4 — empilé par ORDRE (floor saute group2) : COUNT DISTINCT cd_ref ⇒ chaque ordre = 1 esp/an.
    expect(texts, 'légende doit porter l\'ordre Carnivora').toContain('Carnivora')
    expect(texts, 'légende doit porter l\'ordre Rodentia').toContain('Rodentia')
    // Ventilé ⇒ PAS la clé mono-série « Espèces » (≠ le libellé d'axe « Nombre d'espèces »).
    expect(texts, 'aucune clé mono-série en mode ventilé').not.toContain(FICHE_RICHESSE_KEY)
    expect(texts).toContain('2021')
    expect(texts).toContain('2022')
  })
})
