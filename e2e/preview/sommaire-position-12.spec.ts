// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-12` (AC9, AC10, AC20) : la position du bouton Sommaire, mesurée. Trois
 * positions, deux largeurs : à 1024 et 1440 px, contre le bord réglé ou centré. Un vrai toast (« Lien
 * copié », modale Partager) ne recouvre jamais le bouton, dans les six cas.
 *
 * Story `backlog-bandeau-3` (D-S22) : sous 1024 px, le bouton n'existe plus, le menu de la page le
 * remplace. Ce que la spec prouvait à 390 et 768 px (centré, puis dans le coin) se prouve désormais
 * à 1023 et 1024 px : absent, puis dans le coin réglé ; et à 390, 768 et 844 × 390 : absent, la barre
 * du menu à sa place.
 *
 * Cette preuve remplace les tests par table de classes, tautologiques : jsdom ne calcule aucune
 * boîte. Le test unitaire de `data-position` reste (`SectionTOC.sommaireSeul.test.tsx`).
 *
 * `SOMMAIRE_CAPTURES=<dossier>` : écrit les captures de position du gate (AC18).
 */
import { test, expect, type Page } from '@playwright/test'
import { join } from 'node:path'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import { avecLayout, layoutSommaireSeul, type PositionBouton } from './_fixtures/layoutSommaireSeul'

const TYPE = 'znieff'
const CHEMIN = `/territoire/${TYPE}/${MOCK_ZONE_CODE}`
/** La marge latérale du bouton réglé à gauche ou à droite (`1rem`, sans encoche en Chromium). */
const MARGE = 16
const CAPTURES = process.env.SOMMAIRE_CAPTURES

type Boite = { left: number; right: number; top: number; bottom: number }

async function boite(page: Page, selecteur: string): Promise<Boite> {
  return page.locator(selecteur).first().evaluate((e) => {
    const r = e.getBoundingClientRect()
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
  })
}

const seCroisent = (a: Boite, b: Boite) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/** Défile jusqu'à ce que le bouton paraisse : il attend que la tête de page sorte de l'écran. */
async function montrerLeSommaire(page: Page) {
  const bouton = page.getByTestId('section-toc-trigger')
  await expect(async () => {
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' as ScrollBehavior }))
    await expect(bouton).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 15_000 })
}

test.describe('12 · AC20 : la position du bouton Sommaire, mesurée', () => {
  // Serveur de dev : la première compilation d'une largeur dépasse le délai par défaut sous charge.
  test.setTimeout(90_000)
  // Arbre partagé par plusieurs sessions : une édition ailleurs déclenche un rechargement à chaud du
  // serveur de dev, qui recharge la page ; avec une URL `?preview=` de 4 Ko, ce rechargement est
  // refusé en 431 et la page reste sur « Chargement des données… » (relevé le 2026-10-20). Deux
  // reprises absorbent ce bruit d'environnement ; un défaut réel échoue aux trois passages.
  test.describe.configure({ retries: 2 })

  for (const largeur of [1024, 1440]) {
    for (const position of ['gauche', 'centre', 'droite'] as PositionBouton[]) {
      test(`${largeur} px, ${position} : à sa place, et aucun toast ne le recouvre`, async ({ page, context }) => {
        await context.grantPermissions(['clipboard-read', 'clipboard-write'])
        await page.setViewportSize({ width: largeur, height: 900 })
        await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
        await page.goto(avecLayout(CHEMIN, layoutSommaireSeul(position)))
        await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 45_000 })

        await montrerLeSommaire(page)
        const b = await boite(page, '[data-testid="section-toc-trigger"]')
        const gauche = b.left
        const droite = largeur - b.right
        const attendue = position
        if (attendue === 'centre') {
          expect(Math.abs(gauche - droite), `centré : marges ${gauche} et ${droite}`).toBeLessThan(1)
        } else if (attendue === 'gauche') {
          expect(gauche).toBeCloseTo(MARGE, 0)
        } else {
          expect(droite).toBeCloseTo(MARGE, 0)
        }
        await expect(page.getByTestId('section-toc-trigger')).toHaveAttribute('data-position', position)

        // Un vrai toast : copier le lien depuis la modale Partager, la refermer, revenir en bas.
        await page.getByTitle(/Partager/i).first().click()
        const dialogue = page.getByRole('dialog')
        await expect(dialogue).toBeVisible({ timeout: 10_000 })
        await dialogue.getByRole('button', { name: /copier le lien/i }).click()
        await expect(page.locator('[data-toaster]')).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(dialogue).toBeHidden()
        await montrerLeSommaire(page)

        const toast = await boite(page, '[data-toaster]')
        const bouton = await boite(page, '[data-testid="section-toc-trigger"]')
        expect(seCroisent(toast, bouton), `toast ${JSON.stringify(toast)} sur le bouton ${JSON.stringify(bouton)}`).toBe(false)
        expect(toast.bottom, 'la pile est au-dessus du bouton').toBeLessThanOrEqual(bouton.top)
        // Aucun défilement horizontal (AC18, négatif).
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
        if (CAPTURES) await page.screenshot({ path: join(CAPTURES, `position-${largeur}-${position}-toast.png`) })
      })
    }
  }

  test('1023 px : pas de bouton, la barre du menu ; 1024 px : le bouton dans le coin réglé (backlog-bandeau-3)', async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
    await page.setViewportSize({ width: 1023, height: 900 })
    await page.goto(avecLayout(CHEMIN, layoutSommaireSeul('droite')))
    await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 45_000 })
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' as ScrollBehavior }))
    await expect(page.getByTestId('section-toc-trigger')).toBeHidden()
    await expect(page.getByTestId('menu-page-trigger')).toBeVisible()
    await page.setViewportSize({ width: 1024, height: 900 })
    await expect(page.getByTestId('menu-page-barre')).toBeHidden()
    await montrerLeSommaire(page)
    const b = await boite(page, '[data-testid="section-toc-trigger"]')
    expect(1024 - b.right).toBeCloseTo(MARGE, 0)
  })

  for (const [largeur, hauteur] of [[390, 844], [768, 1024], [844, 390]] as const) {
    test(`${largeur} × ${hauteur} : aucun bouton Sommaire, la barre du menu de la page`, async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: hauteur })
      await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
      await page.goto(avecLayout(CHEMIN, layoutSommaireSeul('gauche')))
      await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 45_000 })
      await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' as ScrollBehavior }))
      await expect(page.getByTestId('section-toc-trigger')).toBeHidden()
      await expect(page.getByTestId('menu-page-trigger')).toBeVisible()
      // La réserve de hauteur du bouton n'occupe rien.
      expect(await page.locator('[data-sommaire-reserve]').evaluate((e) => e.getBoundingClientRect().height)).toBe(0)
      if (CAPTURES) await page.screenshot({ path: join(CAPTURES, `position-${largeur}x${hauteur}-menu.png`) })
    })
  }
})
