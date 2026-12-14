// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests E2E — Fiche territoire (epic 2)
 *
 * Story 7-33 — `withCleanPreview()` force un AdminConfig propre côté server
 * pour stabiliser le state initial du dashboard (cf. dashboards.spec.ts).
 */
import { test, expect } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM, withCleanPreview } from './helpers/mock-api'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const TERRITOIRE_URL = withCleanPreview(`/territoire/${TYPE}/${CODE}`)

test.describe('Fiche territoire (epic 2)', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
    await page.goto(TERRITOIRE_URL)
  })

  // ─── Chargement ──────────────────────────────────────────────────────────────

  test('la page se charge et affiche le nom de la zone', async ({ page }) => {
    await expect(page.getByText(MOCK_ZONE_NOM)).toBeVisible()
  })

  test('affiche le type de territoire "ZNIEFF Type I"', async ({ page }) => {
    await expect(page.getByText(/ZNIEFF/i).first()).toBeVisible()
  })

  // ─── Stats ───────────────────────────────────────────────────────────────────

  test('affiche les labels Observations et Espèces', async ({ page }) => {
    await expect(page.getByText('Observations').first()).toBeVisible()
    await expect(page.getByText('Espèces').first()).toBeVisible()
  })

  // ─── Tableau des espèces ─────────────────────────────────────────────────────

  test('le tableau des espèces liste les espèces mockées', async ({ page }) => {
    // Attendre que les données async soient chargées
    await expect(page.getByText('Turdus merula').first()).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Passer domesticus').first()).toBeVisible()
    // Nom vernaculaire : "lg:hidden" sur le div mobile → cibler la cellule <td> de la table desktop
    await expect(page.locator('td').filter({ hasText: 'Merle noir' }).first()).toBeVisible()
    await expect(page.locator('td').filter({ hasText: 'Moineau domestique' }).first()).toBeVisible()
  })

  test('le tableau contient le header "Espèce" ou similaire', async ({ page }) => {
    await expect(page.getByText('Turdus merula').first()).toBeVisible({ timeout: 15_000 })
    // Story 7-33 : cibler les <th> ou <h3> pour éviter <span class="invisible"
    // aria-hidden="true">Rechercher une espèce</span> (placeholder mesure layout)
    // qui matche en premier sur `getByText(/espèce|Espèce/i)`.
    // Restreindre au scope `table th` : les <h3> de dashboards adjacents
    // ('Distribution individuelle espèces', 'Profil biodiversité espèces'…)
    // matcheraient sinon en premier via .first().
    const heading = page.locator('table th').filter({ hasText: /espèce/i })
    await expect(heading.first()).toBeVisible()
  })

  // ─── Filtres ─────────────────────────────────────────────────────────────────

  test('la barre de filtres est présente', async ({ page }) => {
    // Le FilterBar contient toujours "Filtres" ou des boutons de filtre
    await expect(page.getByText(/filtres/i).first()).toBeVisible({ timeout: 10_000 })
  })

  // ─── Navigation ──────────────────────────────────────────────────────────────

  test('le bouton retour ramène à la page d\'accueil', async ({ page }) => {
    // Attendre que la page soit chargée
    await expect(page.getByText(MOCK_ZONE_NOM)).toBeVisible()

    // Bouton retour (arrow, "Retour", "Accueil" ou lien href="/territoires")
    const backBtn = page.getByRole('button', { name: /retour|accueil/i })
      .or(page.locator('a[href="/territoires"]').first())
      .or(page.getByRole('link', { name: /retour|accueil/i }))
    await backBtn.first().click()

    // `trailingSlash: true` (next.config.js) → l'URL canonique porte le slash final
    // (`/territoires/`). Regex tolérante (Story 10-10 : 1ʳᵉ exécution Playwright du
    // patch 10-9, dont le run était reporté « → 10-10 »).
    await expect(page).toHaveURL(/\/territoires\/?$/)
  })

  // ─── Partage ─────────────────────────────────────────────────────────────────
  // Les deux tests du bouton Partager vivent dans `e2e/preview/territoire-partage.spec.ts`
  // depuis le 2026-10-05 : le bouton n'existe que si le partage est activé, ce que
  // `withCleanPreview` ne fait que sur le serveur bac à sable
  // (story `backlog-e2e-reprise-1-preview-inerte`).
})

// ─── Autres types de territoire ──────────────────────────────────────────────

test.describe('Types de territoire epic 2 — chargement sans erreur', () => {
  const types = [
    { type: 'ens',  label: 'Espaces' },
    { type: 'pnr',  label: 'Parcs'   },
    { type: 'epci', label: 'Intercom' },
  ]

  for (const { type, label } of types) {
    test(`fiche ${type} se charge et affiche le nom de la zone`, async ({ page }) => {
      await mockTerritoireAPIs(page, type, MOCK_ZONE_CODE)
      await page.goto(withCleanPreview(`/territoire/${type}/${MOCK_ZONE_CODE}`))
      await expect(page.getByText(MOCK_ZONE_NOM)).toBeVisible({ timeout: 15_000 })
    })
  }
})
