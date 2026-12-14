// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — navigation DESCENDANTE in-fiche « Sous-groupes de ce(tte) {rang} »
 * (Story prep-postepic17-8, AC-8.1/8.2/8.3/8.4).
 *
 * Vérifie :
 *   - sur une fiche CLASSE (Aves), le bloc liste des LIENS vers `/taxon/ordre/…`,
 *     présent MÊME en mode volumineux (donneesVolumineuses:true, AC-8.3) ;
 *   - chaque lien porte `?from=` (propagation whitelistée, AC-8.1) ;
 *   - AUCUN `role="radiogroup"`/`radio` dans le bloc (navigation ≠ filtre, AC-8.4) ;
 *   - sur une fiche FAMILLE (Canidae), le bloc est ABSENT (plafond, AC-8.2).
 *
 * Sans DB : `withFicheBypass` + mocks `page.route` (route `/enfants` mockée via
 * `mockTaxonClientAPIs({ enfants })`). CI = source de vérité.
 *
 * @story prep-postepic17-8-navigation-descendante-supra
 * @invariant data-testid="fiche-sous-groupes-descente"
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const AVES = FIXTURES_TAXONS_SUPRA.aves       // classe, cd_ref 185961
const CANIDAE = FIXTURES_TAXONS_SUPRA.canidae // famille, cd_ref 186214

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('prep-postepic17-8 — navigation descendante (bloc « Sous-groupes »)', () => {
  test('classe volumineuse (Aves) → bloc présent, liens /taxon/ordre/…?from=, pas de radiogroup', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, AVES.rang, AVES.cdRef, {
      // Volumineux ⇒ axes grain-ligne indisponibles, MAIS la descente reste présente (AC-8.3).
      stats: { nbObs: 250_000, donneesVolumineuses: true },
      enfants: [
        { nom: 'Passeriformes', cdRef: 3000, nbObs: 80_000, nbEspeces: 120 },
        { nom: 'Anseriformes', cdRef: 2500, nbObs: 20_000, nbEspeces: 30 },
      ],
    })
    // Matière territoriale servie : non mockée, `/territoires` part au serveur sans base, qui la
    // compile à froid ; la fiche reste alors sur « Chargement des données… » au-delà du délai
    // (1 échec sur 3 passes mesuré le 2026-10-05).
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${AVES.rang}/${AVES.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    const bloc = page.getByTestId('fiche-sous-groupes-descente')
    await expect(bloc).toBeVisible()

    // AC-8.1 — LIEN vers la fiche ordre enfant, avec ?from= propagé. Le nom ACCESSIBLE porte le
    // nom français (« Voir la fiche ordre Passereaux (…) », `translateTaxonLabel`, `5273ad7e`) ;
    // le texte visible reste le nom latin.
    const lien = bloc.getByRole('link', { name: /Passereaux/ })
    await expect(lien).toBeVisible()
    const href = await lien.getAttribute('href')
    expect(href).toContain('/taxon/ordre/3000')
    expect(href).toContain('from=')

    // AC-8.4 — navigation, JAMAIS un contrôle de filtre.
    await expect(bloc.getByRole('radiogroup')).toHaveCount(0)
    await expect(bloc.getByRole('radio')).toHaveCount(0)
    await expect(bloc.getByRole('link')).toHaveCount(2)
  })

  test('fiche famille (Canidae) → bloc descente ABSENT (plafond, enfant = genre)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, CANIDAE.rang, CANIDAE.cdRef, {
      especes: [{ cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 1200 }],
      // enfants par défaut [] — de toute façon le composant rend null sur famille.
    })
    // Matière territoriale servie : non mockée, `/territoires` part au serveur sans base, qui la
    // compile à froid ; la fiche reste alors sur « Chargement des données… » au-delà du délai
    // (1 échec sur 3 passes mesuré le 2026-10-05).
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${CANIDAE.rang}/${CANIDAE.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('fiche-sous-groupes-descente')).toHaveCount(0)
  })
})
