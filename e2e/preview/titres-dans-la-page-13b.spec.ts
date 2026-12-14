// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-13b-titres-dans-la-page-cas-limites` : le territoire en mode page, cas
 * limites, sur la fixture commune enrichie (`layoutSectionsCasLimites`).
 *
 * Ce que jsdom ne prouve pas, vérifié ici dans le vrai navigateur et la vraie feuille de style :
 *  - la règle `:has()` du cas 2 (AC3) : un groupe éligible dont aucun bloc ne rend est
 *    `display: none`, titre compris ; un groupe dont un membre est éteint ne l'est jamais. Sur le
 *    territoire, chaque graphique rend sa carte : le vide rendu de l'intérieur (fréquent sur les
 *    fiches) est simulé en vidant les items de la grille, sur le balisage réel ;
 *  - le cas 3 à la première visite (Q13-1), la carte et la liste dans leur section (AC7), le bandeau
 *    dans son groupe en `'flux'` (AC9), « Tout effacer » d'un groupe sans titre (AC5), `?lock=1`
 *    (AC6), aucun défilement horizontal à 390 px.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import { avecLayoutSections, layoutSectionsCasLimites, SECTION_CARTE, SECTION_TEMPS, SECTION_VIVANT } from './_fixtures/layoutSections'

const TYPE = 'znieff'
const LARGEURS = [390, 768, 1440] as const
const LIGNE = 'Aucune statistique affichée'

async function ouvrir(page: Page, largeur: number, opts: { lock?: boolean } = {}) {
  await page.setViewportSize({ width: largeur, height: 900 })
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  const chemin = `/territoire/${TYPE}/${MOCK_ZONE_CODE}${opts.lock ? '?lock=1' : ''}`
  await page.goto(avecLayoutSections(chemin, layoutSectionsCasLimites()))
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('[data-section-entete]').first()).toBeAttached({ timeout: 15_000 })
}

/** Vide les items de la grille du groupe (le vide rendu de l'intérieur) et lit son `display`. */
function viderEtLire(page: Page, id: string) {
  return page.evaluate((idGroupe) => {
    const g = Array.from(document.querySelectorAll<HTMLElement>('[data-groupe-page]')).find((n) => n.getAttribute('data-groupe-page') === idGroupe)
    if (!g) return null
    for (const item of Array.from(g.querySelectorAll('[data-groupe-affiche] > *'))) item.replaceChildren()
    return { display: getComputedStyle(g).display, eligible: g.hasAttribute('data-groupe-masquable') }
  }, id)
}

test.describe('13b · cas limites du mode page, territoire (aperçu)', () => {
  for (const largeur of LARGEURS) {
    test(`${largeur} px : première visite, la section toute éteinte se montre avec sa ligne, sans défilement horizontal`, async ({ page }) => {
      await ouvrir(page, largeur)
      const carte = page.getByRole('region', { name: SECTION_CARTE.titre })
      await expect(carte).toBeVisible()
      await expect(carte.getByText(LIGNE, { exact: true })).toBeVisible()
      await expect(carte.getByTestId('sommaire-pilule')).toHaveCount(1)
      // Aucune ligne sous une section allumée.
      await expect(page.getByRole('region', { name: SECTION_VIVANT.titre }).getByText(LIGNE)).toHaveCount(0)
      const { doc, vue } = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vue: document.documentElement.clientWidth }))
      expect(doc).toBeLessThanOrEqual(vue)
    })
  }

  test('rallumer la carte : elle paraît DANS sa section, la ligne disparaît', async ({ page }) => {
    await ouvrir(page, 1440)
    const carte = page.getByRole('region', { name: SECTION_CARTE.titre })
    await carte.getByTestId('sommaire-pilule').click()
    await expect(carte.getByText(LIGNE)).toHaveCount(0)
    await expect(carte.locator('[data-groupe-affiche] > *')).toHaveCount(1)
    await expect(carte.locator(`[data-section="${SECTION_CARTE.id}"]`)).toHaveCount(1)
  })

  test('la liste des espèces est rendue dans sa section, une seule fois', async ({ page }) => {
    await ouvrir(page, 1440)
    const temps = page.getByRole('region', { name: SECTION_TEMPS.titre })
    await expect(temps.locator('div[data-stat-key="listeEspeces"]')).toHaveCount(1)
    await expect(page.locator('div[data-stat-key="listeEspeces"]')).toHaveCount(1)
  })

  test('le bandeau de chiffres en `flux` est dans son groupe, une seule fois', async ({ page }) => {
    await ouvrir(page, 1440)
    await expect(page.getByTestId('territoire-kpi-bandeau')).toHaveCount(1)
    await expect(page.locator('[data-groupe-page="racine:kpiCards"] [data-testid="territoire-kpi-bandeau"]')).toHaveCount(1)
  })

  test('« Tout effacer » d’un groupe sans titre : il reste, avec ses pilules, et se rallume', async ({ page }) => {
    await ouvrir(page, 1440)
    await page.getByRole('button', { name: `Tout effacer les autres statistiques, avant la section ${SECTION_VIVANT.titre}` }).click()
    const racine = page.locator('[data-groupe-page="racine:kpiCards"]')
    await expect(racine).toBeVisible()
    await expect(racine.getByTestId('sommaire-pilule')).toHaveCount(1)
    await expect(racine.getByText(LIGNE)).toHaveCount(0)
    await racine.getByTestId('sommaire-pilule').click()
    await expect(page.getByTestId('territoire-kpi-bandeau')).toHaveCount(1)
  })

  test('cas 2 : un groupe éligible dont aucun bloc ne rend disparaît, titre compris ; jamais avec un membre éteint', async ({ page }) => {
    await ouvrir(page, 1440)
    // Tout allumé : éligible, et caché dès que plus rien ne rend.
    const vivant = await viderEtLire(page, SECTION_VIVANT.id)
    expect(vivant).toEqual({ display: 'none', eligible: true })
    await expect(page.getByRole('heading', { level: 2, name: SECTION_VIVANT.titre })).toBeHidden()
    // Un membre éteint : pas éligible, l'en-tête et les pilules restent même sans aucun bloc.
    await page.getByRole('region', { name: SECTION_TEMPS.titre }).getByTestId('sommaire-pilule').first().click()
    const temps = await viderEtLire(page, SECTION_TEMPS.id)
    expect(temps).toEqual({ display: 'flex', eligible: false })
  })

  test('`?lock=1` : ni pilules ni « Tout effacer », la section sans membre allumé n’est pas rendue', async ({ page }) => {
    await ouvrir(page, 1440, { lock: true })
    await expect(page.getByTestId('sommaire-pilule')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Tout effacer/ })).toHaveCount(0)
    await expect(page.getByRole('region', { name: SECTION_VIVANT.titre })).toBeVisible()
    await expect(page.locator(`[data-groupe-page="${SECTION_CARTE.id}"]`)).toHaveCount(0)
    await expect(page.getByText(LIGNE)).toHaveCount(0)
  })
})
