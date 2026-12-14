// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — vider le chipset utilisateur NE décroche PAS les blocs éditoriaux
 * (prep-postEpic15-3 — AC5/AC6/AC7 : LE test qui verrouille le modèle 2 niveaux).
 *
 * Sans DB (bypass `obs_e2e_bypass`). Preuve de la séparation STRUCTURELLE : la famille
 * éditoriale admin-only (« Position taxonomique »…) ne passe pas par `visibleStats`/
 * `statsOrder` — un « Tout effacer » du chipset (qui vide la famille analytique : KPI,
 * phéno, top, carte, LR) ne peut PAS la masquer. Le placeholder analytique D4 apparaît,
 * la carte analytique disparaît, mais « Section Position taxonomique » reste montée.
 *
 * @story prep-postepic15-3-registre-toggleable-deux-niveaux
 * @invariant aria-label="Section Position taxonomique" (bloc éditorial admin-only)
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_ESPECES, withFicheBypass, mockEspeceClientAPIs } from './fixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('Éditoriaux montés malgré chipset vidé (AC5/AC6)', () => {
  test('« Tout effacer » vide l’analytique mais « Position taxonomique » reste montée', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { espece: ESP })

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    // État initial : chipset + carte analytique + bloc éditorial montés.
    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('region', { name: "Section Carte d'occurrence" })).toBeVisible()
    const positionTaxo = page.getByRole('region', { name: 'Section Position taxonomique' })
    await expect(positionTaxo).toBeVisible()

    // Vider tout le chipset utilisateur — scopé au chipset : la zone Filtres porte son
    // propre « Tout effacer (les filtres) » quand un filtre est actif (prep-postEpic15-5).
    await chipset.getByRole('button', { name: 'Tout effacer' }).click()

    // La famille ANALYTIQUE est vidée : carte disparue + placeholder D4 affiché.
    await expect(page.getByRole('region', { name: "Section Carte d'occurrence" })).toHaveCount(0)
    await expect(page.getByText(/Aucune statistique affichée/i)).toBeVisible()

    // La famille ÉDITORIALE reste MONTÉE — preuve de la séparation structurelle 2 niveaux.
    await expect(positionTaxo).toBeVisible()
  })
})
