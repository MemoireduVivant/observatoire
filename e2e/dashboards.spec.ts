// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests E2E — Dashboards Epic 3
 *
 * Couvre :
 * - Présence du StatsToggle (STATS_REGISTRY — Story 3.0)
 * - Visualisations visibles par défaut
 * - Bascule d'une visualisation Epic 3 via le StatsToggle
 * - Titres des visualisations Epic 3 après activation
 *
 * Story 7-33 — Toutes les pages territoire utilisent `withCleanPreview()` pour
 * forcer `?preview=` (cf. `e2e/helpers/mock-api.ts`) — sans ce paramètre, le
 * `getAdminConfigCached()` server-side renvoie l'état de la DB de dev qui peut
 * activer ou désactiver des stats arbitrairement et casser les assertions sur
 * les boutons inactifs vs actifs.
 */
import { test, expect } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM, withCleanPreview } from './helpers/mock-api'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const TERRITOIRE_URL = withCleanPreview(`/territoire/${TYPE}/${CODE}`)

test.describe('Dashboards Epic 3 — STATS_REGISTRY', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
    await page.goto(TERRITOIRE_URL)
    // Attendre que la page soit chargée (nom de zone visible)
    await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })
  })

  // ─── Story 3.0 — StatsToggle dynamique ────────────────────────────────────

  test('le panneau Statistiques (StatsToggle) est présent', async ({ page }) => {
    await expect(page.getByText('Statistiques').first()).toBeVisible()
  })

  test('les visualisations actives par défaut sont affichées (titres)', async ({ page }) => {
    // Stats defaultVisible=true (hors listeEspeces et cartePointages)
    // Story 7-33 : cibler les <h3> du dashboard pour éviter les <span class="invisible">
    // utilisés par Nivo pour le calcul de layout (résolus en premier sinon → fail).
    // Regex préfix-match : tolère un suffixe (ex. ' (LR)') ou trailing whitespace JSX
    // sans casser. Plus résilient que `name: 'X'` (exact-match Playwright par défaut).
    await expect(page.getByRole('heading', { name: /^Groupes taxonomiques/i }).first()).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('heading', { name: /^Phénologie mensuelle/i }).first()).toBeVisible()
    await expect(page.getByRole('heading', { name: /^Statuts listes rouges/i }).first()).toBeVisible()
    await expect(page.getByRole('heading', { name: /^Statuts réglementaires/i }).first()).toBeVisible()
  })

  test('les stats inactive Epic 3 apparaissent comme boutons dans le StatsToggle', async ({ page }) => {
    // Ces stats sont inactive → elles apparaissent comme boutons cliquables dans le StatsToggle
    // Story 7-33 : titre 'Classement des familles' renommé en 'Classement des 10 familles…'
    const bumpBtn = page.getByRole('button', { name: 'Classement des 10 familles les plus observées' })
    const radarBtn = page.getByRole('button', { name: 'Profil biodiversité' })
    const swarmBtn = page.getByRole('button', { name: 'Distribution individuelle espèces' })
    await expect(bumpBtn.first()).toBeVisible()
    await expect(radarBtn.first()).toBeVisible()
    await expect(swarmBtn.first()).toBeVisible()
  })

  // ─── Story 3.0 — Activation d'une visualisation via le StatsToggle ────────

  test('activer "Classement des 10 familles" (Story 3.1) fait apparaître le titre dans les stats actives', async ({ page }) => {
    const toggleBtn = page.getByRole('button', { name: 'Classement des 10 familles les plus observées' })
    await toggleBtn.first().click()

    // Le titre doit maintenant apparaître dans la zone des stats actives (span, pas button)
    await expect(page.locator('span').filter({ hasText: 'Classement des 10 familles les plus observées' }).first()).toBeVisible({ timeout: 10_000 })
  })

  test('activer "Évolution espèces menacées" (Story 3.4) fait apparaître le titre dans les stats actives', async ({ page }) => {
    const toggleBtn = page.getByRole('button', { name: 'Évolution espèces menacées' })
    await toggleBtn.first().click()

    await expect(page.locator('span').filter({ hasText: 'Évolution espèces menacées' }).first()).toBeVisible({ timeout: 10_000 })
  })

  test('activer "Profil biodiversité" (Story 3.5) fait apparaître le titre dans les stats actives', async ({ page }) => {
    const toggleBtn = page.getByRole('button', { name: 'Profil biodiversité' })
    await toggleBtn.first().click()

    await expect(page.locator('span').filter({ hasText: 'Profil biodiversité' }).first()).toBeVisible({ timeout: 10_000 })
  })

  test('activer puis désactiver une stat ne crashe pas la page', async ({ page }) => {
    // Activer "Classement des 10 familles les plus observées"
    const activateBtn = page.getByRole('button', { name: 'Classement des 10 familles les plus observées' })
    await activateBtn.first().click()

    // Vérifier qu'elle est maintenant active (présente dans les spans actifs)
    await expect(page.locator('span.font-medium', { hasText: 'Classement des 10 familles les plus observées' }).first()).toBeVisible({ timeout: 10_000 })

    // Désactiver via le bouton X : cibler le conteneur inline-flex qui contient le label actif
    const activeStatContainer = page.locator('.inline-flex.items-center.gap-1').filter({
      has: page.locator('span.font-medium', { hasText: 'Classement des 10 familles les plus observées' }),
    })
    await activeStatContainer.locator('button').click()

    // La page reste stable — le StatsToggle est toujours visible
    await expect(page.getByText('Statistiques').first()).toBeVisible()
  })

  // ─── Story 3.1 — BumpFamilles, ScatterRichesse, NetworkGalaxie ────────────

  test('"Richesse vs Abondance" (Story 3.1) apparaît comme bouton inactif', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Richesse vs Abondance' }).first()).toBeVisible()
  })

  test('"Galaxie taxonomique" (Story 3.1) apparaît comme bouton inactif', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Galaxie taxonomique' }).first()).toBeVisible()
  })

  // ─── Story 3.2 — HeatmapMoisGroupe, Sunburst, Chord ──────────────────────

  test('"Saisonnalité par groupe" (Story 3.2) est visible par défaut', async ({ page }) => {
    // heatmapGroupe est defaultVisible=true
    await expect(page.getByText('Saisonnalité par groupe').first()).toBeVisible({ timeout: 10_000 })
  })

  test('"Hiérarchie taxonomique" (Story 3.2) est visible par défaut', async ({ page }) => {
    // sunburstTaxo est defaultVisible=true
    await expect(page.getByText('Hiérarchie taxonomique').first()).toBeVisible({ timeout: 10_000 })
  })

  test('"Groupes × Statuts LR" (Story 3.2) apparaît comme bouton inactif', async ({ page }) => {
    // chordStatuts est defaultVisible=false
    await expect(page.getByRole('button', { name: 'Groupes × Statuts LR' }).first()).toBeVisible()
  })

  // ─── Story 3.3 — ParallelCoordinates, Waffle ─────────────────────────────

  test('"Statuts de conservation" (Story 3.3) est visible par défaut', async ({ page }) => {
    // waffleStatuts est defaultVisible=true — titre dans statsRegistry: 'Statuts de conservation'
    await expect(page.getByText('Statuts de conservation').first()).toBeVisible({ timeout: 10_000 })
  })

  test('"Profil multi-axes familles" (Story 3.3) apparaît comme bouton inactif', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Profil multi-axes familles' }).first()).toBeVisible()
  })

  // ─── Story 3.4 — Treemap, Richesse annuelle, Bump LR ─────────────────────

  test('"Richesse spécifique par année" (Story 3.4) est visible par défaut', async ({ page }) => {
    // richesseAnnuelle est defaultVisible=true
    await expect(page.getByText('Richesse spécifique par année').first()).toBeVisible({ timeout: 10_000 })
  })

  test('"Treemap taxonomique" (Story 3.4) apparaît comme bouton inactif', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Treemap taxonomique' }).first()).toBeVisible()
  })

  // ─── Story 3.5 — RadarComparaison, SwarmplotEspeces ──────────────────────

  test('"Distribution individuelle espèces" (Story 3.5) apparaît comme bouton inactif', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Distribution individuelle espèces' }).first()).toBeVisible()
  })

  // ─── Story 19-13 — menu d'actions TOUJOURS visible ──────────────────────────────────────────
  // Déplacé dans `e2e/preview/dashboards-menu-actions-19-13.spec.ts` le 2026-10-05 : le menu
  // n'est rendu que si les `chart_*` sont activés, ce que `withCleanPreview` ne fait que sur le
  // serveur bac à sable (story `backlog-e2e-reprise-1-preview-inerte`).

  // ─── Story 19-18 (AC4) — parité « i » territoire ↔ fiche ─────────────────────────────────
  //
  // Miroir territoire du test fiche `e2e/fiches-especes/chart-menu.spec.ts` (« le bouton « i »
  // est permanent ; clic ouvre le cadre info dans la zone graphe, re-clic le ferme ») — mêmes
  // libellés « Méthode de calcul » / « Intérêt » (`StatInfoBox` partagé, story 19-16), même
  // toggle au clic (décision D1). Verrouille la parité de bout en bout côté territoire.

  test('AC4 (story 19-18) — le bouton « i » ouvre le cadre info dans la zone graphe, re-clic le ferme (parité fiche)', async ({ page }) => {
    const phenoCard = page.locator('.modern-card', { hasText: 'Phénologie mensuelle' })
    const infoButton = phenoCard.getByRole('button', { name: 'Infos' })
    await expect(infoButton).toBeVisible({ timeout: 15_000 })
    await expect(phenoCard.getByText('Méthode de calcul')).toHaveCount(0)

    await infoButton.click()
    const infoBox = phenoCard.getByText('Méthode de calcul')
    await expect(infoBox).toBeVisible()
    await expect(phenoCard.getByText('Intérêt')).toBeVisible()

    await infoBox.click()
    await expect(phenoCard.getByText('Méthode de calcul')).toHaveCount(0)
  })
})
