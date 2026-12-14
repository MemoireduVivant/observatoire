// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-3-ancres` (AC3, D3-3) : en 390 × 844, les équivalents relevés le 2026-10-17
 * sont rendus, et une seule fois de façon visible.
 *
 * Sous 1024 px, la barre latérale de l'accueil, la barre de filtres du territoire et la liste de
 * `/especes` vivent dans un tiroir ou une feuille : l'étape désigne alors le bouton qui l'ouvre
 * (`ancrePetit`), puis l'ancre du bureau, qui y est rendue une seconde fois. Les fiches n'ont pas
 * d'équivalent : leurs ancres sont visibles telles quelles.
 */
import { test } from '@playwright/test'
import { mockHomeAPIs, mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_COMMUNE, withCleanPreview } from '../helpers/mock-api'
import { CATALOGUE_FIXTURE, mockCatalogueEspeces } from '../fiches-especes/catalogueFixtures'
import { ouvrirFicheAvecStatuts, uneSeuleVisible } from '../visites/_ancres'

test.describe.configure({ timeout: 90_000 })

test('accueil territoire : le bouton « Menu », puis le sélecteur du type et le bouton fiche dans le tiroir', async ({ page }) => {
  await mockHomeAPIs(page)
  await page.goto('/territoires/')
  await uneSeuleVisible(page, 'accueil.tiroir')
  await page.locator('[data-tour="accueil.tiroir"]').click()
  await uneSeuleVisible(page, 'accueil.type-territoire')
  await uneSeuleVisible(page, 'accueil.zone-fiche', MOCK_COMMUNE.insee)
  await page.locator('[data-tour="accueil.type-territoire"] button').filter({ visible: true }).click()
  await uneSeuleVisible(page, 'accueil.type-option', 'znieff')
})

// backlog-bandeau-3 : l'ancre `territoire.filtres-feuille` est le bouton « Menu » ; le filtre des groupes
// est dans l'écran « Filtres » du menu.
test('page territoire : le bouton « Menu », puis le filtre des groupes dans l’écran « Filtres »', async ({ page }) => {
  await mockTerritoireAPIs(page, 'znieff', MOCK_ZONE_CODE)
  await page.goto(withCleanPreview(`/territoire/znieff/${MOCK_ZONE_CODE}`))
  for (const a of ['territoire.pheno', 'territoire.patrimoniales', 'territoire.filtres-feuille']) {
    await uneSeuleVisible(page, a)
  }
  await page.locator('[data-tour="territoire.filtres-feuille"]').click()
  await page.getByTestId('menu-filtres-modifier').click()
  await uneSeuleVisible(page, 'territoire.filtre-groupes')
})

test('accueil espèce : le bouton du menu, puis la liste, une carte et « Modifier les filtres »', async ({ page }) => {
  await mockCatalogueEspeces(page, CATALOGUE_FIXTURE)
  await page.goto('/especes/')
  await uneSeuleVisible(page, 'especes.tiroir')
  await uneSeuleVisible(page, 'especes.representation')
  await page.locator('[data-tour="especes.tiroir"]').click()
  await uneSeuleVisible(page, 'especes.liste')
  await uneSeuleVisible(page, 'especes.tiroir-filtres')
  const cdRef = String(CATALOGUE_FIXTURE[0].cd_ref)
  await uneSeuleVisible(page, 'especes.carte', cdRef)
  await uneSeuleVisible(page, 'especes.carte-fiche', cdRef)
})

test('fiche espèce : les ancres du bureau, sans équivalent', async ({ page }) => {
  await ouvrirFicheAvecStatuts(page)
  for (const a of ['fiche.kpi', 'fiche.statuts', 'fiche.pheno', 'fiche.lien', 'fiche.carte']) {
    await uneSeuleVisible(page, a)
  }
  await uneSeuleVisible(page, 'fiche.ariane-rang', 'classe')
})
