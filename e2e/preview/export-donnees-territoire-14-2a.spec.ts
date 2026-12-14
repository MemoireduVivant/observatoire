// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests E2E — onglet « Données » de la modale Partager / Exporter (story 14-2a, commit 5).
 *
 * Comble les trous #4/#5 du cadrage Epic 14 §8ter : aucun E2E ne cliquait les exports de
 * données. Ces chemins passent par des effets de bord (Blob, jszip, route serveur GPKG) que
 * les tests unitaires mockent — ils ne prouvaient donc rien sur le refactor `ShareContext`.
 *
 * Ce que ce spec verrouille après l'extraction : le tronc, désormais alimenté par le
 * `ShareWorld` du `TerritoireShareProvider`, produit toujours des exports cliquables et
 * téléchargeables (CSV/XLSX/ZIP côté client, GPKG côté serveur).
 *
 * ⚠️ 14-3 (AC11) : l'onglet est passé d'une colonne de 4 boutons à une GRILLE 2×2 de cartes, et
 * son bandeau dit « Export du périmètre actuel » (ex-« Export des données »). Les locators sont
 * adaptés en conséquence — les 4 téléchargements restent exercés, c'est tout ce qui compte ici :
 * la refonte est de présentation, les handlers sont inchangés.
 *
 * ⚠️ Serveur BAC À SABLE (`playwright.preview.config.ts`) : le bouton « Télécharger » n'existe que
 * si le téléchargement est activé, et `withCleanPreview` ne l'active que là.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, withCleanPreview } from '../helpers/mock-api'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const TERRITOIRE_URL = withCleanPreview(`/territoire/${TYPE}/${CODE}`)

/** Ouvre la modale sur l'onglet Données via le bouton « Télécharger » du header. */
async function openDonneesTab(page: Page) {
  // Le bouton header pose déjà initialTab='donnees' (TerritoirePageClient.tsx:456).
  await page.getByTitle('Ouvrir les options de téléchargement (CSV, XLSX, GPKG, ZIP)').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  // 14-12 (D4) — le bandeau est réactif au périmètre : « Export du périmètre actuel » (mode filtré)
  // OU « Export du territoire entier » (mode entier, défaut sans filtre actif). On accepte les deux.
  await expect(dialog.getByRole('heading', { name: /Export du (périmètre actuel|territoire entier)/ })).toBeVisible()
  return dialog
}

test.describe('Modale Partager/Exporter — onglet Données (14-2a)', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
    // GPKG : route serveur (better-sqlite3) — mockée en binaire pour rester sans DB.
    await page.route(
      (url) => url.pathname.includes('/api/territoires/gpkg'),
      (route) => route.fulfill({
        status: 200,
        contentType: 'application/geopackage+sqlite3',
        body: Buffer.from('GPKG-mock-binary'),
      })
    )
    await page.goto(TERRITOIRE_URL)
    // Attendre que les espèces mockées soient chargées (exports désactivés sinon).
    await expect(page.getByText('Turdus merula').first()).toBeVisible({ timeout: 15_000 })
  })

  // Locators par RÔLE depuis 14-3 : dans la grille 2×2, chaque format apparaît DEUX fois (titre
  // de carte + libellé du bouton). Un `getByText(/GPKG/i).first()` attraperait le titre, qui
  // n'est pas cliquable — le test passerait au vert sans jamais exercer le téléchargement.
  test('CSV — le clic déclenche un téléchargement', async ({ page }) => {
    const dialog = await openDonneesTab(page)
    const downloadPromise = page.waitForEvent('download', { timeout: 15_000 })
    await dialog.getByRole('button', { name: 'Télécharger CSV' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.csv$/)
  })

  test('XLSX — le clic déclenche un téléchargement', async ({ page }) => {
    const dialog = await openDonneesTab(page)
    const downloadPromise = page.waitForEvent('download', { timeout: 20_000 })
    await dialog.getByRole('button', { name: 'Télécharger XLSX' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.xlsx$/)
  })

  test('GPKG — le clic appelle la route serveur et télécharge', async ({ page }) => {
    const dialog = await openDonneesTab(page)
    const requestPromise = page.waitForRequest((r) => r.url().includes('/api/territoires/gpkg'), { timeout: 15_000 })
    const downloadPromise = page.waitForEvent('download', { timeout: 20_000 })
    await dialog.getByRole('button', { name: 'Télécharger GPKG' }).click()
    await requestPromise
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.gpkg$/)
  })

  test('ZIP — le dossier complet se génère et se télécharge', async ({ page }) => {
    const dialog = await openDonneesTab(page)
    const downloadPromise = page.waitForEvent('download', { timeout: 60_000 })
    await dialog.getByRole('button', { name: 'Télécharger le dossier complet (.zip)' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.zip$/)
  })

  // AC11 (14-3) — le bandeau dit ce qu'il SAIT (nombre de taxons exact), jamais un poids inventé.
  // D13a : aucune source ne donne le poids avant de générer le blob ; l'afficher serait un chiffre
  // faux présenté comme un fait.
  test('AC11 — bandeau : taxons annoncés, AUCUNE estimation de poids', async ({ page }) => {
    const dialog = await openDonneesTab(page)
    await expect(dialog.getByText(/\d+ taxons/)).toBeVisible()
    await expect(dialog.getByText(/~\s*\d+(\.\d+)?\s*(Ko|Mo|Go)/i)).toHaveCount(0)
  })
})
