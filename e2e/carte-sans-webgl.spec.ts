// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Un navigateur sans WebGL voit un message à la place de chaque carte, et le reste de la page
 * répond. Le dessin est coupé au lancement de Chromium ; chaque test vérifie d'abord dans la page
 * que l'option a mordu. Piège : `launchOptions` posé ici remplace celui de la configuration, d'où
 * `--disable-gpu` reposé. Sans base, sous `next dev`. Détail : docs/data-loading.md.
 */
import { test, expect, type Page } from '@playwright/test'
import { withCleanPreview } from './helpers/mock-api'
import { skipIfAccessGateActive } from './helpers/skip-helpers'
import {
  DELAI_CARTE_MS,
  DELAI_TEST_MS,
  MESSAGE_NAVIGATEUR,
  ouvrirAccueil,
  verifierAccueilRepond,
  verifierCarteIndisponible,
  verifierPrecondition,
} from './helpers/carteIndisponible'
import { FIXTURES_ESPECES, mockEspeceClientAPIs, mockTerritoireWithSpecies, withFicheBypass } from './fiches-especes/fixtures'
import { mockEnrichissementAPIs, PHOTOS_NOMINAL, REPARTITION_NOMINAL } from './fiches-especes/enrichissementFixtures'

const ARGS = ['--disable-gpu', '--disable-webgl']
const SANS_WEBGL = { webgl: false, webgl2: false }

test.use({ launchOptions: { args: ARGS } })

/** La fiche espèce du Renard roux, sans base : données, répartition mondiale et photos simulées. */
async function ouvrirFicheEspece(page: Page): Promise<boolean> {
  const esp = FIXTURES_ESPECES.vulpesVulpes
  await withFicheBypass(page)
  await mockEspeceClientAPIs(page, esp.cdRef, { stats: { nbObs: 1200 }, espece: esp })
  await mockEnrichissementAPIs(page, { repartition: REPARTITION_NOMINAL, media: PHOTOS_NOMINAL })
  await page.goto(`/espece/${esp.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  return !(await skipIfAccessGateActive(page))
}

/** Hors de la carte, sur la fiche espèce : le carrousel des photos passe à la suivante. */
async function verifierFicheEspeceRepond(page: Page): Promise<void> {
  const galerie = page.getByRole('region', { name: 'Section En images' })
  await galerie.scrollIntoViewIfNeeded()
  const points = galerie.getByRole('tab')
  await expect(points).toHaveCount(2, { timeout: DELAI_CARTE_MS })
  await galerie.getByRole('button', { name: 'Photo suivante' }).click()
  await expect(points.nth(1)).toHaveAttribute('aria-selected', 'true')
}

test.describe('Carte sans WebGL', () => {
  test.describe.configure({ timeout: DELAI_TEST_MS })

  test('accueil des territoires sans WebGL : message à la place de la carte, le choix du type répond', async ({ page }) => {
    await verifierPrecondition(page, SANS_WEBGL, ARGS.join(' '))
    const cadre = await ouvrirAccueil(page)
    if (!cadre) return
    await verifierCarteIndisponible(page, cadre, MESSAGE_NAVIGATEUR)
    await verifierAccueilRepond(page)
  })

  test('fiche territoire d’une commune sans WebGL : message à la place de la carte des observations, le tri des espèces répond', async ({ page }) => {
    await verifierPrecondition(page, SANS_WEBGL, ARGS.join(' '))
    await mockTerritoireWithSpecies(page, 'com', '80021', [FIXTURES_ESPECES.vulpesVulpes, FIXTURES_ESPECES.lutraLutra])
    await page.goto(withCleanPreview('/territoire/com/80021'))
    if (await skipIfAccessGateActive(page)) return

    // Sans réglage de l'admin, la carte des observations est parmi les graphiques masqués : le visiteur l'affiche.
    await page.getByRole('button', { name: 'Afficher Carte des observations' }).click({ timeout: DELAI_CARTE_MS })
    await verifierCarteIndisponible(page, page.locator('[data-obsmap="true"]').first(), MESSAGE_NAVIGATEUR)

    // Hors de la carte : la liste des espèces se trie sur la colonne « Espèce ».
    const liste = page.locator('table').filter({ has: page.getByRole('columnheader', { name: 'Aussi appelé' }) })
    const colonne = liste.getByRole('columnheader', { name: 'Espèce', exact: true })
    await expect(colonne).toHaveAttribute('aria-sort', 'none', { timeout: DELAI_CARTE_MS })
    await colonne.click()
    await expect(colonne).toHaveAttribute('aria-sort', 'descending')
  })

  test('fiche espèce sans WebGL : message à la place de la carte d’occurrence, le carrousel des photos répond', async ({ page }) => {
    await verifierPrecondition(page, SANS_WEBGL, ARGS.join(' '))
    if (!(await ouvrirFicheEspece(page))) return

    // La carte d'occurrence n'est montée qu'à l'approche du lecteur : la faire défiler à l'écran.
    const section = page.getByRole('region', { name: "Section Carte d'occurrence" })
    await expect(section).toBeVisible({ timeout: DELAI_CARTE_MS })
    await section.scrollIntoViewIfNeeded()
    await verifierCarteIndisponible(page, page.getByTestId('espece-map'), MESSAGE_NAVIGATEUR)
    await verifierFicheEspeceRepond(page)
  })

  test('fiche espèce sans WebGL : message à la place de la répartition mondiale, le carrousel des photos répond', async ({ page }) => {
    await verifierPrecondition(page, SANS_WEBGL, ARGS.join(' '))
    if (!(await ouvrirFicheEspece(page))) return

    const section = page.getByRole('region', { name: 'Section Répartition mondiale' })
    await expect(section).toBeVisible({ timeout: DELAI_CARTE_MS })
    await section.scrollIntoViewIfNeeded()
    await verifierCarteIndisponible(page, page.getByTestId('repartition-monde-map'), MESSAGE_NAVIGATEUR)
    await verifierFicheEspeceRepond(page)
  })
})
