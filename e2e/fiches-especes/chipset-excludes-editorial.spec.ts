// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — le chipset utilisateur n'expose QUE les visus analytiques (prep-postEpic15-3 — AC7).
 *
 * Verrouille le modèle de contrôle à 2 niveaux côté UI, sans DB (bypass `obs_e2e_bypass`) :
 * `FicheStatsToggle` ne rend un chip que pour les entrées `userToggleable:true` (KPI, phéno,
 * carte, + détail des statuts sur espèce) — JAMAIS pour les blocs éditoriaux admin-only
 * (« À propos », « Répartition mondiale », « En images », « Position taxonomique » —
 * « En quelques mots » scindé en 2 demi-écrans par 16-10).
 *
 * Couvre espèce (5 chips analytiques) ET taxon supra (pas de détail des statuts).
 *
 * Libellés tenus à jour le 2026-10-05 (backlog-e2e-reprise-2-fiches) : « Top territoires » a quitté
 * le registre avec 16-11 (`8ed5feb1`, suppression de `TopTerritoiresBar`), « Statut Liste Rouge »
 * avec `602febc3` (2026-08-06, l'encart doublait le tableau « Détail des statuts »). Sur la fiche
 * espèce, le calendrier des observations est entré dans les visus affichées par défaut.
 *
 * @story prep-postepic15-3-registre-toggleable-deux-niveaux
 * @invariant data-testid="fiche-stats-toggle" (conteneur du chipset)
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_ESPECES, FIXTURES_TAXONS_SUPRA, withFicheBypass, mockEspeceClientAPIs, mockTaxonClientAPIs } from './fixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
const TAX = FIXTURES_TAXONS_SUPRA.canidae

const EDITORIAL_LABELS = ['À propos', 'Répartition mondiale', 'En images', 'Position taxonomique']

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('Chipset utilisateur — exclut les blocs éditoriaux (AC7)', () => {
  test('fiche ESPÈCE : 5 chips analytiques, aucun libellé éditorial', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { espece: ESP })

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // Les visus analytiques sont présentes comme chips.
    for (const label of ['Chiffres clés', 'Phénologie', 'Calendrier des observations', "Carte d'occurrence", 'Détail des statuts']) {
      await expect(chipset.getByText(label, { exact: true })).toBeVisible()
    }
    // AUCUN libellé éditorial dans le chipset.
    for (const label of EDITORIAL_LABELS) {
      await expect(chipset.getByText(label, { exact: true })).toHaveCount(0)
    }
  })

  test('fiche TAXON SUPRA : chips analytiques (pas de détail des statuts), aucun libellé éditorial', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {})

    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    for (const label of ['Chiffres clés', 'Phénologie', 'Carte d\'occurrence', 'Espèces de ce taxon']) {
      await expect(chipset.getByText(label, { exact: true })).toBeVisible()
    }
    // Le détail des statuts est espèce-only → absent du chipset supra.
    await expect(chipset.getByText('Détail des statuts', { exact: true })).toHaveCount(0)
    for (const label of EDITORIAL_LABELS) {
      await expect(chipset.getByText(label, { exact: true })).toHaveCount(0)
    }
  })
})
