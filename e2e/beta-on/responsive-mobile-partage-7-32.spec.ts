// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — Responsive mobile (story 7.32), AC4 : la barre d'onglets de la modale « Partager /
 * Exporter » sur un téléphone.
 *
 * ── Pourquoi ce fichier vit dans `e2e/beta-on/` (story `backlog-e2e-reprise-5-mobile-responsive`) ──
 * Ce test vivait dans `e2e/responsive-mobile.spec.ts`, sur le serveur de la suite principale.
 * Deux faits, mesurés le 2026-10-05, l'en ont sorti :
 *  1. Le partage territoire est coupé par `DEFAULT_ADMIN_CONFIG` et n'est rallumé que par
 *     `?preview=`, inerte hors bac à sable depuis BAS-1 : la modale n'existait pas, le clic sur
 *     « Partager » attendait 30 s.
 *  2. Sur le serveur bac à sable SANS `BETA_*`, la modale n'a que DEUX onglets (Partager,
 *     Données), et le test se sautait de lui-même sous son seuil de trois. Ce serveur-ci
 *     (`BETA_PDF=1` + bac à sable) en sert trois : Partager, PDF, Données.
 *
 * ── Ce que l'AC d'origine affirmait, et pourquoi il est réécrit ─────────────────────────
 * 7.32 assertait `scrollWidth > clientWidth` : la barre DÉBORDE et défile. C'était vrai à cinq
 * onglets et plus. L'Epic 14 les a ramenés à quatre au plus (`SHARE_TAB_IDS`), dont deux bêta ;
 * mesuré le 2026-10-05, les trois onglets servis ici TIENNENT dans la barre à 375, 390 et 412 px
 * (373 = 373, 388 = 388, 410 = 410). L'assertion d'origine est donc fausse sur un produit sain :
 * la garder rouge, ou chercher une largeur où elle redevient vraie, serait mesurer la config du
 * test et non le produit.
 *
 * La propriété protégée, elle, n'a pas changé : **sur téléphone, aucun onglet n'est hors
 * d'atteinte, et la barre ne fait pas déborder la modale.** Elle se prouve en trois assertions :
 *  - la barre est `overflow-x: auto` sous `sm` (le mécanisme qui sert le tenant à quatre onglets) ;
 *  - chaque onglet, amené à l'écran, tient ENTIER dans le viewport ;
 *  - la modale ne défile pas en largeur.
 * ⛔ Le compte d'onglets est asserté (≥ 3) avant toute mesure : une boucle sur rien est verte.
 */
import { test, expect } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, withCleanPreview } from '../helpers/mock-api'

const TYPE = 'znieff'
const TERRITOIRE_URL = withCleanPreview(`/territoire/${TYPE}/${MOCK_ZONE_CODE}`)

const DEVICE_PROFILES = [
  { name: 'iPhone SE', viewport: { width: 375, height: 667 } },
  { name: 'iPhone 14', viewport: { width: 390, height: 844 } },
  { name: 'Pixel 7', viewport: { width: 412, height: 915 } },
] as const

for (const profile of DEVICE_PROFILES) {
  test.describe(`Responsive mobile — ${profile.name}`, () => {
    test.use({ viewport: profile.viewport })

    test('AC4 — Modal Partager : chaque onglet est atteignable, la barre ne fait pas deborder la modale', async ({ page }) => {
      await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
      await page.goto(TERRITOIRE_URL)
      await expect(page.getByText('Turdus merula').first()).toBeVisible({ timeout: 15_000 })

      await page.getByTitle(/Partager/i).first().click()
      const dialog = page.getByRole('dialog').first()
      await expect(dialog).toBeVisible({ timeout: 10_000 })

      // La barre d'onglets : ses classes sont le seul repère stable, et c'est le même que 7.32.
      const barre = dialog.locator('.overflow-x-auto.sm\\:overflow-visible').first()
      await expect(barre).toBeVisible()
      const onglets = barre.locator('> button')
      const n = await onglets.count()
      expect(n, `${n} onglet(s) : ce serveur doit en servir trois (BETA_PDF), sinon la mesure est vide`)
        .toBeGreaterThanOrEqual(3)

      expect(
        await barre.evaluate((el) => getComputedStyle(el).overflowX),
        'la barre ne défile plus sous `sm` : un tenant à quatre onglets en perdrait un',
      ).toBe('auto')

      const largeur = profile.viewport.width
      for (let i = 0; i < n; i++) {
        const onglet = onglets.nth(i)
        await onglet.scrollIntoViewIfNeeded()
        const b = (await onglet.boundingBox())!
        const nom = (await onglet.innerText()).replace(/\s+/g, ' ').trim()
        expect(b, `l'onglet « ${nom} » n'a pas de boîte`).not.toBeNull()
        expect(b.x, `l'onglet « ${nom} » sort par la gauche`).toBeGreaterThanOrEqual(0)
        expect(b.x + b.width, `l'onglet « ${nom} » sort par la droite`).toBeLessThanOrEqual(largeur + 0.5)
      }

      const d = await dialog.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }))
      expect(d.sw, 'la modale défile en largeur').toBeLessThanOrEqual(d.cw)
    })
  })
}
