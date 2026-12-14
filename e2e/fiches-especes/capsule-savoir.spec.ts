// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — bloc permanent « Le saviez-vous » (Capsule Savoir, **accordéon v2**) sur les
 * DEUX surfaces (fiche espèce + fiche taxon supra). Story backlog-capsule-savoir-v2
 * (AC5/AC6/AC8), suite au MVP.
 *
 * Sans DB : garde SSR débloquée par le bypass signé (`withFicheBypass`), routes client
 * mockées (`mockEspeceClientAPIs`/`mockTaxonClientAPIs`) + route `/fait` mockée
 * (`page.route`) renvoyant `{ faits: [...] }`. On vérifie :
 *   - fiche seedée multi-faits → accordéon présent, 1ᵉʳ item OUVERT, les autres REPLIÉS ;
 *   - toggle : cliquer un en-tête replié l'ouvre ;
 *   - fait HÉRITÉ → étiquette « Chez les {vernaculaire} » (jamais le code scientifique) ;
 *   - `{ faits: [] }` → AUCUNE coquille vide (le bloc n'est pas rendu), fiche intacte ;
 *   - parité sur la fiche taxon supra.
 *
 * Story v3-s1 : la Capsule a été DÉPLACÉE d'un bloc câblé en dur (au-dessus du corps) vers une
 * entrée `fiche.capsule` (kind:editorial) rendue dans le flux unifié (renderEditorial). Ces tests
 * restent VALIDES sans changement de sélecteur : ils ciblent `role=region` + nom accessible
 * « Le saviez-vous » (indépendant de la position DOM). Ils valident donc la présence au NOUVEAU site.
 *
 * @story backlog-capsule-savoir-v2, backlog-capsule-savoir-v3-s1-registry-editorial
 * @invariant section[aria-label="Le saviez-vous"] (bloc) + accordéon button[aria-expanded]
 */
import { test, expect, type Page, type Route } from '@playwright/test'
import {
  FIXTURES_ESPECES,
  FIXTURES_TAXONS_SUPRA,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
  withFicheBypass,
} from './fixtures'
import { cheminSeTerminePar } from '../helpers/memeChemin'

const ESP = FIXTURES_ESPECES.vulpesVulpes
const TAX = FIXTURES_TAXONS_SUPRA.canidae

interface FaitMock {
  titre: string
  texte: string
  served_cd_ref: number
  served_rang: string
  served_nom: string | null
  served_nom_vern: string | null
  herite: boolean
}

/** Mocke `GET …/fait` (espèce ET taxon) → `{ faits }` — à appeler AVANT `goto`. */
async function mockFaits(page: Page, faits: FaitMock[]) {
  await page.route(
    (url) => cheminSeTerminePar(url, '/fait'),
    async (route: Route) => {
      const body = {
        faits: faits.map((f) => ({
          titre: f.titre,
          texte: f.texte,
          source: 'wikipedia_fr',
          source_url: 'https://fr.wikipedia.org/wiki/x',
          served_cd_ref: f.served_cd_ref,
          served_rang: f.served_rang,
          served_nom: f.served_nom,
          served_nom_vern: f.served_nom_vern,
          herite: f.herite,
        })),
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    },
  )
}

function capsule(page: Page) {
  return page.getByRole('region', { name: 'Le saviez-vous' })
}

function skipIfGated(page: Page): boolean {
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return true
  }
  return false
}

const FAIT_PROPRE: FaitMock = {
  titre: 'Des oreilles radars',
  texte: 'Le renard entend une souris trotter sous la neige et plonge tête la première pour la cueillir.',
  served_cd_ref: ESP.cdRef,
  served_rang: 'espece',
  served_nom: ESP.nomScientifique,
  served_nom_vern: 'Renard roux',
  herite: false,
}
const FAIT_PROPRE_2: FaitMock = {
  titre: 'Le goupil oublié',
  texte: 'On ne l’appelait pas renard mais goupil, avant que Renart le rusé ne rende ce prénom si célèbre.',
  served_cd_ref: ESP.cdRef,
  served_rang: 'espece',
  served_nom: ESP.nomScientifique,
  served_nom_vern: 'Renard roux',
  herite: false,
}

test.describe('Capsule Savoir — accordéon v2', () => {
  test('fiche espèce seedée multi-faits → accordéon, 1ᵉʳ ouvert, 2ᵉ replié', async ({ page }) => {
    await withFicheBypass(page)
    await mockFaits(page, [FAIT_PROPRE, FAIT_PROPRE_2])
    await mockEspeceClientAPIs(page, ESP.cdRef, { espece: ESP })

    await page.goto(`/espece/${ESP.cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (skipIfGated(page)) return

    await expect(capsule(page)).toBeVisible({ timeout: 15_000 })
    // 1ᵉʳ item ouvert (texte visible), 2ᵉ replié (bouton présent, panneau caché).
    const btn0 = page.getByRole('button', { name: /Des oreilles radars/i })
    const btn1 = page.getByRole('button', { name: /Le goupil oublié/i })
    await expect(btn0).toHaveAttribute('aria-expanded', 'true')
    await expect(btn1).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByText(/souris trotter sous la neige/i)).toBeVisible()
    await expect(page.getByText(/Renart le rusé/i)).toBeHidden()
  })

  test('toggle : ouvrir un item replié', async ({ page }) => {
    await withFicheBypass(page)
    await mockFaits(page, [FAIT_PROPRE, FAIT_PROPRE_2])
    await mockEspeceClientAPIs(page, ESP.cdRef, { espece: ESP })

    await page.goto(`/espece/${ESP.cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (skipIfGated(page)) return

    const btn1 = page.getByRole('button', { name: /Le goupil oublié/i })
    await expect(capsule(page)).toBeVisible({ timeout: 15_000 })
    await btn1.click()
    await expect(btn1).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByText(/Renart le rusé/i)).toBeVisible()
  })

  test('fiche espèce (fait HÉRITÉ) → étiquette « Chez les {vernaculaire} », jamais le code', async ({ page }) => {
    await withFicheBypass(page)
    await mockFaits(page, [
      {
        titre: 'Les derniers dinosaures',
        texte: 'L’oiseau qui pépie à la fenêtre est le dernier des dinosaures à avoir franchi la grande extinction.',
        served_cd_ref: 185961, // classe Aves
        served_rang: 'classe',
        served_nom: 'Aves',
        served_nom_vern: 'Oiseaux',
        herite: true,
      },
    ])
    await mockEspeceClientAPIs(page, ESP.cdRef, { espece: ESP })

    await page.goto(`/espece/${ESP.cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (skipIfGated(page)) return

    await expect(capsule(page)).toBeVisible({ timeout: 15_000 })
    await expect(capsule(page)).toContainText(/chez les oiseaux/i)
    await expect(capsule(page)).not.toContainText(/aves/i)
  })

  test('fiche espèce sans fait ({ faits: [] }) → AUCUNE coquille vide', async ({ page }) => {
    await withFicheBypass(page)
    await mockFaits(page, [])
    await mockEspeceClientAPIs(page, ESP.cdRef, { espece: ESP })

    await page.goto(`/espece/${ESP.cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (skipIfGated(page)) return

    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15_000 })
    await expect(capsule(page)).toHaveCount(0)
  })

  test('fiche taxon supra seedée → accordéon présent (parité surfaces)', async ({ page }) => {
    await withFicheBypass(page)
    await mockFaits(page, [
      {
        titre: 'Un nez qui voit',
        texte: 'Le museau des canidés aligne des millions de capteurs et lit dans l’air un récit que notre nez rate.',
        served_cd_ref: TAX.cdRef,
        served_rang: 'famille',
        served_nom: 'Canidae',
        served_nom_vern: 'Loups, Renards',
        herite: false,
      },
    ])
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {})

    await page.goto(`/taxon/${TAX.rang}/${TAX.cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (skipIfGated(page)) return

    await expect(capsule(page)).toBeVisible({ timeout: 15_000 })
    await expect(capsule(page)).toContainText('Un nez qui voit')
    // Sur la fiche de la famille elle-même (served === demandé) → pas d'étiquette de groupe.
    await expect(capsule(page)).not.toContainText(/chez les/i)
  })
})
