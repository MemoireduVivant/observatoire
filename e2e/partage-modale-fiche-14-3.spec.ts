// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E : la modale « Partager » refondue, côté FICHE (Epic 14, story 14-3, AC7).
 *
 * Détaché de `e2e/preview/partage-modale-14-3.spec.ts` le 2026-10-05 (story
 * `backlog-e2e-reprise-1-preview-inerte`) : le pendant territoire a besoin d'une configuration
 * d'instance (`?preview=`, serveur bac à sable), celui-ci non. Il reste donc dans la suite
 * principale, sur un tenant réel.
 *
 * Sans DB : `withFicheBypass` AVANT `goto` [Source: e2e/README.md]. CI = source de vérité.
 *
 * @story 14-3-refonte-agencement-degraissage-modale-partager
 * @depends-on src/components/share/shareWorld.ts (scopeLabels — AC7)
 */
import { test, expect } from '@playwright/test'
import { FIXTURES_ESPECES, withFicheBypass, mockEspeceClientAPIs } from './fiches-especes/fixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes

test.describe('14-3 — modale Partager (fiche)', () => {
  test('AC7 — sur une FICHE, la modale ne prononce jamais « Territoire » (dette D7 morte)', async ({ page }) => {
    // `withFicheBypass` TOUJOURS avant `goto` [Source: e2e/README.md].
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { espece: ESP })
    await page.goto(`/espece/${ESP.cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (page.url().includes('/acces')) {
      test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
      return
    }
    await expect(page.getByText('Vulpes vulpes').first()).toBeVisible({ timeout: 15_000 })

    await page.getByRole('button', { name: 'Partager cette fiche' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible({ timeout: 10_000 })

    // Le libellé vient de `world.scopeLabels` (D3) — c'est exactement ce que l'ex-test
    // « DETTE D7 » de 14-2b fossilisait à l'envers.
    await expect(dialog.getByRole('radio', { name: /vue filtrée/i })).toBeVisible()
    await expect(dialog.getByRole('radio', { name: /fiche complète/i })).toBeVisible()
    await expect(dialog.getByText(/territoire/i)).toHaveCount(0)
  })
})
