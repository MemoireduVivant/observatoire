// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — DW1 : round-trip `?from=/especes` (Story prep-postepic10-5, AC1/AC2).
 *
 * Verrouille la raison d'être de `FROM_HOME = /^\/(especes|territoires)$/` dans
 * `src/lib/parseFromHref.ts` : une fiche (espèce OU taxon) ouverte DEPUIS la home
 * espèce `/especes` injecte `?from=/especes` ; le bouton « Retour » doit ramener
 * sur `/especes` — et NON sur `/territoires` (mauvais axe). Tous les tests retour
 * existants partent d'origines `/territoire/*`, `/espece/*` ou `/taxon/*` : le
 * round-trip home n'était pas couvert. Une régression du whitelisting `FROM_HOME`
 * renverrait silencieusement vers `/territoires` → ce test la fait échouer.
 *
 * Oracle = URL (`toHaveURL(/\/especes\/?$/)`). On cible le bouton via le `data-testid`
 * additif `fiche-back-link` (seule modif `src/` de cette story).
 *
 * ⚠️ **Note historique — l'incohérence que ce fichier documentait est CORRIGÉE.** Il a
 * longtemps porté ici que `deriveBackLabel('/especes')` rendait « Retour aux territoires »
 * au-dessus d'une destination `/especes`, et que c'était « accepté par design ». Ça ne
 * l'était pas : c'était le symptôme S2, causé par DEUX chemins de calcul pour une seule
 * décision. Depuis `backlog-retour-fiche-monde-intrinseque`, destination et libellé
 * naissent du même objet (`resolveBack`) et le libellé est « Retour aux espèces ». Le
 * parcours à plusieurs sauts est couvert par `retour-multi-niveaux.spec.ts`.
 *
 * Sans DB : `/especes` fail-open (catalogue mocké) ; les fiches `/espece` /
 * `/taxon` sont débloquées par le bypass serveur signé `withFicheBypass(page)`
 * (posé AVANT le `goto`) + le mock des routes client (`mockEspeceClientAPIs` /
 * `mockTaxonClientAPIs`). Cf. e2e/README.md.
 *
 * La card taxon est promue via `focusTreeNode` (drill-escalier focus-map jusqu'à Canidae,
 * réalignement backlog-realign-tree-e2e).
 *
 * @story backlog-realign-tree-e2e
 * @depends-on src/components/dashboards/TreeTaxonomique.tsx
 * @invariant data-testid="node.<uid>" (adressabilité focus-map du drill jusqu'à Canidae)
 */
import { test, expect } from '@playwright/test'
import { gotoEspeces, focusTreeNode } from './catalogueHelpers'
import {
  FIXTURES_ESPECES,
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
} from './fixtures'

test.use({ viewport: { width: 1440, height: 900 } })

test.describe('DW1 — round-trip ?from=/especes', () => {
  test('CardEspece → fiche espèce → Retour → /especes', async ({ page }) => {
    const esp = FIXTURES_ESPECES.vulpesVulpes // 60585 — Renard roux
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, esp.cdRef, { espece: esp })
    await gotoEspeces(page)

    // Ouvre la fiche depuis la CardEspece (lien `?from=/especes` injecté par Zone5).
    const fiche = page.getByRole('link', { name: `Ouvrir la fiche de ${esp.nomVern}` })
    await expect(fiche).toBeVisible()
    await fiche.click()
    await expect(page).toHaveURL(new RegExp(`/espece/${esp.cdRef}`))
    await expect(page.getByRole('heading', { level: 1, name: esp.nomVern })).toBeVisible()

    // Retour → atterrit sur /especes (PAS /territoires). Oracle = URL (D5).
    await page.getByTestId('fiche-back-link').click()
    await expect(page).toHaveURL(/\/especes\/?$/)
  })

  test('card mise en avant taxon → fiche taxon → Retour → /especes', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, 'famille', 186214) // Canidae — servi par le bypass
    await gotoEspeces(page)
    await expect(page.getByText('Renard roux').first()).toBeVisible()

    // Drill-escalier focus-map jusqu'à Canidae (famille profonde) → card mise en avant
    // taxon → fiche (`?from=/especes`).
    await focusTreeNode(page, 'Animalia', 'Chordata', 'Mammalia', 'Carnivora', 'Canidae')
    const fiche = page.getByRole('link', { name: 'Ouvrir la fiche de Canidés' })
    await expect(fiche).toBeVisible()
    await fiche.click()
    await expect(page).toHaveURL(/\/taxon\/famille\/186214/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Canid/)

    // Retour → /especes, avec un libellé qui désigne enfin le même monde que sa cible. Depuis
    // `a7e6e6e0` (2026-10-01, filtres-especes story 1), l'état des filtres de l'accueil vit dans
    // l'adresse : le clic sur Canidae y a posé `famille=Canidae`, que `?from=` emporte et que le
    // retour restitue. On revient donc à la vue quittée, pas à un accueil nu.
    await page.getByTestId('fiche-back-link').click()
    await expect(page).toHaveURL(/\/especes\/?\?famille=Canidae$/)
  })
})
