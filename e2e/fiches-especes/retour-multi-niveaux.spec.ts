// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — AC-T5 de la story `backlog-retour-fiche-monde-intrinseque` (S3 / D6).
 *
 * Rejoue LITTÉRALEMENT le parcours signalé par le porteur :
 *
 *   /especes → fiche espèce → clic d'un rang du fil d'Ariane → retour → retour
 *
 * Avant cette story, le dernier « retour » atterrissait sur **l'accueil TERRITOIRE**,
 * un monde par lequel le visiteur n'était jamais passé. Deux fautes s'y additionnaient :
 * le repli codé en dur sur `/territoires` (S1), et la perte du contexte au premier
 * maillon (S3).
 *
 * ⭐ **Pourquoi un E2E ICI et un seul.** Le reste de la story se prouve unitairement
 * (le serveur Playwright tourne sans DB : les branches de périmètre `app_mode` sont
 * structurellement inatteignables — précédent du shim `share_menu` et de
 * `default_world`). Ce qui n'est PAS couvrable en unitaire, c'est la CHAÎNE : un test
 * sur `ficheCanonicalPath` peut être vert avec le fil débranché du composant, exactement
 * comme les providers `maxZoom` l'ont montré. On asserte donc l'URL **et** le libellé à
 * CHAQUE cran — le libellé parce que c'est lui qui mentait (S2), l'URL parce que c'est
 * elle qui téléportait (S1).
 *
 * Sans DB : `/especes` fail-open (catalogue mocké) ; les fiches sont débloquées par le
 * bypass serveur signé `withFicheBypass(page)`, posé AVANT le `goto`. Cf. e2e/README.md.
 *
 * @story backlog-retour-fiche-monde-intrinseque
 * ⚠️ **Un `@depends-on` PAR LIGNE.** Le parser de la sentinelle est
 * `matchAll(/@depends-on\s+(\S+)/g)` : il ne retient qu'UN chemin par occurrence.
 * Deux chemins séparés sur la même ligne ⇒ le second n'entre jamais dans
 * `watchedFiles`, son entrée du contrat de lignage est morte, et la garde est
 * verte pour rien. Faute muette : rien ne signale un fichier non surveillé.
 *
 * @depends-on src/lib/backNavigation.ts (resolveBack)
 * @depends-on src/lib/ficheRoutes.ts (ficheCanonicalPath)
 * @invariant data-testid="fiche-back-link" (adressabilité du bouton retour, story prep-postepic10-5)
 */
import { test, expect } from '@playwright/test'
import { gotoEspeces } from './catalogueHelpers'
import {
  FIXTURES_ESPECES,
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
} from './fixtures'

test.use({ viewport: { width: 1440, height: 900 } })

const ESP = FIXTURES_ESPECES.vulpesVulpes // 60585 — Renard roux
const CLASSE_CD_REF = ESP.cdRefAncetres.classe // 186206 — Mammalia, servi par le bypass

test.describe('S3/D6 — chaque retour défait exactement le dernier saut', () => {
  test('/especes → renard → Mammifères → retour → retour → /especes', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { espece: ESP })
    await mockTaxonClientAPIs(page, 'classe', CLASSE_CD_REF)

    // ── Saut 1 : /especes → fiche espèce ────────────────────────────────────
    await gotoEspeces(page)
    await page.getByRole('link', { name: `Ouvrir la fiche de ${ESP.nomVern}` }).click()
    await expect(page).toHaveURL(new RegExp(`/espece/${ESP.cdRef}`))

    // Provenance constatée = la home espèces. Le libellé la NOMME, et surtout il ne
    // désigne plus « les territoires » au-dessus d'une destination `/especes` (S2).
    const retour = page.getByTestId('fiche-back-link')
    await expect(retour).toContainText(/Retour aux espèces/i)

    // ── Saut 2 : fiche espèce → fiche classe, via le fil d'Ariane ───────────
    // ⭐ Le maillon écrit la PAGE COURANTE dans son `?from=`, pas la provenance
    // héritée. C'est tout le correctif S3 : sans ça, le renard sortait de la chaîne
    // ici même, et le retour suivant sautait par-dessus lui.
    await page
      .getByRole('link', { name: new RegExp(`Voir la fiche classe`, 'i') })
      .first()
      .click()
    await expect(page).toHaveURL(new RegExp(`/taxon/classe/${CLASSE_CD_REF}`))
    await expect(page).toHaveURL(new RegExp(`from=%2Fespece%2F${ESP.cdRef}`))

    // ── Cran 1 : le retour ramène à l'ESPÈCE (et le dit) ────────────────────
    const retourTaxon = page.getByTestId('fiche-back-link')
    await expect(retourTaxon).toContainText(/Retour à l'espèce/i)
    await retourTaxon.click()
    await expect(page).toHaveURL(new RegExp(`/espece/${ESP.cdRef}`))

    // ── Cran 2 : plus de provenance ⇒ repli INTRINSÈQUE au monde espèce ─────
    // ⛔ Et le mot « Retour » n'est plus écrit : rien n'a été constaté à défaire (D5).
    const retourFinal = page.getByTestId('fiche-back-link')
    await expect(retourFinal).toContainText(/Toutes les espèces/i)
    await expect(retourFinal).not.toContainText(/Retour/i)
    await retourFinal.click()

    // ✅ Atterrissage sur le monde ESPÈCE — jamais `/territoires`.
    await expect(page).toHaveURL(/\/especes\/?$/)
    expect(page.url()).not.toContain('/territoires')
  })
})
