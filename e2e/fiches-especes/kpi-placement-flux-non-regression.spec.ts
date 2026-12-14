// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E de NON-RÉGRESSION du placement du bandeau KPI — story
 * `backlog-kpi-placement-2-rendu-fiche` (AC15).
 *
 * @story backlog-kpi-placement-2-rendu-fiche
 * @depends-on src/lib/visu/ficheVisibility.ts (ficheKpiEpingle, ficheUnifiedSlots)
 *             src/components/fiche-taxon/FicheEspeceExplorable.tsx
 *             src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx
 * @invariant en mode `'flux'` (le défaut, donc tout le parc), le bandeau KPI est rendu UNE fois
 *            et vit DANS la zone Statistiques — exactement comme avant la story.
 *
 * ⛔ **Ce fichier ne prouve RIEN du mode `'entete'`, et ne le pourra jamais.** Le serveur
 * Playwright tourne SANS base de données : `adminConfig.kpi_placement` y est toujours vide, donc
 * `resolveKpiPlacement('fiche', …)` rend toujours `'flux'`. Même précédent que le shim
 * `share_menu`, `default_world` et `layers_config` : la branche configurée est prouvée par des
 * tests UNITAIRES et de RENDU (`src/lib/visu/__tests__/kpiEpingle.test.ts`,
 * `src/components/fiche-taxon/__tests__/kpiEpingleRendu.test.tsx`). Ne pas lire le vert de cet
 * E2E comme un acquittement du comportement épinglé.
 *
 * Servi SANS DB : bypass HMAC `obs_e2e_bypass` (`withFicheBypass`) + mocks `page.route`.
 */
import { test, expect, type Page } from '@playwright/test'
import {
  FIXTURES_ESPECES,
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
} from './fixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
const FAM = FIXTURES_TAXONS_SUPRA.canidae

function skipIfGated(page: Page): boolean {
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return true
  }
  return false
}

/**
 * Le KPI est rendu UNE fois (jamais 0, jamais 2 — AC6) ET il vit DANS la zone Statistiques,
 * c'est-à-dire APRÈS les contrôles : le statu quo strict du mode `'flux'`.
 */
async function attendKpiDansLaGrille(page: Page): Promise<void> {
  const kpi = page.getByTestId('fiche-kpi-surface')
  await expect(kpi).toHaveCount(1, { timeout: 15_000 })
  // `data-section-key="stats"` est la zone analytique ; en mode `'entete'` le bandeau en serait
  // sorti pour passer au-dessus du cadre Filtres.
  await expect(page.locator('[data-section-key="stats"] [data-testid="fiche-kpi-surface"]')).toHaveCount(1)
}

test('fiche espèce — sans DB, le KPI reste dans le flux des statistiques (AC15)', async ({ page }) => {
  await withFicheBypass(page)
  // `espece` sert aussi `/identite` : sans lui, la route part au serveur sans base, répond 500,
  // et la fiche s'arrête sur « Impossible de charger les données » (mesuré le 2026-10-05).
  await mockEspeceClientAPIs(page, ESP.cdRef, { espece: ESP })

  await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return

  await attendKpiDansLaGrille(page)
})

test('fiche taxon supra — sans DB, le KPI reste dans le flux des statistiques (AC15)', async ({ page }) => {
  await withFicheBypass(page)
  await mockTaxonClientAPIs(page, FAM.rang, FAM.cdRef, {
    stats: { nbObs: 1200, nbEspeces: 24 },
    especes: [
      { cdRef: 60585, nomVern: 'Renard roux', nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 1200 },
    ],
  })

  await page.goto(`/taxon/${FAM.rang}/${FAM.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (skipIfGated(page)) return

  await attendKpiDansLaGrille(page)
})
