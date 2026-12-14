// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — story 19-10 (défork, ADR-19-11) : menu d'actions PARTAGÉ `ChartExportButton` (world-agnostic)
 * monté sur les cartes graphiques promues de la fiche, en REMPLACEMENT de l'ancien menu fiche forké
 * (affordance `...` `MoreHorizontal`, ADR-19-09 ANNULÉ). Servi SANS DB via le bypass HMAC
 * `obs_e2e_bypass` (`withFicheBypass`) + mocks `page.route` des routes client.
 *
 * Ce que ce spec verrouille (chemin INTÉGRATION bout-en-bout, sans DB) :
 *  - une carte chart promue (`phenologie`, défaut-visible espèce) expose le menu PARTAGÉ — affordance
 *    IDENTIQUE au territoire (bouton « Infos » ⓘ + chevron `Options d'export`, plus de `...`) ;
 *  - ouvrir **Infos** affiche le cadre info PARTAGÉ `StatInfoBox` (story 19-16) DANS la zone graphe
 *    (frosted-glass `absolute inset-0`, PLUS une modale `role="dialog"`) avec Méthode + Intérêt résolus
 *    en monde `'fiche'` (texte territoire en fallback D4, allumage SANS seed ni DB) ; clic sur la box ⇒
 *    fermée, graphe ré-affiché (toggle au clic D1) ;
 *  - PNG / Plein écran / Vue tableau suivent les flags du tenant (OFF par défaut ⇒ honnêtement absents).
 *
 * ⚠️ Note config (cascade `flagFiche` / 19-1) : sur le tenant par DÉFAUT (`DEFAULT_ADMIN_CONFIG`,
 * `chart_fullscreen:false` / `chart_table:false` / `chart_png_export:false` GLOBAUX, qui PRIMENT sur
 * `DEFAULT_FICHE`), le menu n'expose que **Infos** (1 option ⇒ bouton principal, pas de chevron). Le
 * chemin ≥2 options (chevron + Plein écran/Tableau) + le clic PNG (mock `toPng`) sont couverts par les
 * tests UNITAIRES de `ChartExportButton` (host injecté, indépendant du tenant). Spec ROBUSTE aux flags.
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_ESPECES, withFicheBypass, mockEspeceClientAPIs } from './fixtures'

function skipIfGated(page: Page): boolean {
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return true
  }
  return false
}

/** Bouton principal « Infos » du menu partagé (ⓘ — présent dès que la capacité info est active). */
function infoButton(card: ReturnType<Page['getByTestId']>) {
  return card.getByRole('button', { name: 'Infos' })
}

/**
 * Ouvre une option du dropdown (chevron `Options d'export`) si exposée. Retourne `false` si le chevron
 * ou l'option n'existe pas (flag OFF sur le tenant) — pour les tests ROBUSTES.
 */
async function openDropdownItem(card: ReturnType<Page['getByTestId']>, label: string): Promise<boolean> {
  const chevron = card.getByLabel("Options d'export")
  if (!(await chevron.count())) return false
  await chevron.click()
  const item = card.page().getByText(label, { exact: false })
  if (!(await item.count())) return false
  await item.first().click()
  return true
}

test('fiche espèce : le bouton « i » est permanent ; clic ouvre le cadre info dans la zone graphe, re-clic le ferme', async ({ page }) => {
  const ESP = FIXTURES_ESPECES.lutraLutra
  await withFicheBypass(page)
  await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 800 }, espece: ESP })

  const response = await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return
  expect(response?.status()).toBe(200)

  const card = page.getByTestId('fiche-card-phenologie')
  await expect(card).toBeVisible({ timeout: 15_000 })

  // story 19-16 (D1) — bouton « i » (« Infos ») PERMANENT (le menu fiche l'est déjà) ; jamais le `...`.
  await expect(infoButton(card)).toBeVisible()

  // Le cadre info vit dans le slot overlay de la ZONE GRAPHE (PLUS une modale `role="dialog"`).
  const chartZone = page.getByTestId('fiche-chart-phenologie')
  await expect(chartZone.getByText('Méthode de calcul')).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Ouvrir « Infos » → cadre info PARTAGÉ `StatInfoBox` rendu DANS la zone graphe (Méthode + Intérêt),
  // texte résolu en monde 'fiche' (fallback D4 territoire, sans DB ni seed).
  await infoButton(card).click()
  const infoBox = chartZone.getByText('Méthode de calcul')
  await expect(infoBox).toBeVisible()
  await expect(chartZone.getByText('Intérêt')).toBeVisible()
  await expect(chartZone.getByRole('heading', { level: 4, name: 'Phénologie' })).toBeVisible()
  // Pas de modale a11y : l'info est un overlay frosted-glass, pas un `role="dialog"`.
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Toggle au clic (D1) : clic sur la box ⇒ fermée, le graphe est ré-affiché.
  await infoBox.click()
  await expect(chartZone.getByText('Méthode de calcul')).toHaveCount(0)
})

test('fiche espèce : si l\'option « Vue tableau » est exposée, elle ouvre ChartDataTable et laisse le titre visible (bug #2)', async ({ page }) => {
  const ESP = FIXTURES_ESPECES.lutraLutra
  await withFicheBypass(page)
  await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 800 }, espece: ESP })

  const response = await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return
  expect(response?.status()).toBe(200)

  const card = page.getByTestId('fiche-card-phenologie')
  await expect(card).toBeVisible({ timeout: 15_000 })
  const h3 = card.locator('h3', { hasText: 'Phénologie' })
  await expect(h3).toBeVisible()

  const opened = await openDropdownItem(card, 'Vue tableau')
  test.skip(!opened, 'chart_table OFF sur le tenant par défaut — chemin Table couvert en unitaire')

  // Le titre reste VISIBLE (overlay borné à la zone graphe, slot 19-7/19-8) et la table se rend SOUS lui.
  await expect(h3).toBeVisible()
  const tableEl = card.locator('table')
  await expect(tableEl).toBeVisible()
  const h3Box = await h3.boundingBox()
  const tableBox = await tableEl.boundingBox()
  expect(h3Box).not.toBeNull()
  expect(tableBox).not.toBeNull()
  expect(tableBox!.y).toBeGreaterThanOrEqual(h3Box!.y + h3Box!.height - 1)
})

test('fiche espèce : l\'option PNG n\'apparaît PAS sur le tenant par défaut (png OFF, zéro option morte)', async ({ page }) => {
  const ESP = FIXTURES_ESPECES.lutraLutra
  await withFicheBypass(page)
  await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 800 }, espece: ESP })

  const response = await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return
  expect(response?.status()).toBe(200)

  const card = page.getByTestId('fiche-card-phenologie')
  await expect(card).toBeVisible({ timeout: 15_000 })

  // Ouvre le dropdown s'il existe, puis vérifie l'ABSENCE de PNG (capacité png OFF par défaut).
  const chevron = card.getByLabel("Options d'export")
  if (await chevron.count()) await chevron.click()
  await expect(card.getByText('PNG', { exact: true })).toHaveCount(0)
})

test('fiche espèce : « Exporter les données » (CSV) n\'apparaît PAS sur le tenant par défaut (chart_data_export OFF, zéro option morte)', async ({ page }) => {
  // story 19-11 (renverse ADR-19-07) — l'export CSV fiche est piloté par la cascade
  // `flagFicheDataExport(features)`. Sur le tenant par défaut (`DEFAULT_ADMIN_CONFIG.chart_data_export
  // = false`, lu SSR, non interceptable par page.route), le flag est OFF ⇒ l'entrée est honnêtement
  // absente — strict miroir du test PNG ci-dessus. Le chemin entrée PRÉSENTE + clic→`exportChartToCSV`
  // (flag ON injecté) est couvert par les tests UNITAIRES `FicheCrossFilterBindingBase.dataExport`
  // (indépendants du tenant) — l'admin SSR ne peut pas être forcé ON sans DB. Spec ROBUSTE aux flags.
  const ESP = FIXTURES_ESPECES.lutraLutra
  await withFicheBypass(page)
  await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 800 }, espece: ESP })

  const response = await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return
  expect(response?.status()).toBe(200)

  const card = page.getByTestId('fiche-card-phenologie')
  await expect(card).toBeVisible({ timeout: 15_000 })

  const chevron = card.getByLabel("Options d'export")
  if (await chevron.count()) await chevron.click()
  await expect(card.getByText('Exporter les données', { exact: false })).toHaveCount(0)
})

test('fiche espèce : « Vue tableau » absente quand le toggle chart_table est OFF (story 19-12, AC12)', async ({ page }) => {
  // story 19-12 — l'admin pilote `features.fiche.chart_table` (toggle « Vue tableau graphique »
  // de la section « Actions pages espèce »). Vérif bout-en-bout SANS DB de la chaîne
  // cascade `flagFiche` → host partagé → menu : sur le tenant par DÉFAUT le global
  // `chart_table=false` PRIME (features.fiche absent → global false → effectif OFF), donc
  // l'option est honnêtement ABSENTE du menu fiche. C'est la direction « toggle OFF masque
  // l'action » (AC12), strict miroir des tests PNG/CSV ci-dessus.
  // La direction inverse (override `features.fiche.chart_table=true` → option PRÉSENTE) exige
  // une config admin côté SSR (lue dans getAdminConfig, non interceptable par page.route sans
  // DB) → couverte par les tests UNITAIRES du host/menu (host injecté, indépendant du tenant).
  const ESP = FIXTURES_ESPECES.lutraLutra
  await withFicheBypass(page)
  await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 800 }, espece: ESP })

  const response = await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return
  expect(response?.status()).toBe(200)

  const card = page.getByTestId('fiche-card-phenologie')
  await expect(card).toBeVisible({ timeout: 15_000 })

  const chevron = card.getByLabel("Options d'export")
  if (await chevron.count()) await chevron.click()
  await expect(card.getByText('Vue tableau', { exact: false })).toHaveCount(0)
})
