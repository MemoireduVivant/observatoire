// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — garde-fou de l'INVARIANT HAUTEUR des charts promus de fiche (régression 16-11).
 *
 * @story 16-11-suivi
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @invariant data-testid="fiche-chart-<statKey>" + boundingBox().height > 0
 *
 * Pourquoi un E2E et pas (seulement) de l'unitaire : jsdom ne calcule AUCUN layout flex.
 * Le bug `flex-1 min-h-0` (flex-basis:0% écrase le `height` inline → conteneur effondré à
 * ~0px → `Responsive*` Nivo rendus dans 0px = cartes BLANCHES) est INVISIBLE en Vitest et a
 * traversé 3420 tests verts. Seul un vrai navigateur (Playwright/chromium) mesure la hauteur.
 * Ce spec asserte qu'un chart promu rendu a une hauteur NON NULLE — il attrape toute la
 * famille « chart Nivo dans 0px » d'un coup (pas la valeur exacte, qui est une décision de
 * design : on vérifie `> 0`, pas `=== 360px`).
 *
 * Servi SANS DB : bypass HMAC `obs_e2e_bypass` (`withFicheBypass`) + mocks `page.route`.
 */
import { test, expect, type Page } from '@playwright/test'
import {
  FIXTURES_ESPECES,
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
} from './fixtures'

/** Seuil : largement au-dessus de 0 (collapse) et sous la plus petite hauteur promue (360). */
const MIN_HEIGHT = 100

/** Fenêtre roulante du calendrier fiche (story prep-postepic16-3, P11) — borne du viewport. */
const FICHE_CALENDAR_WINDOW = 4

/** Viewports de la clause P8.responsive (notes Décision 1) : desktop large + mobile. */
const VIEWPORTS = [
  { name: 'lg', width: 1280, height: 900 },
  { name: 'mobile', width: 375, height: 800 },
] as const

/** Journalier ≥ 5 ANNÉES peuplées → force l'empilement que la fenêtre 4 ans doit borner. */
const JOURNALIER_6_ANS = [2026, 2025, 2024, 2023, 2022, 2021].flatMap((y) => [
  { date_iso: `${y}-03-15`, nb_obs: 4 },
  { date_iso: `${y}-07-20`, nb_obs: 7 },
])

const samePath = (url: string, p: string) =>
  new URL(url).pathname.replace(/\/+$/, '') === p

/** Mocke la route `/journalier` (espèce ou taxon) avec un historique multi-années. */
async function mockJournalier(page: Page, base: string, journalier: Array<{ date_iso: string; nb_obs: number }>) {
  await page.route(
    (url) => samePath(url, `${base}/journalier`),
    (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ journalier }) }),
  )
}

/**
 * Oracle calendrier (cœur du bug prep-postepic16-3) : la carte `calendarObs` est rendue, NON
 * effondrée (height > 0 ET width > 0), et n'empile JAMAIS plus de 4 calendriers annuels —
 * preuve que la fenêtre paginée borne le débordement (≥ 5 années peuplées en entrée).
 */
async function expectCalendarWindowed(page: Page) {
  const container = page.getByTestId('fiche-chart-calendarObs').first()
  await expect(container).toBeVisible({ timeout: 15_000 })

  const box = await container.boundingBox()
  expect(box, 'boundingBox de fiche-chart-calendarObs introuvable').not.toBeNull()
  // Clause P8.responsive (Décision 1) : height > 0 ET width > 0 sur les 2 viewports.
  expect(box!.height, `calendarObs effondré (height=${box!.height}px)`).toBeGreaterThan(MIN_HEIGHT)
  expect(box!.width, `calendarObs sans largeur (width=${box!.width}px)`).toBeGreaterThan(0)

  // Fenêtre BORNÉE : 1 <svg> ResponsiveCalendar par année rendue → au plus 4 (cœur du bug :
  // sans fenêtre, 6 années peuplées empileraient 6 calendriers qui débordent le cadre fixe).
  const svgs = container.locator('svg')
  await expect.poll(async () => svgs.count(), { timeout: 15_000 }).toBeGreaterThan(0)
  const count = await svgs.count()
  expect(
    count,
    `calendarObs empile ${count} calendriers (> ${FICHE_CALENDAR_WINDOW}) — fenêtre non bornée ?`,
  ).toBeLessThanOrEqual(FICHE_CALENDAR_WINDOW)
}

function skipIfGated(page: Page): boolean {
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return true
  }
  return false
}

/** Mocke les cubes lazy taxon (statuts/structure/journalier) AVEC matière → charts cube rendus. */
async function mockTaxonCubesWithData(page: Page, rang: string, cdRef: number) {
  const base = `/api/taxons/${rang}/${cdRef}`
  const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p
  // Statuts : ≥1 espèce avec lrCode → gate `hasStatuts` vrai → `listesRouges` rendu.
  await page.route((url) => samePath(url, `${base}/statuts`), (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        especes: [
          { cd_ref: '1001', group2_inpn: 'Oiseaux', lrCode: 'VU', protege: true, znieff: false, annees: [{ an_obs: 2020, nb_obs: 12 }] },
          { cd_ref: '1002', group2_inpn: 'Oiseaux', lrCode: 'NT', protege: false, znieff: false, annees: [{ an_obs: 2021, nb_obs: 8 }] },
          { cd_ref: '1003', group2_inpn: 'Oiseaux', lrCode: 'LC', protege: false, znieff: false, annees: [{ an_obs: 2022, nb_obs: 30 }] },
        ],
      }),
    }),
  )
  // Structure : saisonnalité non vide ET ≥2 groupes distincts → gates `hasSaison`
  // + `passesGroupCardinalityGate` (18-7) vrais → `heatmapGroupe` rendu (taxon non
  // dégénéré ; un taxon mono-groupe serait masqué, cf. ficheVisibility.test.ts).
  await page.route((url) => samePath(url, `${base}/structure`), (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        especes: [{ cd_ref: '1001', group2_inpn: 'Oiseaux', annees: [{ an_obs: 2020, nb_obs: 12 }] }],
        saisonnaliteGroupe: Array.from({ length: 12 }, (_, i) => ({
          mois_obs: i + 1,
          group2_inpn: i % 2 === 0 ? 'Oiseaux' : 'Mammifères',
          nb_obs: (i + 1) * 5,
        })),
      }),
    }),
  )
  await page.route((url) => samePath(url, `${base}/journalier`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ journalier: [] }) }),
  )
}

/** Oracle réutilisable : le conteneur du chart `statKey` est rendu et NON effondré. */
async function expectChartNotCollapsed(page: Page, statKey: string) {
  const container = page.getByTestId(`fiche-chart-${statKey}`).first()
  await expect(container).toBeVisible({ timeout: 15_000 })
  const box = await container.boundingBox()
  expect(box, `boundingBox de fiche-chart-${statKey} introuvable`).not.toBeNull()
  expect(
    box!.height,
    `Le chart "${statKey}" est effondré (height=${box!.height}px) — régression flex-1 / hauteur du wrapper ?`,
  ).toBeGreaterThan(MIN_HEIGHT)
}

test('fiche espèce : la phénologie promue a une hauteur non nulle (pas de collapse)', async ({ page }) => {
  const ESP = FIXTURES_ESPECES.vulpesVulpes
  await withFicheBypass(page)
  // pheno par défaut = 12 mois avec données → PhenoLine rend un ResponsiveLine réel (pas NoData).
  await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 1200 }, espece: ESP })

  const response = await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return
  expect(response?.status()).toBe(200)

  await expectChartNotCollapsed(page, 'phenologie')
})

test('fiche taxon : phéno + listes rouges + saisonnalité ont une hauteur non nulle (charts simples ET cube)', async ({ page }) => {
  const fx = FIXTURES_TAXONS_SUPRA.columbidae // famille
  await withFicheBypass(page)
  await mockTaxonCubesWithData(page, fx.rang, fx.cdRef)
  await mockTaxonClientAPIs(page, fx.rang, fx.cdRef, { stats: { nbObs: 4200, nbEspeces: 11 }, especes: [] })

  const response = await page.goto(`/taxon/${fx.rang}/${fx.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return
  expect(response?.status()).toBe(200)

  // Chart non-cube (rendu immédiat) + charts cube (rendus après chargement des cubes lazy).
  await expectChartNotCollapsed(page, 'phenologie')
  await expectChartNotCollapsed(page, 'listesRouges')
  await expectChartNotCollapsed(page, 'heatmapGroupe')
})

// ─── Calendrier fiche : fenêtre paginée 4 ans (story prep-postepic16-3, P11) ──────────────
//
// Le `height > 0` seul ne suffit PAS : un calendrier qui DÉBORDE a quand même height > 0. Ces
// cas asserten EN PLUS que ≤ 4 calendriers sont empilés (≥ 5 années peuplées en entrée) — c'est
// cette borne qui attrape le débordement illisible. Bouclé sur 2 viewports (P8.responsive).
//
// Cible = fiche ESPÈCE : `calendarObs` y est DÉFAUT-VISIBLE (FICHE_DEFAULT_VISIBLE.espece) donc
// rendu sans interaction. Côté TAXON, `calendarObs` est toggleable mais NON défaut-visible →
// l'exercer exigerait de piloter le chipset (fragile). La parité taxon est garantie par
// construction : les DEUX bindings rendent le MÊME wrapper `FicheCalendarObservations` (fenêtrage
// + pagination), couvert par son test unitaire — pas de logique calendrier divergente à re-tester.

for (const vp of VIEWPORTS) {
  test(`fiche espèce [${vp.name}] : le calendrier est borné à 4 ans (pas de débordement)`, async ({ page }) => {
    const ESP = FIXTURES_ESPECES.vulpesVulpes
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 1200 }, espece: ESP })
    await mockJournalier(page, `/api/especes/${ESP.cdRef}`, JOURNALIER_6_ANS)

    const response = await page.goto(`/espece/${ESP.cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (skipIfGated(page)) return
    expect(response?.status()).toBe(200)

    await expectCalendarWindowed(page)
  })
}
