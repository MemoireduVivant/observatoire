// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests E2E — Page d'accueil
 *
 * Story 7-33 — `withCleanPreview('/')` force un AdminConfig propre côté server
 * (`stats_config: []`, `territories_config: []`) pour stabiliser la liste des
 * types de territoire affichés (sinon dépend du state DB de dev).
 */
import { test, expect } from '@playwright/test'
import { mockHomeAPIs, MOCK_COMMUNE, MOCK_COMMUNE_VIDE, withCleanPreview } from './helpers/mock-api'

test.describe('Page d\'accueil', () => {
  test.beforeEach(async ({ page }) => {
    await mockHomeAPIs(page)
    await page.goto(withCleanPreview('/'))
  })

  // ─── Chargement ─────────────────────────────────────────────────────────────

  test('la page se charge et affiche le titre', async ({ page }) => {
    await expect(page).toHaveTitle(/Observatoire|GeoNature/i)
  })

  test('le logo ou le nom de l\'application est visible', async ({ page }) => {
    await expect(page.getByText(/Observatoire/i).first()).toBeVisible()
  })

  // ─── Stats globales ──────────────────────────────────────────────────────────

  test('affiche les labels Observations et Espèces', async ({ page }) => {
    await expect(page.getByText('Observations').first()).toBeVisible()
    await expect(page.getByText('Espèces').first()).toBeVisible()
  })

  test('affiche la valeur des observations totales (125 000)', async ({ page }) => {
    // fr-FR utilise une espace fine insécable (U+202F) — séparateur variable
    // La valeur apparaît deux fois (mobile + desktop) → .first()
    await expect(page.getByText(/125.{0,3}000/).first()).toBeVisible()
  })

  test('affiche la valeur des espèces totales (1 850)', async ({ page }) => {
    await expect(page.getByText(/1.{0,3}850/).first()).toBeVisible()
  })

  // ─── Sélecteur de territoire ─────────────────────────────────────────────────

  test('affiche le sélecteur de type de territoire (Communes actif par défaut)', async ({ page }) => {
    await expect(page.getByText('Communes').first()).toBeVisible()
  })

  test('ouvre le dropdown et affiche tous les types de territoire (epic 2)', async ({ page }) => {
    // Cliquer sur le bouton sélecteur (rôle combobox attendu — Story R7 a11y)
    const trigger = page
      .getByRole('combobox', { name: /territoire|type/i })
      .or(page.getByText('Communes').first())
    await trigger.first().click()

    await expect(page.getByText('ZNIEFF Type I')).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText('Espaces naturels sensibles')).toBeVisible()
    await expect(page.getByText('Parcs naturels régionaux')).toBeVisible()
    await expect(page.getByText('Réserves naturelles nationales')).toBeVisible()
    await expect(page.getByText('Intercommunalités')).toBeVisible()
    await expect(page.getByText('Mailles 10×10 km')).toBeVisible()
  })

  // ─── Sidebar communes ────────────────────────────────────────────────────────

  test('affiche le nom de la commune dans la sidebar', async ({ page }) => {
    await expect(page.getByText(MOCK_COMMUNE.nom)).toBeVisible({ timeout: 10_000 })
  })

  test('une commune sans observation : « 0 obs. 0 esp. », sans bouton de fiche (backlog-zones-vides-2-communes)', async ({ page }) => {
    const ligne = page.locator('[data-testid="zone-row"]', { hasText: MOCK_COMMUNE_VIDE.nom })
    await expect(ligne).toBeVisible({ timeout: 10_000 })
    await expect(ligne).toContainText('0 obs.')
    await expect(ligne.getByTitle('Ouvrir la fiche territoire')).toHaveCount(0)
    const observee = page.locator('[data-testid="zone-row"]', { hasText: MOCK_COMMUNE.nom })
    await expect(observee.getByTitle('Ouvrir la fiche territoire')).toHaveCount(1)
  })

  test('affiche des statistiques pour la commune (obs. ou esp.)', async ({ page }) => {
    // Vérifie qu'il y a au moins une indication "obs." dans la sidebar
    await expect(page.getByText(/obs\./i).first()).toBeVisible({ timeout: 10_000 })
  })

  // ─── Carte ───────────────────────────────────────────────────────────────────

  test('l\'indicateur de chargement ou le conteneur de carte est visible', async ({ page }) => {
    // La carte est en cours de chargement (MapTiler bloqué par le mock)
    // ou MapLibre a monté son canvas — l'un ou l'autre doit être présent
    const mapOrLoader = page
      .locator('.maplibregl-map, canvas')
      .or(page.getByText(/chargement de la carte/i))
    await expect(mapOrLoader.first()).toBeVisible({ timeout: 15_000 })
  })

  test('une seule instance de carte MapLibre montée (F5 — canvas unique)', async ({ page }) => {
    // Story backlog-perf-accueil-payload (F5, AC6) — avant le fix, `<Map>` était monté
    // 2× (variante desktop + variante mobile, masquées en CSS) → 2 canvases MapLibre,
    // GeoJSON overview parsé + rendu WebGL deux fois. Le montage conditionnel par
    // breakpoint garantit UN SEUL canvas dans le DOM (viewport Desktop Chrome → variante
    // desktop montée, variante mobile jamais montée en parallèle).
    // MapLibre crée son <canvas> dès le constructeur, même style MapTiler bloqué par le mock.
    await expect(page.locator('canvas')).toHaveCount(1, { timeout: 15_000 })
  })
})
