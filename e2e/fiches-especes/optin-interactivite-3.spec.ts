// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — opt-in conscient à l'interactivité en mode dégradé volume (story opt-in #3, AC2/AC4).
 *
 * Prouve SANS DB le réarmement RUNTIME : un taxon `donneesVolumineuses:true` (mais NON `tooLarge`,
 * donc la VM `/territoires` sert lieu/mois/année) part en LECTURE SEULE STRICTE (18-42) — bandeau
 * honnête + bouton sobre « Activer les filtres », barre de filtres collapsée. Un clic sur le bouton
 * lève la lecture seule : le bandeau s'efface et la barre de filtres (combobox Mois) apparaît.
 *
 * Le masquage par tenant (AC5) et le re-calcul serveur (AC7) sont couverts par les tests unitaires
 * (`FicheTaxonDegradeBandeau`, `taxons-stats-annee-min`) — non rejouables fidèlement sans DB ici.
 *
 * Sans DB : `withFicheBypass` + mocks `page.route`. CI = source de vérité.
 *
 * @story backlog-fiche-optin-3-bouton-optin-conscient
 * @invariant data-testid="fiche-optin-bouton"
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS, PHENO_CROSS } from './ficheFiltresFixtures'

const TAX = FIXTURES_TAXONS_SUPRA.canidae

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('story opt-in #3 — bouton « Activer les filtres » (réarmement runtime)', () => {
  test('dégradé volume ⇒ lecture seule + bouton ; clic ⇒ barre de filtres révélée', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      // nb_obs élevé + drapeau volume ⇒ lecture seule stricte (override désarmé par défaut).
      stats: { nbObs: 250_000, donneesVolumineuses: true, pheno: PHENO_CROSS },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 150_000 },
        { cdRef: 60577, nomValide: 'Canis lupus', nbObs: 100_000 },
      ],
    })
    // Matière territoires servie (NON tooLarge) ⇒ lieu/mois/année disponibles une fois l'opt-in armé.
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    // AC2 — état initial : bandeau honnête + bouton sobre, barre de filtres ABSENTE (lecture seule).
    await expect(page.getByTestId('fiche-trop-large')).toBeVisible()
    const bouton = page.getByTestId('fiche-optin-bouton')
    await expect(bouton).toBeVisible()
    await expect(page.getByTestId('fiche-filtres')).toHaveCount(0)

    // AC4 — clic sur l'opt-in : le bandeau s'efface, la barre de filtres prend le relais.
    await bouton.click()
    await expect(page.getByTestId('fiche-trop-large')).toHaveCount(0)
    await expect(page.getByTestId('fiche-filtres')).toBeVisible({ timeout: 15_000 })
    // story 18-21 — MOIS = dropdown partagé (`MonthSelect`) : combobox présent dans la barre.
    await expect(page.getByRole('combobox', { name: "Mois d'observation" })).toBeVisible()
  })
})
