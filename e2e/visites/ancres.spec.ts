// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-3-ancres` (AC2) : sur grand écran, sans base, chaque ancre que les deux
 * visites désignent est rendue, et une seule fois de façon visible.
 *
 * Complément statique : `src/lib/__tests__/visitesAncresCablage.test.ts` (chaque ancre du
 * catalogue est posée dans le code). Ici, on prouve qu'elle l'est sur l'élément RENDU.
 *
 * ⚠️ `especes.lr-categories` n'est pas couverte : le catalogue de test n'a pas de Liste rouge, et la
 * portée est un réglage de l'admin. `fiche.optin` non plus : il faut une fiche de taxon supra au-delà
 * du seuil de filtrage interactif.
 */
import { test } from '@playwright/test'
import { mockHomeAPIs, mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_COMMUNE, withCleanPreview } from '../helpers/mock-api'
import { CATALOGUE_FIXTURE, mockCatalogueEspeces } from '../fiches-especes/catalogueFixtures'
import { ouvrirFicheAvecStatuts, uneSeuleVisible } from './_ancres'

test.use({ viewport: { width: 1440, height: 900 } })

test('accueil territoire : sélecteur du type, ses options, bouton fiche d’une zone', async ({ page }) => {
  await mockHomeAPIs(page)
  await page.goto('/territoires/')
  await uneSeuleVisible(page, 'accueil.type-territoire')
  await uneSeuleVisible(page, 'accueil.zone-fiche', MOCK_COMMUNE.insee)
  await page.locator('[data-tour="accueil.type-territoire"] button').click()
  await uneSeuleVisible(page, 'accueil.type-option', 'znieff')
})

test('page territoire : phénologie, filtre des groupes, espèces patrimoniales', async ({ page }) => {
  await mockTerritoireAPIs(page, 'znieff', MOCK_ZONE_CODE)
  await page.goto(withCleanPreview(`/territoire/znieff/${MOCK_ZONE_CODE}`))
  for (const a of ['territoire.pheno', 'territoire.filtre-groupes', 'territoire.patrimoniales']) {
    await uneSeuleVisible(page, a)
  }
})

test('accueil espèce : filtres, représentation, liste, cartes ; vignette et arbre tableau', async ({ page }) => {
  await mockCatalogueEspeces(page, CATALOGUE_FIXTURE)
  await page.goto('/especes/')
  for (const a of ['especes.filtres', 'especes.representation', 'especes.liste']) {
    await uneSeuleVisible(page, a)
  }
  const cdRef = String(CATALOGUE_FIXTURE[0].cd_ref)
  await uneSeuleVisible(page, 'especes.carte', cdRef)
  await uneSeuleVisible(page, 'especes.carte-fiche', cdRef)

  await page.locator('[data-tour="especes.representation"]').filter({ visible: true }).click()
  await uneSeuleVisible(page, 'especes.representation-option', 'table')
  await page.locator('[data-tour="especes.representation-option"][data-tour-cle="table"]').click()
  await uneSeuleVisible(page, 'especes.arbre-noeud', 'regne:Animalia')
})

test('fiche espèce : chiffres clés, statuts, phénologie, lien, fil d’Ariane, carte', async ({ page }) => {
  await ouvrirFicheAvecStatuts(page)
  for (const a of ['fiche.kpi', 'fiche.statuts', 'fiche.pheno', 'fiche.lien', 'fiche.carte']) {
    await uneSeuleVisible(page, a)
  }
  await uneSeuleVisible(page, 'fiche.ariane-rang', 'classe')
})
