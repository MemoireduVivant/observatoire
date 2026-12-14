// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-4-accordeon-sections` : l'accordéon des sections du territoire en
 * disposition `lateral`, dans le vrai navigateur, par `?preview=` (`lateral` est écrivable depuis
 * `backlog-bandeau-5`, l'aperçu reste le moyen de la monter sans base).
 *
 * Ce que jsdom ne prouve pas : le défilement et le focus après un geste, `hidden` réellement non
 * rendu, le fragment dans la barre d'adresse, l'arrivée par un lien à fragment, la règle CSS de la
 * ligne « Aucune donnée », aucun défilement horizontal à 390 px, et le nombre de cartes montées à
 * l'arrivée (AC19, publié dans la console du rapport).
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import { avecLayoutSections, LAYOUT_SECTIONS_E2E, SECTION_CARTE, SECTION_TEMPS, SECTION_VIVANT } from './_fixtures/layoutSections'

const TYPE = 'znieff'
const CHEMIN = `/territoire/${TYPE}/${MOCK_ZONE_CODE}`

/** Trois sections ; « Où observer » ne contient que la carte, éteinte par défaut (affiche 0). */
function layoutLateral(sectionsOuvertes: 'visiteur' | 'une' | 'toutes' = 'visiteur') {
  const [kpi, vivant, temps] = LAYOUT_SECTIONS_E2E.mondes.territoire.blocs
  return {
    version: 1,
    mondes: {
      territoire: {
        blocs: [kpi, vivant, temps, { ...SECTION_CARTE, type: 'section', blocs: [{ type: 'stat', cle: 'cartePointages' }] }],
        presentation: { disposition: 'lateral', sections_ouvertes: sectionsOuvertes },
      },
    },
  } as const
}

async function ouvrirLaPage(page: Page, largeur: number, opts: { fragment?: string; regle?: 'visiteur' | 'une' | 'toutes' } = {}) {
  await page.setViewportSize({ width: largeur, height: 900 })
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  // Le fragment APRÈS la requête (`?preview=`), comme dans un lien de partage.
  await page.goto(avecLayoutSections(CHEMIN, layoutLateral(opts.regle)) + (opts.fragment ?? ''))
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 45_000 })
  await expect(page.locator('[data-section-entete]').first()).toBeAttached({ timeout: 15_000 })
}

const groupe = (page: Page, id: string) => page.locator(`[data-groupe-page="${id}"]`)

/**
 * Ouvre la liste du sommaire : le menu sous 1024 px ; à partir de 1024 px, la liste est déjà là,
 * dans le bandeau latéral (story `backlog-bandeau-5` : en `lateral`, plus de bouton flottant).
 */
async function ouvrirLaListe(page: Page, largeur: number) {
  if (largeur < 1024) {
    await page.getByTestId('menu-page-trigger').click()
    const menu = page.getByTestId('menu-page')
    await expect(menu).toBeVisible()
    return menu
  }
  await expect(page.getByTestId('section-toc-trigger')).toHaveCount(0)
  const sommaire = page.getByTestId('bandeau-lateral-sommaire')
  await expect(sommaire).toBeVisible()
  return sommaire
}

const cartesMontees = (page: Page) => page.locator('[data-chart-key]').count()
const pasDeDebordement = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test.describe('backlog-bandeau-4 : l’accordéon des sections (aperçu lateral)', () => {
  test.setTimeout(90_000)
  test.describe.configure({ retries: 2 })

  test('1440 px : une section ouverte à l’arrivée, les autres pas montées ; l’arbre ouvre une autre section', async ({ page }) => {
    await ouvrirLaPage(page, 1440)
    await expect(groupe(page, SECTION_VIVANT.id)).toBeVisible()
    await expect(groupe(page, SECTION_TEMPS.id)).toHaveCount(0)
    await expect(groupe(page, SECTION_CARTE.id)).toHaveCount(0)
    const uneALaFois = await cartesMontees(page)

    const panneau = await ouvrirLaListe(page, 1440)
    await expect(panneau.getByRole('switch', { name: 'Une à la fois' })).toHaveAttribute('aria-checked', 'true')
    const entreeTemps = panneau.getByTestId('section-toc-entry').filter({ hasText: SECTION_TEMPS.titre })
    await expect(entreeTemps).toHaveAttribute('aria-expanded', 'false')
    // Fermée et jamais montée : aucun IDREF vers un nœud absent ; l'ouverte, elle, vise sa région.
    await expect(entreeTemps).not.toHaveAttribute('aria-controls', /.*/)
    await expect(panneau.getByTestId('section-toc-entry').filter({ hasText: SECTION_VIVANT.titre })).toHaveAttribute('aria-controls', `accordeon-${SECTION_VIVANT.id}`)
    await entreeTemps.click()

    await expect(page.getByTestId('section-toc-panel')).toHaveCount(0)
    await expect(groupe(page, SECTION_TEMPS.id)).toBeVisible()
    await expect(groupe(page, SECTION_VIVANT.id)).toBeHidden()
    await expect(page.getByRole('heading', { level: 2, name: SECTION_TEMPS.titre })).toBeFocused()
    expect(new URL(page.url()).hash).toBe(`#${SECTION_TEMPS.id}`)

    // AC19 : la même page en « Toutes ».
    const panneau2 = await ouvrirLaListe(page, 1440)
    await panneau2.getByRole('switch', { name: 'Une à la fois' }).click()
    await expect(groupe(page, SECTION_VIVANT.id)).toBeVisible()
    await expect(groupe(page, SECTION_CARTE.id)).toBeVisible()
    expect(new URL(page.url()).hash).toBe('')
    const toutes = await cartesMontees(page)
    console.log(`[AC19] territoire, cartes [data-chart-key] montées : une à la fois = ${uneALaFois}, toutes = ${toutes}`)
    expect(uneALaFois).toBeLessThan(toutes)
  })

  test('le pied « Suivante » ouvre la section suivante ; la section toute éteinte le dit', async ({ page }) => {
    await ouvrirLaPage(page, 1440)
    await groupe(page, SECTION_VIVANT.id).getByRole('button', { name: new RegExp(`^Suivante : ${SECTION_TEMPS.titre}`) }).click()
    await expect(groupe(page, SECTION_TEMPS.id)).toBeVisible()
    await groupe(page, SECTION_TEMPS.id).getByRole('button', { name: new RegExp(`^Suivante : ${SECTION_CARTE.titre}`) }).click()
    const carte = groupe(page, SECTION_CARTE.id)
    await expect(carte).toBeVisible()
    await expect(carte.getByText('Aucune statistique affichée dans cette section. Activez-en une depuis le sommaire.')).toBeVisible()
    // La ligne du vide de données est absente (section toute éteinte) ; ailleurs, cachée par la grille.
    await expect(groupe(page, SECTION_TEMPS.id).locator('[data-ligne-section-vide]')).toBeHidden()
  })

  test('un lien à fragment ouvre la section partagée', async ({ page }) => {
    await ouvrirLaPage(page, 1440, { fragment: `#${SECTION_TEMPS.id}` })
    await expect(groupe(page, SECTION_TEMPS.id)).toBeVisible()
    await expect(groupe(page, SECTION_VIVANT.id)).toHaveCount(0)
  })

  test('règle « toutes » : ni accordéon ni interrupteur', async ({ page }) => {
    await ouvrirLaPage(page, 1440, { regle: 'toutes' })
    await expect(groupe(page, SECTION_VIVANT.id)).toBeVisible()
    await expect(groupe(page, SECTION_TEMPS.id)).toBeVisible()
    const panneau = await ouvrirLaListe(page, 1440)
    await expect(panneau.getByRole('switch')).toHaveCount(0)
  })

  test('390 px : le menu ouvre une section ; aucun défilement horizontal', async ({ page }) => {
    await ouvrirLaPage(page, 390)
    const menu = await ouvrirLaListe(page, 390)
    await menu.getByTestId('section-toc-entry').filter({ hasText: SECTION_TEMPS.titre }).click()
    await expect(page.getByTestId('menu-page')).toHaveCount(0)
    await expect(groupe(page, SECTION_TEMPS.id)).toBeVisible()
    await expect(groupe(page, SECTION_VIVANT.id)).toBeHidden()
    expect(await pasDeDebordement(page)).toBe(true)
  })
})
