// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E, story `backlog-filtres-especes-11-heritage-fiche` : la fiche ouverte depuis l'accueil filtré
 * hérite de ses filtres.
 *
 * ⚠️ Les entrées années, mois et lieux de l'accueil sont ÉTEINTES par défaut (`ARBRE_FILTER_REGISTRY`)
 * et seul `?preview=` peut les allumer sans base ; or le middleware ne transporte `?preview=` que sous
 * `SANDBOX_ADMIN_ENABLED` (BAS-1), que la CI ne pose pas. D'où trois tests :
 *  1. côté FICHE (CI) : la fiche ouverte avec l'adresse que produit une card montre les pastilles,
 *     « Voir toutes les observations », le retour avec compte, et une modification locale ne remonte
 *     pas à l'accueil (AC4, AC5, AC6) ;
 *  2. côté ACCUEIL, fiche supra (CI) : la taxonomie, allumée par défaut, passe à la fiche taxon
 *     (groupe), et pas à la fiche espèce (AC3) ;
 *  3. parcours COMPLET par une card (accueil filtré par mois) : seulement contre un serveur bac à
 *     sable (`E2E_SANDBOX=1`, serveur lancé avec `SANDBOX_ADMIN_ENABLED=1`).
 * La traduction elle-même est tenue en unitaire (`accueilVersFiche.test.ts`) et au rendu
 * (`heritageFiche.liens.test.tsx`).
 *
 * Sans DB : catalogue et surcouche mockés, fiches débloquées par `withFicheBypass` (e2e/README.md).
 */
import { test, expect, type Route } from '@playwright/test'
import { mockCatalogueEspeces } from '../fiches-especes/catalogueFixtures'
import { focusTreeNode } from '../fiches-especes/catalogueHelpers'
import { FIXTURES_ESPECES, withFicheBypass, mockEspeceClientAPIs, mockTaxonClientAPIs } from '../fiches-especes/fixtures'
import { mockFicheTerritoires, type TerritoireRowFixture } from '../fiches-especes/ficheFiltresFixtures'

test.use({ viewport: { width: 1440, height: 900 } })

const esp = FIXTURES_ESPECES.vulpesVulpes
/** L'adresse d'accueil que porte le `?from=` des cards sous « mai, depuis 2015 ». */
const ACCUEIL = '/especes?annee_min=2015&mois=5'

/** Matière de zone de la fiche : Abbeville en mai 2020 (200 obs), Saint-Valery en juin 2010 (300). */
const ZONES: TerritoireRowFixture[] = [
  { type_territoire: 'com', code_zone: '80004', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 5, nb_obs: 200 },
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Saint-Valery-sur-Somme', an_obs: 2010, mois_obs: 6, nb_obs: 300 },
]
const STATS = {
  nbObs: 500,
  pheno: [{ mois_obs: 5, nb_obs: 200 }, { mois_obs: 6, nb_obs: 300 }],
  topType: 'com',
  topItems: [
    { code_zone: '80021', nom_zone: 'Saint-Valery-sur-Somme', nb_obs: 300 },
    { code_zone: '80004', nom_zone: 'Abbeville', nb_obs: 200 },
  ],
}

test.describe('héritage des filtres de l’accueil par la fiche (story 11)', () => {
  test('fiche ouverte depuis l’accueil filtré : pastilles, retour avec compte, modification locale (AC4 à AC6)', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, esp.cdRef, { espece: esp, stats: STATS })
    await mockFicheTerritoires(page, ZONES)
    // Ce que l'accueil a mémorisé au moment du clic (`ecrireCompteAccueil`).
    await page.addInitScript((from) => {
      window.sessionStorage.setItem('obs-mdv:compte-accueil-especes', JSON.stringify({ href: from, n: 2 }))
    }, ACCUEIL)

    await page.goto(`/espece/${esp.cdRef}/?annee_min=2015&mois=5&from=${encodeURIComponent(ACCUEIL)}`)
    await expect(page.getByRole('heading', { level: 1, name: esp.nomVern })).toBeVisible()

    await expect(page.getByRole('button', { name: 'Retirer le filtre mois' }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Retirer le filtre à partir de 2015' }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Voir toutes les observations' }).first()).toBeVisible()

    const retour = page.getByTestId('fiche-back-link')
    await expect(retour).toHaveText(/Retour aux 2 espèces/)

    await page.getByRole('button', { name: 'Retirer le filtre mois' }).first().click()
    await expect(page.getByRole('button', { name: 'Retirer le filtre mois' })).toHaveCount(0)
    await retour.click()
    await expect(page).toHaveURL(/\/especes\/?\?/)
    const url = new URL(page.url())
    expect(url.searchParams.get('mois')).toBe('5')
    expect(url.searchParams.get('annee_min')).toBe('2015')
  })

  test('accueil filtré par groupe : la fiche taxon en hérite, la fiche espèce non (AC3)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, 'famille', 186214) // Canidae, servi par le bypass
    await mockCatalogueEspeces(page)
    await page.goto(`/especes?groupe=${encodeURIComponent('Mammifères')}`)

    // Fiche espèce : la taxonomie a servi à choisir l'espèce, elle n'est pas transmise.
    const card = page.getByRole('link', { name: `Ouvrir la fiche de ${esp.nomVern}` })
    await expect(card).toBeVisible()
    const hrefCard = new URL((await card.getAttribute('href'))!, 'http://x')
    expect(hrefCard.searchParams.has('groupe')).toBe(false)
    expect(hrefCard.searchParams.get('from')).toContain('groupe=')

    // Fiche taxon : le groupe présent sous le nœud passe, en pastille retirable.
    await focusTreeNode(page, 'Animalia', 'Chordata', 'Mammalia', 'Carnivora', 'Canidae')
    const fiche = page.getByRole('link', { name: 'Ouvrir la fiche de Canidés' })
    await expect(fiche).toBeVisible()
    expect(new URL((await fiche.getAttribute('href'))!, 'http://x').searchParams.get('groupe')).toBe('Mammifères')
    await fiche.click()
    await expect(page).toHaveURL(/\/taxon\/famille\/186214/)
    // Le groupe hérité est appliqué : la matière mockée de Canidae n'a aucune ligne de ce groupe, donc
    // l'état vide le NOMME (AC7). Avec de la matière, il serait une pastille de la barre.
    await expect(page.getByTestId('fiche-etat-vide')).toContainText('dans le groupe Mammifères')
  })

  test('parcours complet par une card, accueil filtré par mois (serveur bac à sable)', async ({ page }) => {
    test.skip(process.env.E2E_SANDBOX !== '1', 'exige un serveur lancé avec SANDBOX_ADMIN_ENABLED=1 (transport de ?preview=)')
    const preview = Buffer.from(
      encodeURIComponent(
        JSON.stringify({
          filters_config_arbre: [
            { key: 'classe', label: 'Classe', enabled: true, order: 0 },
            { key: 'annees', label: "Plage d'années", enabled: true, order: 1 },
            { key: 'mois', label: "Mois d'observation", enabled: true, order: 2 },
          ],
        })
      ),
      'binary'
    ).toString('base64')
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, esp.cdRef, { espece: esp, stats: STATS })
    await mockFicheTerritoires(page, ZONES)
    await mockCatalogueEspeces(page)
    // Sous « mai, depuis 2015 » : le Renard roux et la Loutre.
    await page.route(
      (url) => new URL(url).pathname.replace(/\/+$/, '') === '/api/especes/surcouche',
      (route: Route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ lignes: [[60585, 60585, 12, null], [60630, 60630, 4, null]], groupes: [], somme_lieux: false }),
        })
    )

    await page.goto(`${ACCUEIL}&preview=${encodeURIComponent(preview)}`)
    const card = page.getByRole('link', { name: `Ouvrir la fiche de ${esp.nomVern}` })
    await expect(card).toBeVisible()
    const href = new URL((await card.getAttribute('href'))!, 'http://x')
    expect(href.searchParams.get('mois')).toBe('5')
    expect(href.searchParams.get('annee_min')).toBe('2015')
    expect(href.searchParams.get('from')).toBe(ACCUEIL)

    await card.click()
    await expect(page.getByRole('heading', { level: 1, name: esp.nomVern })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Retirer le filtre mois' }).first()).toBeVisible()
    await expect(page.getByTestId('fiche-back-link')).toHaveText(/Retour aux 2 espèces/)
  })

  test('accueil sans filtre : lien canonique nu, retour générique (AC8)', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, esp.cdRef, { espece: esp })
    await mockCatalogueEspeces(page)
    await page.goto('/especes')
    const card = page.getByRole('link', { name: `Ouvrir la fiche de ${esp.nomVern}` })
    await expect(card).toHaveAttribute('href', new RegExp(`^/espece/${esp.cdRef}/?\\?from=%2Fespeces$`))
    await card.click()
    await expect(page.getByTestId('fiche-back-link')).toHaveText(/Retour aux espèces/)
  })
})
