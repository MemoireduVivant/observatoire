// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { test, expect } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM, withCleanPreview } from './helpers/mock-api'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const COMPARAISON_URL = withCleanPreview(`/territoire/${TYPE}/${CODE}/comparaison`)

test.describe('Page de comparaison territoire', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
    await page.goto(COMPARAISON_URL)
  })

  // ─── Chargement ──────────────────────────────────────────────────────────────

  test('la page se charge avec le titre du type de territoire', async ({ page }) => {
    await expect(page.getByText(/ZNIEFF/i).first()).toBeVisible()
  })

  test('affiche le nom de la zone de référence', async ({ page }) => {
    await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })
  })

  test('affiche les stats de la zone (Observations, Espèces)', async ({ page }) => {
    await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Observations').first()).toBeVisible()
    await expect(page.getByText('Espèces').first()).toBeVisible()
  })

  // ─── Sélecteur de zone à comparer ────────────────────────────────────────────

  test('affiche le sélecteur de zone à comparer', async ({ page }) => {
    await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })

    // Le sélecteur peut être un input, un placeholder, ou un texte d'invite
    const selector = page
      .getByPlaceholder(/territoire|zone|nom/i)
      .or(page.getByText(/sélectionner|comparer|ajouter/i).first())
    await expect(selector.first()).toBeVisible()
  })

  // ─── Filtres ─────────────────────────────────────────────────────────────────

  test('la barre de filtres est présente', async ({ page }) => {
    await expect(page.getByText(/filtres/i).first()).toBeVisible({ timeout: 10_000 })
  })

  // ─── Navigation ──────────────────────────────────────────────────────────────

  test('le bouton retour ramène à la fiche territoire', async ({ page }) => {
    await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })

    const backBtn = page.getByRole('button', { name: /retour|accueil/i })
      .or(page.locator('a[href="/territoires"]').first())
      .or(page.getByRole('link', { name: /retour|accueil/i }))
    await backBtn.first().click()

    // Le bouton retour de la page comparaison ramène à la fiche territoire
    await expect(page).toHaveURL(/\/territoire\/znieff\//)
  })

  test('la zone de base est affichée avec ses statistiques', async ({ page }) => {
    await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })

    // La colonne gauche affiche les stats de la zone de référence
    await expect(page.getByText('Observations').first()).toBeVisible()
    await expect(page.getByText('Espèces').first()).toBeVisible()
  })
})
