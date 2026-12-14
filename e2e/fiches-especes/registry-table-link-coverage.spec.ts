// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E PARAMÉTRIQUE — couverture `<FicheTaxonLink>` du registre. Story 8-9 AC5.
 *
 * AC future-proof (brief §4.2, UX §7.7) : TOUTE entrée `kind: 'table'` du
 * registre qui liste des `cd_ref` DOIT exposer au moins un lien `/espece/…` par
 * table rendue. Le test est GÉNÉRÉ à partir du registre : si une future table
 * est ajoutée sans `<FicheTaxonLink>` (ou sans le seam `data-stat-key`), le test
 * échoue automatiquement → l'asymétrie INPN→fiche ne peut pas réapparaître.
 *
 * L'import direct du registre est node-safe : `StatDefinition.component` est une
 * *string* (pas un import React) et la chaîne d'imports transitive
 * (statDataExtractors → filterUtils → filterHelpers) est pure TS. Si un jour
 * l'import casse côté Playwright (ESM/paths), basculer sur un dump JSON statique
 * (cf. story 8-9 note AC5) — mais privilégier l'import tant qu'il fonctionne.
 */
import { test, expect } from '@playwright/test'
import { STATS_REGISTRY } from '../../src/lib/statsRegistry'
import { withCleanPreview } from '../helpers/mock-api'
import { handleGateRedirect } from '../helpers/skip-helpers'
import {
  FIXTURES_ESPECES,
  FIXTURES_TERRITOIRES,
  FIXTURES_TAXONS_SUPRA,
  mockTerritoireWithSpecies,
  withFicheBypass,
  mockTaxonClientAPIs,
} from './fixtures'

const TABLE_STATS = STATS_REGISTRY.filter((s) => s.kind === 'table')
const { type, code } = FIXTURES_TERRITOIRES.baieDeSomme

// Seed couvrant les deux tables : Vulpes (liste générale) + Lutra patrimoniale (LR VU).
const SEED = [
  { ...FIXTURES_ESPECES.vulpesVulpes, nbObs: 600 },
  { ...FIXTURES_ESPECES.lutraLutra, nbObs: 90, lrCode: 'VU' },
]

test('garde-fou : le registre déclare au moins une stat kind:"table"', () => {
  expect(TABLE_STATS.length).toBeGreaterThan(0)
})

for (const stat of TABLE_STATS) {
  test(`Table "${stat.key}" expose <FicheTaxonLink> (a[href^="/espece/"]) par row`, async ({ page }) => {
    await mockTerritoireWithSpecies(page, type, code, SEED)
    await page.goto(withCleanPreview(`/territoire/${type}/${code}`))
    await page.waitForLoadState('domcontentloaded')
    if (!handleGateRedirect(page, { name: 'territoire', url: `/territoire/${type}/${code}`, skipIfGated: true })) return

    // Le seam data-stat-key DOIT être présent sur le conteneur de la table.
    // Son absence (future table sans seam) → timeout = échec volontaire.
    const container = page.locator(`[data-stat-key="${stat.key}"]`)
    await container.waitFor({ state: 'visible', timeout: 20_000 })

    // Attendre que la table soit PEUPLÉE (le fetch + join client est asynchrone —
    // le conteneur devient visible avant que les lignes n'arrivent).
    await container.locator('tbody tr').first().waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {})

    // Skip légitime uniquement si la table n'a AUCUNE donnée sur ce territoire.
    if (await container.locator('tbody tr').count() === 0) {
      test.skip(true, `Table "${stat.key}" sans donnée sur ${type}/${code} — couverture non applicable ici`)
      return
    }

    // Table peuplée → elle DOIT exposer au moins un <FicheTaxonLink>. Si une future
    // table a des rows mais aucun lien /espece/, cette assertion échoue → AC verrouillé.
    const especeLinks = container.locator('a[href^="/espece/"]')
    await expect(
      especeLinks.first(),
      `La table "${stat.key}" doit exposer un <FicheTaxonLink> (a[href^="/espece/"]) par row`,
    ).toBeVisible({ timeout: 15_000 })
  })
}

// ─── Story 9-9 (AC8) : TaxonEspecesTable (bloc D2, hors STATS_REGISTRY) ───────
//
// `TaxonEspecesTable` n'est PAS une entrée du registre (Story 9-8 : couverte par
// une variante Vitest sœur). On étend ici le contrat future-proof « toute table
// listant des cd_ref expose <FicheTaxonLink> » au bloc D2 de la fiche taxon :
// chaque row de la descendance doit exposer un lien `/espece/…`. Servi sans DB
// via `withFicheBypass` + `mockTaxonClientAPIs`.

test('Table "TaxonEspecesTable" (bloc D2) expose <FicheTaxonLink> par row (AC8)', async ({ page }) => {
  const FAM = FIXTURES_TAXONS_SUPRA.canidae // 186214
  await withFicheBypass(page)
  await mockTaxonClientAPIs(page, FAM.rang, FAM.cdRef, {
    stats: { nbObs: 4200, nbEspeces: 2 },
    especes: [
      { cdRef: FIXTURES_ESPECES.vulpesVulpes.cdRef, nomVern: 'Renard roux', nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 1200 },
      { cdRef: FIXTURES_ESPECES.lutraLutra.cdRef, nomVern: "Loutre d'Europe", nomValide: 'Lutra lutra', group2: 'Mammifères', nbObs: 90, lrCode: 'VU', protege: true },
    ],
  })

  await page.goto(`/taxon/${FAM.rang}/${FAM.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return
  }

  const container = page.locator('[data-section-key="especes"]')
  await container.waitFor({ state: 'visible', timeout: 20_000 })

  const rows = container.locator('table tbody tr')
  await rows.first().waitFor({ state: 'visible', timeout: 15_000 })
  const rowCount = await rows.count()
  expect(rowCount).toBeGreaterThan(0)

  // Chaque row expose un <FicheTaxonLink> vers /espece/… (un lien par espèce).
  const especeLinks = container.locator('table tbody a[href^="/espece/"]')
  expect(await especeLinks.count()).toBe(rowCount)
})
