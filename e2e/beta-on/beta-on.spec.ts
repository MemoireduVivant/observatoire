// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — features beta activées par override env (story 14-4, AC10/AC8).
 *
 * Serveur dédié `BETA_PDF=1` (playwright.beta-on.config.ts) : `BETA_*` est une env de processus
 * serveur, la suite principale (défaut OFF) ne peut pas servir aussi cet état.
 *
 * Ce que ce spec prouve, et qu'aucun test unitaire ne peut prouver : que l'override env atteint
 * réellement le NAVIGATEUR. C'est tout l'enjeu de D2 — `process.env.BETA_PDF` n'existe pas côté
 * client (et ne doit surtout pas y exister : ce serait un flag public). Un helper server-only
 * dont la valeur ne redescendrait pas en prop serait inerte sur la seule surface qu'il pilote,
 * et l'unitaire, qui mocke le store, ne le verrait jamais. Ici la chaîne est réelle :
 * `resolveBetaFeatures()` (RSC) → prop → `initFromAdminConfig` → store → `gateTabs` → onglet rendu.
 *
 * Sans DB : le résolveur part en fail-open (OFF partout), puis l'override repose `pdf` à ON
 * PAR-DESSUS ⇒ c'est bien la cascade qui est exercée, pas seulement son étage DB.
 *
 * @story 14-4-systeme-features-beta
 * @depends-on src/lib/betaFeatures.ts (envBetaFlag — D8)
 * @depends-on src/app/territoire/[type]/[code]/page.tsx (resolveBetaFeatures + prop)
 * @depends-on src/store/slices/adminSlice.ts (9e param + signature anti-stale — AC12)
 * @invariant BETA_PDF=1 ⇒ onglet « PDF » rendu AVEC badge ; « Fiche synthèse » reste masqué
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, withCleanPreview } from '../helpers/mock-api'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const TERRITOIRE_URL = withCleanPreview(`/territoire/${TYPE}/${CODE}`)

async function openPartager(page: Page) {
  await page.getByTitle(/Partager/i).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible({ timeout: 10_000 })
  return dialog
}

test.describe('14-4 — features beta : override env BETA_PDF=1', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
    await page.goto(TERRITOIRE_URL)
    await expect(page.getByText('Turdus merula').first()).toBeVisible({ timeout: 15_000 })
  })

  test('AC10 — l’override env atteint le navigateur : l’onglet PDF est rendu', async ({ page }) => {
    const dialog = await openPartager(page)
    // `^PDF` et non `exact` : le libellé porte désormais le badge (« PDF Bêta »).
    await expect(dialog.getByRole('button', { name: /^PDF/ })).toBeVisible()
  })

  test('AC10 — override PAR FLAG : « Fiche synthèse » reste masqué', async ({ page }) => {
    // Le point de l'AC : `BETA_PDF` ne dit RIEN de `fiche_synthese`. Sans cette assertion, un
    // résolveur qui allumerait tous les flags dès qu'un seul override est posé passerait inaperçu.
    const dialog = await openPartager(page)
    await expect(dialog.getByRole('button', { name: /^Fiche synthèse/ })).toHaveCount(0)
  })

  test('AC8 — l’onglet beta rendu porte le badge « Bêta » et sa microcopy', async ({ page }) => {
    const dialog = await openPartager(page)

    // Un seul onglet beta est servi ⇒ un seul badge (celui de « Fiche synthèse » ne doit pas
    // apparaître : le badge est statique, mais il n'est rendu que pour un onglet VISIBLE).
    await expect(dialog.getByText('Bêta')).toHaveCount(1)

    await dialog.getByRole('button', { name: /^PDF/ }).click()
    await expect(dialog.getByText(/Fonctionnalité en test/)).toBeVisible()
  })
})
