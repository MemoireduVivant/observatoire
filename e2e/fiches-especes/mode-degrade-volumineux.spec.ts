// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — mode dégradé « taxon trop volumineux » : lecture seule stricte (story 18-42) + opt-in (#3).
 *
 * KPI mocké `donneesVolumineuses:true` (nb_obs > seuil 17-2) ⇒ le dataset grain-ligne n'est PAS
 * fetché. Depuis 18-42, le dégradé volume part en LECTURE SEULE STRICTE (l'ancien bandeau 17-7
 * « axes lourds désactivés mais Phase 1 active » mentait : pas de re-dérivation client possible).
 * On vérifie la dégradation HONNÊTE révisée :
 *   - bandeau HONNÊTE `FicheTropLargeNotice` présent (volume explicite, pas masquage muet) ;
 *   - barre de filtres ABSENTE (aucune affordance cliquable inerte) + axe taxo grain-ligne absent ;
 *   - bouton opt-in « Activer les filtres » proposé (#3) → son clic révèle la barre de filtres.
 *
 * Sans DB : `withFicheBypass` + mocks `page.route`. CI = source de vérité.
 *
 * @story backlog-fiche-optin-3-bouton-optin-conscient
 * @invariant data-testid="fiche-trop-large" + data-testid="fiche-optin-bouton"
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

test.describe('18-42 / opt-in #3 — mode dégradé volume : lecture seule stricte + opt-in', () => {
  test('KPI donneesVolumineuses:true → notice honnête + barre absente + opt-in révèle la barre', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      // nb_obs élevé + drapeau volume ⇒ dégradation AVANT fetch grain-ligne.
      stats: { nbObs: 250_000, donneesVolumineuses: true, pheno: PHENO_CROSS },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 150_000 },
        { cdRef: 60577, nomValide: 'Canis lupus', nbObs: 100_000 },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    // Bandeau HONNÊTE présent (volume explicite, pas masquage muet).
    const notice = page.getByTestId('fiche-trop-large')
    await expect(notice).toBeVisible()
    await expect(notice).toContainText(/dépasse le seuil/i)

    // Lecture seule stricte : axe taxo grain-ligne ABSENT + barre de filtres collapsée.
    await expect(page.getByTestId('fiche-affiner-taxo')).toHaveCount(0)
    await expect(page.getByTestId('fiche-filtres')).toHaveCount(0)

    // opt-in #3 — bouton proposé ; son clic révèle la barre de filtres (lieu/mois/année).
    const bouton = page.getByTestId('fiche-optin-bouton')
    await expect(bouton).toBeVisible()
    await bouton.click()
    await expect(page.getByTestId('fiche-filtres')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('combobox', { name: "Mois d'observation" })).toBeVisible()
  })
})
