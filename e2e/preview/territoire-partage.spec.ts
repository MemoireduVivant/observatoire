// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests E2E : bouton Partager de la fiche territoire (epic 2).
 *
 * Détaché de `e2e/territoire.spec.ts` le 2026-10-05 (story
 * `backlog-e2e-reprise-1-preview-inerte`). Le bouton n'existe que si le partage est activé, ce
 * que `DEFAULT_ADMIN_CONFIG` ne fait pas : `withCleanPreview` l'allume, et `?preview=` n'est
 * opérant que sur le serveur bac à sable (`playwright.preview.config.ts`).
 */
import { test, expect } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, withCleanPreview } from '../helpers/mock-api'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const TERRITOIRE_URL = withCleanPreview(`/territoire/${TYPE}/${CODE}`)

test.describe('Fiche territoire (epic 2) — partage', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
    await page.goto(TERRITOIRE_URL)
  })

  test('le bouton de partage est présent', async ({ page }) => {
    await expect(page.getByText('Turdus merula').first()).toBeVisible({ timeout: 15_000 })

    const shareBtn = page.getByRole('button', { name: /copier|partager|share|lien/i })
      .or(page.locator('button[title*="artage"], button[title*="opier"], button[title*="ien"]'))
    await expect(shareBtn.first()).toBeVisible()
  })

  // ─── Smoke modal partage (AC5 ouverture modal — code review 2026-05-04) ─────
  // Couvre AC5 ligne 126 ("ouverture modal smoke") après que le test a11y
  // axe-pages.spec.ts:180 a été skippé `[7-33 (c)]`. Pas d'audit a11y ici —
  // juste vérification fonctionnelle de l'ouverture pour ne pas perdre la
  // couverture AC5 de la modale partage pendant que l'audit a11y est différé Epic 8.

  test('clic sur le bouton Partager ouvre la ShareExportModal', async ({ page }) => {
    await expect(page.getByText('Turdus merula').first()).toBeVisible({ timeout: 15_000 })

    const shareBtn = page.getByRole('button', { name: /partager/i }).first()
    await expect(shareBtn).toBeVisible()
    await shareBtn.click()

    await expect(page.getByRole('dialog').first()).toBeVisible({ timeout: 5_000 })
  })
})
