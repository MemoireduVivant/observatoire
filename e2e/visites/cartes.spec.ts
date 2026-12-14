// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-2-cartes` (AC7) : les cartes plein écran d'une visite, sans base.
 *
 * Parcours de test `cartes` (`src/content/visites/__fixtures__/test.tsx`) : une carte d'ouverture,
 * une bulle sur `visite-test-1`, une carte de fin. Le serveur de la suite pose
 * `VISITES_INSTANCE=__test__` (`playwright.config.ts`).
 *
 * ⛔ Jamais `withCleanPreview` ici : sous `?preview=`, la visite ne démarre pas (D1-17).
 */
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { mockHomeAPIs } from '../helpers/mock-api'
import {
  WCAG_TAGS,
  KNOWN_A11Y_RULES_TO_DISABLE,
  attendreAnimationsFinies,
  signalerViolations,
  violationsGraves,
} from '../helpers/axe'

// La carte de visite par son attribut : sous Next 16, le panneau d'erreurs du serveur de
// développement est lui aussi une fenêtre modale, présente et cachée dès qu'une erreur s'écrit
// en console, et un sélecteur sur le seul rôle le trouverait.
const SELECTEUR_CARTE = '[data-visite-carte][role="dialog"][aria-modal="true"]'
const carte = (page: Page) => page.locator(SELECTEUR_CARTE)

async function poserCible(page: Page) {
  await page.evaluate(() => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = 'Cible 1'
    b.setAttribute('data-tour', 'visite-test-1')
    b.style.cssText = 'position:fixed;top:96px;left:16px;z-index:40;min-height:44px;padding:0 12px'
    document.body.appendChild(b)
  })
}

test.describe('visites · cartes', () => {
  test.beforeEach(async ({ page }) => {
    await mockHomeAPIs(page)
  })

  test('AC7 · la carte d’ouverture s’ouvre, « Commencer » a le focus, Tab y reste, Échap quitte', async ({ page }) => {
    const res = await page.request.get('/visite/cartes/', { maxRedirects: 0 })
    expect(
      res.status(),
      'Le serveur E2E doit tourner avec VISITES_INSTANCE=__test__ (playwright.config.ts).',
    ).toBe(307)

    await page.goto('/visite/cartes/')
    await expect(page).toHaveURL(/\/territoires\/$/)
    await expect(carte(page)).toBeVisible()
    await expect(carte(page)).toHaveAccessibleName('La carte d’ouverture')
    await expect(carte(page).getByRole('button', { name: 'Commencer' })).toBeFocused()
    // ⛔ Deux couches modales se disputeraient le focus : aucune bulle driver.js sous la carte.
    await expect(page.locator('.driver-popover')).toHaveCount(0)

    // Le focus reste dans la carte, dans les deux sens.
    for (const touche of ['Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
      await page.keyboard.press(touche)
      expect(await carte(page).evaluate((d) => d.contains(document.activeElement))).toBe(true)
    }

    await page.keyboard.press('Escape')
    await expect(carte(page)).toHaveCount(0)
    expect(await page.evaluate(() => window.sessionStorage.getItem('obs-visite:v1'))).toBeNull()
  })

  test('AC7 · axe ne relève aucune violation grave sur la carte ouverte', async ({ page }) => {
    await page.goto('/visite/cartes/')
    await expect(carte(page)).toBeVisible()
    await attendreAnimationsFinies(page)
    const resultats = await new AxeBuilder({ page })
      .include(SELECTEUR_CARTE)
      .withTags(WCAG_TAGS)
      .disableRules(KNOWN_A11Y_RULES_TO_DISABLE)
      .analyze()
    const graves = violationsGraves(resultats.violations)
    signalerViolations('carte d’ouverture', graves)
    expect(graves).toEqual([])
  })

  test('« Commencer » ouvre la bulle, la bulle mène à la carte de fin, dont les liens sont rendus', async ({ page }) => {
    await page.goto('/visite/cartes/')
    await poserCible(page)
    await carte(page).getByRole('button', { name: 'Commencer' }).click()
    await expect(carte(page)).toHaveCount(0)
    const bulle = page.locator('.driver-popover')
    await expect(bulle.locator('.driver-popover-title')).toHaveText('Cliquez sur l’élément mis en valeur.')
    // D2-7 : la question d'Élise en italique, avant l'action.
    await expect(bulle.locator('em')).toHaveText('Par où commencer ?')

    await page.locator('[data-tour="visite-test-1"]').click()
    await expect(carte(page)).toHaveAccessibleName('La carte de fin')
    await expect(page.locator('.driver-popover')).toHaveCount(0)
    const lien = carte(page).getByRole('link', { name: 'Lien sortant' })
    await expect(lien).toHaveAttribute('target', '_blank')
    await expect(lien).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(carte(page).getByText('Adresse à fournir')).toHaveCount(0)

    await carte(page).getByRole('button', { name: 'Quitter' }).click()
    await expect(carte(page)).toHaveCount(0)
    expect(await page.evaluate(() => window.localStorage.getItem('obs-visite-faites:v1'))).toContain('cartes')
  })
})
