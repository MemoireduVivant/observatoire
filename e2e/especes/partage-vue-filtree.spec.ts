// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E : partager une vue filtrée de l'arbre du vivant par un lien (`/especes`, story
 * `backlog-especes-partage-vue-filtree`). Prouve, dans un vrai navigateur et SANS base :
 *   - un lien de vue ouvert à neuf pose le filtre (badge, KPI) ; `zoom` quitte l'adresse, les
 *     filtres y restent (story `backlog-filtres-especes-1-etat-url`, l'adresse est leur source de
 *     vérité) et un rechargement les retrouve ;
 *   - un lien forgé ouvre la vue globale, sans erreur console ;
 *   - « Partager » copie un lien qui, ouvert dans un autre onglet, rend la même vue.
 *
 * ⚠️ **NE PAS CROIRE UN E2E VERT sur la profondeur de l'arbre** : la fixture est petite, sans
 * compaction de rangs réelle. La preuve de la résolution (zoom, INV-008, valeurs périmées) est
 * UNITAIRE (`lienVueEspeces.test.ts`) et d'intégration (`partageVueFiltree.page.test.tsx`) ; le
 * gate visuel sur base réelle (T6) couvre le reste.
 *
 * @story backlog-especes-partage-vue-filtree
 * @depends-on src/lib/especes/lienVueEspeces.ts
 * @depends-on src/lib/especes/filtresAccueilUrl.ts
 * @depends-on src/components/especes/PartagerVueBouton.tsx
 */
import { test, expect, type Page } from '@playwright/test'
import { mockCatalogueEspeces, CATALOGUE_FIXTURE } from '../fiches-especes/catalogueFixtures'

test.use({ viewport: { width: 1440, height: 900 } })


/** Sans feuille de partage native : sous macOS, Chromium en a une, et elle bloquerait le test. */
async function sansPartageNatif(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'share', { value: undefined, configurable: true })
  })
}

async function ouvrir(page: Page, search: string) {
  await mockCatalogueEspeces(page, CATALOGUE_FIXTURE)
  await sansPartageNatif(page)
  await page.goto(`/especes${search}`)
}

const filtresBouton = (page: Page) => page.getByRole('button', { name: /^Filtres — / }).first()

test('un lien de vue ouvert à neuf pose le filtre ; `zoom` quitte l’adresse, le filtre y reste', async ({ page }) => {
  await ouvrir(page, '?classe=Aves&zoom=classe:Aves&repr=icicle')
  await expect(filtresBouton(page)).toHaveAccessibleName('Filtres — 1 filtre actif')
  // KPI du périmètre : le seul oiseau de `CATALOGUE_FIXTURE` (8 000 observations).
  await expect(page.getByText(/^8\s?000$/).first()).toBeVisible()
  const url = new URL(page.url())
  expect(url.searchParams.has('zoom')).toBe(false)
  expect(url.searchParams.getAll('classe')).toEqual(['Aves'])
  expect(url.searchParams.get('repr')).toBe('icicle')
})

test('recharger la page garde le filtre (l’adresse est sa source de vérité)', async ({ page }) => {
  await ouvrir(page, '?classe=Aves')
  await expect(filtresBouton(page)).toHaveAccessibleName('Filtres — 1 filtre actif')
  await page.reload()
  await expect(filtresBouton(page)).toHaveAccessibleName('Filtres — 1 filtre actif')
  expect(new URL(page.url()).searchParams.getAll('classe')).toEqual(['Aves'])
})

test('un lien forgé ouvre la vue globale, sans erreur console', async ({ page }) => {
  const erreurs: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') erreurs.push(m.text())
  })
  page.on('pageerror', (e) => erreurs.push(e.message))
  await ouvrir(page, '?classe=Inexistant&zoom=famille:Laridae')
  await expect(filtresBouton(page)).toHaveAccessibleName('Filtres — aucun filtre actif')
  await expect(page.getByRole('tree', { name: /Arbre du vivant/ }).first()).toBeAttached()
  expect(new URL(page.url()).search).toBe('')
  expect(erreurs).toEqual([])
})

test('« Partager » copie un lien qui rend la même vue dans un autre onglet', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await ouvrir(page, '?ordre=Carnivora&repr=icicle')
  await expect(filtresBouton(page)).toHaveAccessibleName('Filtres — 1 filtre actif')

  await page.getByRole('button', { name: 'Partager cette vue' }).first().click()
  await expect(page.getByRole('status').filter({ hasText: 'Lien copié' })).toHaveCount(1)
  const lien = await page.evaluate(() => navigator.clipboard.readText())
  const url = new URL(lien)
  expect(url.pathname).toBe('/especes')
  expect([...url.searchParams.entries()]).toEqual([
    ['ordre', 'Carnivora'],
    ['repr', 'icicle'],
  ])

  const autre = await context.newPage()
  await mockCatalogueEspeces(autre, CATALOGUE_FIXTURE)
  await autre.goto(lien)
  await expect(filtresBouton(autre)).toHaveAccessibleName('Filtres — 1 filtre actif')
  // KPI des deux carnivores de la fixture (5 000 + 1 500), identiques chez l'émetteur.
  await expect(autre.getByText(/^6\s?500$/).first()).toBeVisible()
  await expect(page.getByText(/^6\s?500$/).first()).toBeVisible()
  // Depuis `backlog-filtres-especes-1-etat-url`, l'adresse est la source de vérité des filtres :
  // l'onglet ouvert par le lien la GARDE (elle n'était retirée qu'avant cette story).
  expect(new URL(autre.url()).searchParams.getAll('ordre')).toEqual(['Carnivora'])
})
