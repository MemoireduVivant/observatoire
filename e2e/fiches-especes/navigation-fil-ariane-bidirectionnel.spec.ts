// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — drill-down BIDIRECTIONNEL + états du fil d'Ariane. Story 9-9 AC4 + AC6
 * (critères succès #3 et #4).
 *
 * Parcours : fiche espèce (Vulpes vulpes) → clic fil d'Ariane (famille Canidae)
 * → fiche famille → clic espèce (bloc D2) → retour fiche espèce. Chaque hop rend
 * la bonne fiche ; le drill-down fonctionne dans les DEUX sens.
 *
 * États du fil (AC6) :
 *   - fiche espèce  : tous les rangs cliquables (<a>), genre non-lié (<span>),
 *                     aucun aria-current (l'espèce n'est pas un item du fil).
 *   - fiche famille : rang courant `aria-current`, rangs supérieurs = <a>.
 *
 * Servi SANS DB : `withFicheBypass` débloque la garde SSR (espèce ET taxon) et
 * porte la lignée ancêtre du fil ; les endpoints client sont mockés via
 * `mockEspeceClientAPIs({ espece })` (fil espèce cliquable) + `mockTaxonClientAPIs`.
 */
import { test, expect } from '@playwright/test'
import {
  FIXTURES_ESPECES,
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
} from './fixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes // 60585, famille Canidae 186214
const FAM = FIXTURES_TAXONS_SUPRA.canidae // 186214

async function setupMocks(page: import('@playwright/test').Page) {
  await withFicheBypass(page)
  // Fiche espèce : /identite mocké AVEC lignée → fil cliquable.
  await mockEspeceClientAPIs(page, ESP.cdRef, { espece: ESP, stats: { nbObs: 1200 } })
  // Fiche famille : descendance contenant l'espèce de départ (drill-down retour).
  await mockTaxonClientAPIs(page, FAM.rang, FAM.cdRef, {
    stats: { nbObs: 4200, nbEspeces: 2 },
    especes: [
      { cdRef: ESP.cdRef, nomVern: ESP.nomVern, nomValide: ESP.nomScientifique, group2: 'Mammifères', nbObs: 1200 },
      { cdRef: 60630, nomVern: "Loutre d'Europe", nomValide: 'Lutra lutra', group2: 'Mammifères', nbObs: 90, lrCode: 'VU' },
    ],
  })
}

function skipIfGated(page: import('@playwright/test').Page): boolean {
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return true
  }
  return false
}

test('drill-down bidirectionnel espèce ⇄ famille (AC4)', async ({ page }) => {
  await setupMocks(page)

  // 1) Fiche espèce.
  await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15_000 })

  // 2) Clic fil d'Ariane → fiche famille Canidae.
  const fil = page.getByRole('navigation', { name: "Fil d'Ariane taxonomique" })
  const familleLink = fil.locator(`a[href*="/taxon/famille/${FAM.cdRef}"]`)
  await expect(familleLink).toBeVisible()
  await familleLink.click()
  await page.waitForURL(new RegExp(`/taxon/famille/${FAM.cdRef}`))
  await expect(page.getByRole('heading', { level: 1, name: FAM.nomFr })).toBeVisible({ timeout: 15_000 })

  // 3) Bloc D2 → clic vers la fiche espèce de départ.
  const especeLink = page.locator(`[data-section-key="especes"] a[href^="/espece/${ESP.cdRef}"]`).first()
  await expect(especeLink).toBeVisible()
  await especeLink.click()
  await page.waitForURL(new RegExp(`/espece/${ESP.cdRef}`))

  // 4) Retour effectif sur la fiche espèce.
  await expect(page.getByRole('heading', { name: 'Taxon introuvable' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Espèce introuvable' })).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15_000 })
})

test('états du fil — fiche espèce : rangs cliquables, genre non-lié, aucun aria-current (AC6)', async ({ page }) => {
  await setupMocks(page)
  await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return

  const fil = page.getByRole('navigation', { name: "Fil d'Ariane taxonomique" })
  await expect(fil).toBeVisible({ timeout: 15_000 })

  // Rangs supérieurs cliquables (règne + famille au moins).
  await expect(fil.locator(`a[href*="/taxon/regne/${ESP.cdRefAncetres.regne}"]`)).toBeVisible()
  await expect(fil.locator(`a[href*="/taxon/famille/${ESP.cdRefAncetres.famille}"]`)).toBeVisible()

  // Aucun aria-current sur une fiche espèce (l'espèce n'est pas un item du fil).
  await expect(fil.locator('[aria-current="page"]')).toHaveCount(0)

  // Genre (« Vulpes ») rendu mais JAMAIS lié (décision D1).
  await expect(fil.getByText('Vulpes', { exact: true })).toBeVisible()
  await expect(fil.locator('a', { hasText: /^Vulpes$/ })).toHaveCount(0)
})

test('états du fil — fiche famille : aria-current courant + rangs supérieurs liés (AC6)', async ({ page }) => {
  await setupMocks(page)
  await page.goto(`/taxon/famille/${FAM.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return

  const fil = page.getByRole('navigation', { name: "Fil d'Ariane taxonomique" })
  await expect(fil).toBeVisible({ timeout: 15_000 })

  // Rang courant (famille) : aria-current="page", non-lié.
  const current = fil.locator('[aria-current="page"]')
  await expect(current).toHaveCount(1)
  // Story 18-43 — français en label principal + latin conservé (les deux visibles).
  await expect(current).toContainText('Canidés') // français
  await expect(current).toContainText(FAM.lbNom) // latin « Canidae » conservé

  // Rangs supérieurs = liens (<a>) vers leur fiche.
  await expect(fil.locator(`a[href*="/taxon/regne/183716"]`)).toBeVisible()
  await expect(fil.locator(`a[href*="/taxon/classe/186206"]`)).toBeVisible()
  await expect(fil.locator(`a[href*="/taxon/ordre/186212"]`)).toBeVisible()

  // Story 18-43 — un rang supra (le règne) affiche le FRANÇAIS et CONSERVE le latin.
  const regneLink = fil.locator(`a[href*="/taxon/regne/183716"]`)
  await expect(regneLink).toContainText('Animaux') // français
  await expect(regneLink).toContainText('Animalia') // latin conservé

  // La famille courante n'est PAS un lien.
  await expect(fil.locator(`a[href*="/taxon/famille/${FAM.cdRef}"]`)).toHaveCount(0)
})
