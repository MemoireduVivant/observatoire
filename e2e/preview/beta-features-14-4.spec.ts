// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — features beta, chemin par DÉFAUT (Epic 14, story 14-4).
 *
 * Ce que ce spec prouve et que l'unitaire ne peut pas : que la chaîne COMPLÈTE tient sur un vrai
 * serveur — RSC (`resolveBetaFeatures`) → props → store → provider (`gateTabs`) → onglets rendus.
 * L'unitaire mocke le store et ne voit donc jamais l'hydratation ; c'est précisément le maillon
 * où un flag peut se perdre (prop oubliée, signature anti-stale incomplète) sans qu'aucun test
 * unitaire ne rougisse.
 *
 * Sans DB : mocks `page.route` [Source: e2e/README.md]. Le serveur n'a AUCUNE base ⇒ le résolveur
 * part en fail-open et retombe sur son défaut. C'est exactement le scénario que la story vise :
 * OFF partout, jamais un throw, jamais une page cassée (D7). Le pendant « beta ON » vit dans
 * `e2e/beta-on/` (serveur dédié `BETA_PDF=1`, cf. playwright.beta-on.config.ts) : `BETA_*` est une
 * env de PROCESSUS SERVEUR, un seul webServer ne peut pas servir les deux états.
 *
 * ⚠️ Serveur BAC À SABLE (`playwright.preview.config.ts`) : la modale Partager n'existe que si le
 * partage est activé, et `withCleanPreview` ne l'active que là. `beta_features` est pourtant une
 * clé prévisualisable : le payload de `withCleanPreview` ne la porte pas, et le défaut reste OFF.
 * Ne pas l'y ajouter, ces tests ne prouveraient plus le défaut.
 *
 * @story 14-4-systeme-features-beta
 * @depends-on src/lib/betaFeatures.ts
 * @depends-on src/components/share/ShareContext.tsx (gateTabs — LE point de branchement)
 * @depends-on src/utils/shareExportHelpers.ts (TAB_BETA_FLAG)
 * @invariant instance vierge ⇒ exactement « Partager » · « Données », aucun badge « Bêta »
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, withCleanPreview } from '../helpers/mock-api'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const TERRITOIRE_URL = withCleanPreview(`/territoire/${TYPE}/${CODE}`)

/** Ouvre la modale sur l'onglet Partager (onglet par défaut). */
async function openPartager(page: Page) {
  await page.getByTitle(/Partager/i).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible({ timeout: 10_000 })
  return dialog
}

test.describe('14-4 — features beta : défaut OFF', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
    await page.goto(TERRITOIRE_URL)
    await expect(page.getByText('Turdus merula').first()).toBeVisible({ timeout: 15_000 })
  })

  test('AC1 — instance vierge ⇒ exactement 2 onglets : Partager · Données', async ({ page }) => {
    const dialog = await openPartager(page)

    // `exact: true` : sans lui, « Partager » matche aussi le tiroir « Autres façons de partager ».
    await expect(dialog.getByRole('button', { name: 'Partager', exact: true })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Données', exact: true })).toBeVisible()

    // Le scellement du « jamais 3 » annoncé par 14-3.
    //
    // ⚠️ `/^PDF/` et NON `{ name: 'PDF', exact: true }` — sinon l'assertion est vacuously green.
    // Un onglet beta RENDU porte son badge DANS le `<button>` ⇒ son nom accessible est
    // « PDF Bêta » (c'est pourquoi `e2e/beta-on/` matche déjà en `/^PDF/`). Avec `exact: true`,
    // le locator ne peut donc JAMAIS le trouver : le compte resterait 0 même gate supprimé, et
    // ce test — celui qui porte l'AC central de la story — passerait au vert sur la régression
    // qu'il est censé attraper. Le préfixe le rend à nouveau capable d'échouer.
    await expect(dialog.getByRole('button', { name: /^PDF/ })).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: /^Fiche synthèse/ })).toHaveCount(0)
  })

  test('AC8 — aucun badge « Bêta » quand aucune beta n’est servie', async ({ page }) => {
    const dialog = await openPartager(page)
    await expect(dialog.getByText('Bêta')).toHaveCount(0)
  })

  // AC9 — le gate vaut aussi à la CONSOMMATION du lien, pas seulement à sa production.
  //
  // `gateOptions` ne ferme que le toggle de l'Étage 2 (produire un lien de présentation). Un
  // `?view=present` fabriqué ailleurs — autre instance, dev avec `BETA_PRESENTATION=1`, URL tapée —
  // arrive par la porte de derrière : sans garde à la lecture, il sert la capacité en test sur une
  // instance qui ne l'a jamais activée, soit exactement le sinistre que la story existe pour
  // empêcher. Ce serveur n'a aucune DB ⇒ `presentation` est au défaut OFF : la bannière ne doit pas
  // paraître, et le lien reste simplement non honoré.
  test('AC9 — ?view=present n’est pas honoré quand la beta `presentation` est OFF', async ({ page }) => {
    await page.goto(withCleanPreview(`/territoire/${TYPE}/${CODE}?view=present`))
    await expect(page.getByText('Turdus merula').first()).toBeVisible({ timeout: 15_000 })

    // La page vit (le lien inconnu ne casse rien) — mais la capacité beta n'est pas servie.
    await expect(page.getByText('Ce lien est prévu en mode présentation')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Lancer' })).toHaveCount(0)
  })

  test('AC3 — sans DB, la page vit : le parcours 90 % reste intact', async ({ page }) => {
    // Sentinelle du fail-open (D7) : le résolveur part en catch (aucune base). S'il throwait au
    // lieu de replier sur OFF, la page entière casserait — et ce test le verrait, là où un test
    // unitaire sur le résolveur ne prouve que le résolveur.
    const dialog = await openPartager(page)
    await expect(dialog.getByRole('button', { name: /copier le lien/i })).toBeVisible()
  })
})
