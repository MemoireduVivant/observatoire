// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-13a-titres-dans-la-page-rendu` : le territoire en mode page, sur la fixture
 * commune à sections (`_fixtures/layoutSections.ts`), titres dans la page, posés par `?preview=` (le
 * serveur de cette suite n'a pas de base ; depuis la story 13b, le mode page se sert aussi en public).
 *
 * Ce que jsdom ne prouve pas, mesuré ici par `getBoundingClientRect` (AC5, AC22) :
 *  - 48 px entre le bas du bloc précédent et le haut d'un titre de section, l'écart de la pile
 *    complété et jamais ajouté (aucun double écart) ;
 *  - 16 px entre l'en-tête (titre, trait, description, pilules) et la grille de la section ;
 *  - aucun défilement horizontal à 390 px, un titre de 120 caractères qui passe à la ligne ;
 *  - aucun encart « Statistiques », ni carte ni feuille (AC2) ;
 *  - « Tout effacer » puis focus sur la première pilule, jamais sur `<body>` (AC7) ;
 *  - `scroll-margin-top` de l'en-tête à 390 px : un saut atterrit au-dessus du titre (AC5, AC16).
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import { avecLayoutSections, layoutSectionsEnPage, SECTION_TEMPS, SECTION_VIVANT, TITRE_LONG_120 } from './_fixtures/layoutSections'

const TYPE = 'znieff'
const LARGEURS = [390, 768, 1440] as const

async function ouvrir(page: Page, largeur: number, opts: { titreLong?: boolean } = {}) {
  await page.setViewportSize({ width: largeur, height: 900 })
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  await page.goto(avecLayoutSections(`/territoire/${TYPE}/${MOCK_ZONE_CODE}`, layoutSectionsEnPage(opts)))
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('[data-section-entete]').first()).toBeVisible({ timeout: 15_000 })
}

/** Le haut du titre, le bas de l'en-tête, le haut de la grille, le bas du bloc précédent de la pile. */
function mesurerSection(page: Page, id: string) {
  return page.evaluate((idSection) => {
    const section = Array.from(document.querySelectorAll('[data-groupe-page]')).find((n) => n.getAttribute('data-groupe-page') === idSection)
    if (!section) return null
    const entete = Array.from(section.querySelectorAll('[data-section-entete]')).find((n) => n.getAttribute('data-section-entete') === idSection)!
    const titre = entete.querySelector('h2')!
    const grille = section.querySelector('[data-groupe-affiche]')
    const precedent = section.previousElementSibling
    return {
      titreTop: titre.getBoundingClientRect().top,
      enteteBottom: entete.getBoundingClientRect().bottom,
      grilleTop: grille ? grille.getBoundingClientRect().top : null,
      precedentBottom: precedent ? precedent.getBoundingClientRect().bottom : null,
    }
  }, id)
}

test.describe('13a · titres dans la page, territoire (aperçu)', () => {
  for (const largeur of LARGEURS) {
    test(`${largeur} px : aucun encart « Statistiques », les sections sont des régions titrées`, async ({ page }) => {
      await ouvrir(page, largeur)
      await expect(page.getByRole('heading', { name: 'Statistiques', exact: true })).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^Statistiques/ })).toHaveCount(0)
      await expect(page.getByRole('region', { name: SECTION_VIVANT.titre })).toBeVisible()
      await expect(page.getByRole('region', { name: SECTION_TEMPS.titre })).toBeVisible()
    })

    test(`${largeur} px : 48 px au-dessus d’un titre, 16 px entre l’en-tête et la grille`, async ({ page }) => {
      await ouvrir(page, largeur)
      for (const { id } of [SECTION_VIVANT, SECTION_TEMPS]) {
        const m = await mesurerSection(page, id)
        expect(m, id).not.toBeNull()
        expect(m!.precedentBottom, `${id} : un bloc la précède dans la pile`).not.toBeNull()
        expect(Math.abs(m!.titreTop - m!.precedentBottom! - 48), `${id} : écart au-dessus du titre`).toBeLessThanOrEqual(1)
        if (m!.grilleTop !== null) expect(Math.abs(m!.grilleTop - m!.enteteBottom - 16), `${id} : écart sous l’en-tête`).toBeLessThanOrEqual(1)
      }
    })
  }

  test('390 px : aucun défilement horizontal, un titre de 120 caractères passe à la ligne', async ({ page }) => {
    await ouvrir(page, 390, { titreLong: true })
    const titre = page.getByRole('heading', { level: 2, name: TITRE_LONG_120 })
    await expect(titre).toBeVisible()
    const { largeurDoc, largeurVue, lignes, deborde } = await titre.evaluate((h) => {
      const r = h.getBoundingClientRect()
      const hauteurLigne = parseFloat(getComputedStyle(h).lineHeight)
      return {
        largeurDoc: document.documentElement.scrollWidth,
        largeurVue: document.documentElement.clientWidth,
        lignes: Math.round(r.height / hauteurLigne),
        deborde: h.scrollWidth > h.clientWidth || r.right > window.innerWidth,
      }
    })
    expect(largeurDoc).toBeLessThanOrEqual(largeurVue)
    expect(lignes).toBeGreaterThan(1)
    expect(deborde).toBe(false)
  })

  test('« Tout effacer » : le focus va sur la première pilule de la section, jamais sur <body>', async ({ page }) => {
    await ouvrir(page, 1440)
    const region = page.getByRole('region', { name: SECTION_VIVANT.titre })
    await region.getByRole('button', { name: `Tout effacer les statistiques de la section ${SECTION_VIVANT.titre}` }).click()
    const focus = await page.evaluate(() => ({
      body: document.activeElement === document.body,
      pilule: document.activeElement?.getAttribute('data-testid'),
    }))
    expect(focus.body).toBe(false)
    expect(focus.pilule).toBe('sommaire-pilule')
    await expect(region.getByTestId('sommaire-pilule').first()).toBeFocused()
    await expect(region.locator('[data-chart-key]')).toHaveCount(0)
  })

  test('390 px : l’en-tête porte `scroll-margin-top`, un saut atterrit au-dessus du titre', async ({ page }) => {
    await ouvrir(page, 390)
    const mesure = await page.evaluate((idSection) => {
      const entete = Array.from(document.querySelectorAll<HTMLElement>('[data-section-entete]')).find((n) => n.getAttribute('data-section-entete') === idSection)!
      entete.scrollIntoView({ behavior: 'auto', block: 'start' })
      return { marge: getComputedStyle(entete).scrollMarginTop, haut: entete.getBoundingClientRect().top }
    }, SECTION_TEMPS.id)
    // backlog-bandeau-3 : sous 1024 px, la barre collée du menu de la page (3,5 rem, sans filtre actif)
    // s'ajoute à la respiration de 24 px, pour que le titre n'atterrisse jamais sous elle.
    expect(mesure.marge).toBe('80px')
    expect(Math.abs(mesure.haut - 80)).toBeLessThanOrEqual(1)
    const basBarre = await page.getByTestId('menu-page-barre').evaluate((e) => e.getBoundingClientRect().bottom)
    expect(mesure.haut).toBeGreaterThanOrEqual(basBarre)
  })

  test('1024 px : la marge reste la respiration seule, 24 px (aucune barre au-dessus de 1024 px)', async ({ page }) => {
    await ouvrir(page, 1024)
    const marge = await page.evaluate((idSection) => {
      const entete = Array.from(document.querySelectorAll<HTMLElement>('[data-section-entete]')).find((n) => n.getAttribute('data-section-entete') === idSection)!
      return getComputedStyle(entete).scrollMarginTop
    }, SECTION_TEMPS.id)
    expect(marge).toBe('24px')
  })
})
