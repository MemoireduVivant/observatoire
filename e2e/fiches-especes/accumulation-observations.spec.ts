// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — la courbe d'ACCUMULATION D'OBSERVATIONS (visu fiche-native opt-in) est rendue et NON
 * effondrée une fois activée depuis le chipset (story prep-postepic16-9, T6 / P8.responsive).
 *
 * @story prep-postepic16-9
 * @depends-on src/components/dashboards/presentation/AccumulationCurvePresentation.tsx
 *             src/components/fiche-taxon/FicheCrossFilterBinding.tsx (case fiche.accumulationObs)
 * @invariant data-testid="fiche-chart-fiche.accumulationObs" + boundingBox height>0 ET width>0
 *
 * `fiche.accumulationObs` est OPT-IN (defaultVisible:false) → on la pilote via le chipset
 * (chip « Afficher Accumulation d'observations »). Le `height>0` seul ne prouve pas le
 * cross-filtre (un chart débranché a aussi une hauteur) : la PREUVE de re-dérivation est
 * l'unitaire vitest (`FicheAccumulationObs.interaction.test.tsx`, store seedé) — sous bypass
 * E2E les `rows` reviennent `[]` (artefact connu prep-postepic16-1). L'E2E ne prouve donc que
 * rendu + cliquabilité, sur 2 viewports (clause P8.responsive).
 *
 * Servi SANS DB : bypass HMAC `obs_e2e_bypass` (`withFicheBypass`) + mocks `page.route`.
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_ESPECES, withFicheBypass, mockEspeceClientAPIs } from './fixtures'

/** Seuil : largement au-dessus de 0 (collapse) et sous la plus petite hauteur promue (360). */
const MIN_HEIGHT = 100

/** Viewports de la clause P8.responsive : desktop large + mobile. */
const VIEWPORTS = [
  { name: 'lg', width: 1280, height: 900 },
  { name: 'mobile', width: 375, height: 800 },
] as const

/** Historique annuel multi-années (cumul croissant) → la courbe rend un ResponsiveLine réel. */
const ANNUEL = [
  { an_obs: 2018, nb_obs: 40 },
  { an_obs: 2019, nb_obs: 60 },
  { an_obs: 2021, nb_obs: 120 },
  { an_obs: 2024, nb_obs: 300 },
]

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

function skipIfGated(page: Page): boolean {
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return true
  }
  return false
}

/**
 * Active une visu depuis le chipset, quel que soit le gabarit.
 *
 * Sous 768 px, le chipset n'est plus rendu en ligne : depuis la story 28-3.4 (`70da8412`), il
 * s'ouvre en feuille plein écran derrière le déclencheur « Statistiques », ses groupes repliés
 * par défaut. On ouvre donc la feuille, on déplie le groupe qui porte la case, on coche, puis on
 * ferme la feuille pour regarder la page. Au-dessus, la case est à l'écran comme avant.
 */
async function afficherDepuisChipset(page: Page, libelle: string) {
  const nom = `Afficher ${libelle}`
  const declencheur = page.getByTestId('stats-sheet-trigger')
  await expect(page.getByTestId('fiche-stats-toggle')).toBeVisible({ timeout: 15_000 })
  if (!(await declencheur.isVisible())) {
    const chip = page.getByRole('button', { name: nom })
    await expect(chip).toBeVisible({ timeout: 15_000 })
    await chip.click()
    return
  }
  await declencheur.click()
  const feuille = page.getByTestId('stats-sheet')
  await expect(feuille).toBeVisible()
  const chip = feuille.getByRole('button', { name: nom })
  const replies = feuille.getByTestId('filter-group').locator('button[aria-expanded="false"]')
  for (let i = 0; i < 20 && !(await chip.isVisible()) && (await replies.count()) > 0; i++) {
    await replies.first().click()
  }
  await chip.click()
  await feuille.getByRole('button', { name: 'Fermer les statistiques' }).first().click()
  await expect(feuille).toBeHidden()
}

for (const vp of VIEWPORTS) {
  test(`fiche espèce [${vp.name}] : la courbe d'accumulation activée a une hauteur/largeur non nulles`, async ({ page }) => {
    const ESP = FIXTURES_ESPECES.vulpesVulpes
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 1200 }, espece: ESP })
    // Surcharge `/stats` avec un payload PORTANT `annuel` (sinon courbe = fallback NoData).
    // Route enregistrée APRÈS le mock → priorité LIFO Playwright.
    await page.route((url) => samePath(url, `/api/especes/${ESP.cdRef}/stats`), (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          kpi: { nb_obs: 1200, nb_communes: 42, an_min: 2018, an_max: 2024 },
          pheno: Array.from({ length: 12 }, (_, i) => ({ mois_obs: i + 1, nb_obs: (i + 1) * 10 })),
          annuel: ANNUEL,
          topTerritoires: { type: 'com', items: [{ code_zone: '80021', nom_zone: 'Saint-Valery', nb_obs: 320 }] },
        }),
      }),
    )

    const response = await page.goto(`/espece/${ESP.cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (skipIfGated(page)) return
    expect(response?.status()).toBe(200)

    // Opt-in : activer la visu depuis le chipset (chip inactif « Afficher … »).
    await afficherDepuisChipset(page, "Accumulation d'observations")

    // Clause P8.responsive : la carte est rendue et NON effondrée (height>0 ET width>0).
    const container = page.getByTestId('fiche-chart-fiche.accumulationObs').first()
    await expect(container).toBeVisible({ timeout: 15_000 })
    const box = await container.boundingBox()
    expect(box, 'boundingBox de fiche-chart-fiche.accumulationObs introuvable').not.toBeNull()
    expect(box!.height, `courbe d'accumulation effondrée (height=${box!.height}px)`).toBeGreaterThan(MIN_HEIGHT)
    expect(box!.width, `courbe d'accumulation sans largeur (width=${box!.width}px)`).toBeGreaterThan(0)

    // prep-postepic16-10 (écart 1b) — AUCUN clic année posé ⇒ AUCUN anneau de surlignage.
    // `circle[r="10"]` (anneau extérieur opacity 0.2) est la signature UNIQUE de
    // `makeHighlightLayer` (les points Nivo n'utilisent pas ce rayon) : avant le fix, la BORNE
    // injectée dans `anneeHighlightValue` peignait un anneau sur CHAQUE année ; désormais le
    // surlignage lit le SET (vide au chargement) ⇒ zéro anneau tant qu'on n'a pas cliqué.
    await expect(container.locator('circle[r="10"]')).toHaveCount(0)
  })
}

// Couverture TAXON « par construction » : la fiche taxon rend la MÊME présentation partagée
// `AccumulationCurvePresentation` via le MÊME `FichePromotedChartCard` (data-testid identique).
// La seule divergence (statique vs re-dérivé) est couverte par les unitaires
// (`FicheAccumulationObs.interaction.test.tsx`). Pas de re-test E2E du rendu taxon — même
// argument que prep-postepic16-3 T5 pour `calendarObs`.
