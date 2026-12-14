// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — partage de lien : round-trip d'ÉTAT (Epic 17, story 17-7, AC-7.11).
 *
 * Sans DB : `withFicheBypass` (garde SSR signée) + mocks `page.route` (`/stats`,
 * `/identite`, `/territoires`). Une URL fiche PORTEUSE D'ÉTAT (filtres + `?stats=`) :
 *   - restaure les chips de filtres au montage (injection d'état initial, AC-7.2) ;
 *   - le bouton « Lien » re-produit une URL ÉQUIVALENTE depuis l'état restauré (AC-7.1).
 *
 * Restauration CLIENT-SIDE sur matière mockée (le re-fetch DB réel n'est pas requis).
 * CI = source de vérité. `withFicheBypass` TOUJOURS avant `goto`.
 *
 * @story epic17-7-durcissement-parite-e2e
 * @depends-on src/lib/fiches/ficheShareState.ts
 * @depends-on src/store/FicheStoreProvider.tsx (restoreFromUrl)
 * @depends-on src/components/fiche-taxon/FicheActionsBar.tsx (generateFicheShareLink état)
 * @invariant data-testid="fiche-filtres" (chips restaurés) + bouton « Copier le lien de la fiche »
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_ESPECES, withFicheBypass, mockEspeceClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS, PHENO_CROSS, KPI_NB_OBS_CROSS } from './ficheFiltresFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes

/** Navigue ; skip propre si le gate `site_access` redirige vers /acces. */
async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('17-7 — partage de lien : round-trip d’état', () => {
  test('URL porteuse d’état → chips restaurés + bouton Lien re-produit l’URL', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)

    // URL porteuse d'état : mois 5 (Mai) + territoire Abbeville (80004) + ordre des stats.
    const stateUrl = `/espece/${ESP.cdRef}?mois=5&lieu=80004&stats=phenologie,fiche.kpi`
    if (!(await gotoOrSkip(page, stateUrl))) return

    await expect(page.getByText('Vulpes vulpes').first()).toBeVisible({ timeout: 15_000 })

    // AC-7.2 — chips de filtres restaurés depuis l'URL (injection d'état initial au montage).
    await expect(page.getByTestId('fiche-filtres')).toBeVisible()
    // story 18-21 — MOIS = dropdown partagé : le contrôle restauré AFFICHE « Mai » dans son trigger
    // (label condensé `CustomSelect`), preuve que le filtre temporel est bien réinjecté depuis l'URL.
    await expect(page.getByRole('combobox', { name: "Mois d'observation" })).toContainText('Mai')
    // Pastille mois + pastille territoire présentes (boutons de retrait = preuve robuste, ≠ &nbsp;).
    await expect(page.getByRole('button', { name: 'Retirer le filtre mois' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Retirer le filtre territoire Abbeville' })).toBeVisible()

    // AC-7.1 — le bouton « Lien » encode l'état restauré : l'URL copiée re-porte les params.
    await page.getByRole('button', { name: 'Copier le lien de la fiche' }).click()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(copied).toContain(`/espece/${ESP.cdRef}`)
    expect(copied).toContain('mois=5')
    expect(copied).toContain('lieu=80004')
    expect(copied).toContain('stats=phenologie')
  })

  test('URL nue → bouton Lien produit l’URL canonique (non-régression stateless)', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    await expect(page.getByText('Vulpes vulpes').first()).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: 'Copier le lien de la fiche' }).click()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    // Aucun filtre actif ⇒ URL canonique nue (aucun query param d'état).
    expect(copied).toMatch(new RegExp(`/espece/${ESP.cdRef}$`))
  })
})
