// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-12` (AC5, AC6, AC7, AC3, AC18) : le sommaire lit les sections de l'admin,
 * leur description et, si l'admin le permet, leurs pilules. Page territoire, serveur en bac à sable
 * (`?preview=`), fixture `_fixtures/layoutSommaireSeul.ts` bâtie sur la fixture commune de la 11a.
 *
 * `SOMMAIRE_CAPTURES=<dossier>` : écrit aussi les captures du gate (AC18), panneau fermé et ouvert,
 * à 390, 768 et 1440 px. Sans la variable, aucune capture.
 */
import { test, expect, type Page } from '@playwright/test'
import { join } from 'node:path'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import { SECTION_TEMPS, SECTION_VIVANT } from './_fixtures/layoutSections'
import { avecLayout, DESCRIPTION_VIVANT, layoutSommaireSeul, layoutUneSection } from './_fixtures/layoutSommaireSeul'

const TYPE = 'znieff'
const CHEMIN = `/territoire/${TYPE}/${MOCK_ZONE_CODE}`
const CAPTURES = process.env.SOMMAIRE_CAPTURES

async function ouvrir(page: Page, largeur: number, layout: unknown, suffixe = '') {
  await page.setViewportSize({ width: largeur, height: 900 })
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  await page.goto(avecLayout(`${CHEMIN}${suffixe}`, layout))
  // 45 s : un serveur de dev compile la page au premier passage, sous forte charge.
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 45_000 })
}

/** Défile jusqu'à ce que le bouton paraisse : il attend que la tête sorte de l'écran. */
async function montrerLeSommaire(page: Page) {
  const bouton = page.getByTestId('section-toc-trigger')
  await expect(async () => {
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' as ScrollBehavior }))
    await expect(bouton).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 15_000 })
  return bouton
}

/**
 * Ouvre la liste du sommaire et rend son conteneur : le panneau du bouton flottant à partir de
 * 1024 px, le menu de la page en dessous (story backlog-bandeau-3 : la même liste, `ListeSommaire`).
 */
async function ouvrirLaListe(page: Page, largeur: number) {
  if (largeur < 1024) {
    await page.getByTestId('menu-page-trigger').click()
    const menu = page.getByTestId('menu-page')
    await expect(menu).toBeVisible()
    return menu
  }
  await (await montrerLeSommaire(page)).click()
  const panneau = page.getByTestId('section-toc-panel')
  await expect(panneau).toBeVisible()
  return panneau
}

async function capturer(page: Page, nom: string) {
  if (CAPTURES) await page.screenshot({ path: join(CAPTURES, `${nom}.png`) })
}

test.describe('12 · le sommaire lit les sections de l’admin', () => {
  // Serveur de dev : la première compilation d'une largeur dépasse le délai par défaut sous charge.
  test.setTimeout(90_000)
  // Arbre partagé par plusieurs sessions : une édition ailleurs déclenche un rechargement à chaud du
  // serveur de dev, qui recharge la page ; avec une URL `?preview=` de 4 Ko, ce rechargement est
  // refusé en 431 et la page reste sur « Chargement des données… » (relevé le 2026-10-20). Deux
  // reprises absorbent ce bruit d'environnement ; un défaut réel échoue aux trois passages.
  test.describe.configure({ retries: 2 })

  for (const largeur of [390, 768, 1440]) {
    test(`${largeur} px : titre, pastille, description, pilules ; une pilule bascule sans fermer ni perdre le focus`, async ({ page }) => {
      await ouvrir(page, largeur, layoutSommaireSeul('centre'))
      await capturer(page, `territoire-${largeur}-ferme`)
      const panneau = await ouvrirLaListe(page, largeur)

      const entrees = panneau.getByTestId('section-toc-entry')
      expect(await entrees.evaluateAll((els) => els.map((e) => e.getAttribute('data-section-id')))).toEqual([SECTION_VIVANT.id, SECTION_TEMPS.id])
      await expect(entrees.first()).toContainText(SECTION_VIVANT.titre)
      await expect(panneau.getByTestId('section-toc-description')).toHaveText(DESCRIPTION_VIVANT)

      const groupe = panneau.getByRole('group', { name: `Statistiques de la section ${SECTION_VIVANT.titre}` })
      const pilules = groupe.getByTestId('sommaire-pilule')
      await expect(pilules).toHaveCount(3)
      await capturer(page, `territoire-${largeur}-ouvert`)

      // Aucun défilement horizontal (AC18, négatif).
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

      const premiere = pilules.first()
      const avant = await premiere.getAttribute('aria-pressed')
      // Story `backlog-sommaire-17` : le nom, pas le texte (la pilule masquée porte un « + » `aria-hidden`).
      const nom = await premiere.locator(':scope > :not([aria-hidden="true"])').textContent()
      await expect(premiere).toHaveAccessibleName(nom ?? '')
      await premiere.click()
      await expect(premiere).toHaveAttribute('aria-pressed', avant === 'true' ? 'false' : 'true')
      await expect(premiere, 'le nom de la pilule ne change pas avec son état').toHaveAccessibleName(nom ?? '')
      await expect(panneau, 'le panneau ne se ferme pas au clic d’une pilule').toBeVisible()
      await expect(premiere, 'le focus reste sur la pilule').toBeFocused()
      // La pastille suit la même source que les pilules.
      const compte = Number(await entrees.first().getAttribute('data-section-count'))
      const enfoncees = await pilules.evaluateAll((els) => els.filter((e) => e.getAttribute('aria-pressed') === 'true').length)
      expect(compte).toBe(enfoncees)
      await capturer(page, `territoire-${largeur}-apres-pilule`)
    })
  }

  test('390 px : une seule section, une entrée au sommaire, chipset à plat (AC3)', async ({ page }) => {
    await ouvrir(page, 390, layoutUneSection())
    const menu = await ouvrirLaListe(page, 390)
    await expect(menu.getByTestId('section-toc-entry')).toHaveCount(1)
    await capturer(page, 'territoire-390-une-section-ouvert')
    await page.getByTestId('menu-page-close').click()
    await page.getByTestId('stats-sheet-trigger').click()
    await expect(page.getByTestId('chipset-sections')).toHaveAttribute('data-groupe', 'non')
    await capturer(page, 'territoire-390-une-section-chipset')
  })

  test('1440 px : sous `?lock=1`, aucune pilule (AC8)', async ({ page }) => {
    await ouvrir(page, 1440, layoutSommaireSeul('centre'), '?lock=1')
    await (await montrerLeSommaire(page)).click()
    await expect(page.getByTestId('section-toc-entry').first()).toBeVisible()
    await expect(page.getByTestId('sommaire-pilule')).toHaveCount(0)
    await capturer(page, 'territoire-1440-verrou-ouvert')
  })
})
