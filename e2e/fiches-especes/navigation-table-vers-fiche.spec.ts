// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — Parcours `SpeciesTable → fiche espèce → retour territoire`.
 * Story 8-9 AC2.
 *
 * Vérifie le contrat de navigation depuis la liste des espèces (`listeEspeces`) :
 * le clic sur l'icône fiche d'une ligne ouvre `/espece/[cd_ref]?from=…` et le
 * bouton retour ramène au territoire d'origine. Le couple aller/retour est
 * toujours vérifié (mockable).
 *
 * Story prep-postepic9-3 : le CONTENU de la fiche (h1, fil d'Ariane) est désormais
 * asserté SANS DB grâce au bypass serveur signé. `withFicheBypass(page)` (posé
 * AVANT le premier `goto`) débloque la garde SSR `getEspeceIdentite`, et
 * `mockEspeceClientAPIs(…, { espece })` mocke la route client `/identite` qui
 * alimente l'en-tête + le fil (le SSR-hint identité n'est pas sérialisé côté
 * espèce, cf. EspecePageClient.tsx). L'ancien skip « base indisponible » est
 * supprimé.
 */
import { test, expect } from '@playwright/test'
import { withCleanPreview } from '../helpers/mock-api'
import { handleGateRedirect } from '../helpers/skip-helpers'
import {
  FIXTURES_ESPECES,
  FIXTURES_TERRITOIRES,
  expectedFromQuery,
  mockTerritoireWithSpecies,
  mockEspeceClientAPIs,
  withFicheBypass,
} from './fixtures'

const VULPES = FIXTURES_ESPECES.vulpesVulpes
const LUTRA = FIXTURES_ESPECES.lutraLutra

/** Espèces injectées dans les tables territoire mockées. */
const SEED = [
  { ...VULPES, nbObs: 800 },
  { ...LUTRA, nbObs: 120, lrCode: 'VU' },
]

async function runParcours(page: import('@playwright/test').Page, type: string, code: string) {
  // Bypass serveur signé — AVANT le premier goto : pose le cookie HMAC sur le
  // contexte pour que la navigation SSR vers /espece (au clic) reçoive l'identité
  // fixture sans DB. `espece: VULPES` mocke en plus la route client /identite qui
  // alimente l'en-tête + le fil d'Ariane (drill-down règne→famille).
  await withFicheBypass(page)
  await mockTerritoireWithSpecies(page, type, code, SEED)
  await mockEspeceClientAPIs(page, VULPES.cdRef, { stats: { nbObs: 800 }, espece: VULPES })

  const def = { name: `territoire-${type}`, url: `/territoire/${type}/${code}`, skipIfGated: true }
  await page.goto(withCleanPreview(`/territoire/${type}/${code}`))
  await page.waitForLoadState('domcontentloaded')
  if (!handleGateRedirect(page, def)) return

  // La table listeEspeces doit être rendue avec le lien fiche de Vulpes vulpes.
  const table = page.locator('[data-stat-key="listeEspeces"]')
  await table.waitFor({ state: 'visible', timeout: 20_000 })

  const ficheLink = table.locator(`a[href^="/espece/${VULPES.cdRef}"]`).first()
  await expect(ficheLink).toBeVisible({ timeout: 15_000 })

  // Le href (attribut DOM) encode le contexte de retour. `trailingSlash: true`
  // (next.config.js) → Next normalise le href de <Link> avec un slash avant la query.
  const fromQ = expectedFromQuery(type, code)
  await expect(ficheLink).toHaveAttribute('href', new RegExp(`^/espece/${VULPES.cdRef}/?\\?${fromQ}$`))

  await ficheLink.click()

  // L'URL bascule sur la fiche, contexte de retour préservé. `trailingSlash: true`
  // (next.config.js) → slash optionnel avant la query.
  await page.waitForURL(new RegExp(`/espece/${VULPES.cdRef}/?\\?from=`))
  expect(page.url()).toMatch(new RegExp(`/espece/${VULPES.cdRef}/?\\?${fromQ}`))

  // Contenu de la fiche : rendu sans DB via le bypass (plus de skip).
  await expect(page.getByRole('heading', { name: 'Espèce introuvable' })).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1, name: VULPES.nomVern })).toBeVisible({ timeout: 15_000 })
  // Fil d'Ariane : markup post-9-6 = <nav aria-label="Fil d'Ariane taxonomique"> (cliquable).
  const breadcrumb = page.getByRole('navigation', { name: "Fil d'Ariane taxonomique" })
  await expect(breadcrumb).toContainText(VULPES.taxo.regne)
  await expect(breadcrumb).toContainText(VULPES.taxo.classe)

  // Retour → on revient sur le territoire (la table listeEspeces est re-rendue).
  await page.getByRole('link', { name: 'Retour' }).click()
  await page.waitForURL(new RegExp(`/territoire/${type}/${code}`))
  await expect(page.locator('[data-stat-key="listeEspeces"]')).toBeVisible({ timeout: 20_000 })
}

test.describe('Navigation SpeciesTable → fiche espèce → retour (AC2)', () => {
  test('type com : table → fiche Renard roux → retour territoire', async ({ page }) => {
    const { type, code } = FIXTURES_TERRITOIRES.baieDeSomme
    await runParcours(page, type, code)
  })

  // Variante 2 — au moins 2 types de territoire couverts (brief §8).
  test('type pnr : table → fiche → retour territoire', async ({ page }) => {
    const { type, code } = FIXTURES_TERRITOIRES.marquenterre
    await runParcours(page, type, code)
  })
})
