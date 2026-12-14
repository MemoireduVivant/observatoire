// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — garde URL `?stats=` hors-contexte (Epic 18, story 18-2, AC1/AC3).
 *
 * Sans DB : `withFicheBypass` (garde SSR signée) + `mockEspeceClientAPIs`. Une URL
 * FORGÉE `?stats=sunburstTaxo,…` sur une fiche ESPÈCE doit se restaurer SANS la clé
 * taxon-only (drop gracieux, pas de crash, pas d'error boundary, pas de chip fantôme),
 * les clés VALIDES (`phenologie`/`fiche.kpi`) restant rendues et l'ordre préservé.
 *
 * Oracle robuste : le bouton « Lien » re-encode le `statsOrder` RESTAURÉ — si
 * `sunburstTaxo` a bien été droppé à la restauration (`buildFicheRestoreOptions` +
 * `availableContextsForKey`), l'URL re-produite ne le porte PAS, mais porte
 * `phenologie`/`fiche.kpi`. Verrou direct de la garde (cf. verdict 18-0 §VERDICT (a)).
 *
 * CI = source de vérité. `withFicheBypass` TOUJOURS avant `goto`.
 *
 * @story epic18-2-robustesse-separation-espece-taxon
 * @depends-on src/lib/fiches/ficheShareState.ts
 * @depends-on src/store/FicheStoreProvider.tsx
 * @invariant data-testid="fiche-filtres" (fiche rendue, pas de fallback/crash)
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_ESPECES, withFicheBypass, mockEspeceClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS, PHENO_CROSS, KPI_NB_OBS_CROSS } from './ficheFiltresFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes

/** Navigue ; skip propre si le gate `site_access` redirige vers /acces. */
async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('18-2 — garde URL ?stats= hors-contexte (drop gracieux)', () => {
  test('URL forgée taxon-only sur fiche ESPÈCE → clé droppée, valides conservées, re-share épuré', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)

    // URL FORGÉE : sunburstTaxo (capability ['taxon']) est hors-contexte sur une espèce.
    const forged = `/espece/${ESP.cdRef}?stats=sunburstTaxo,phenologie,fiche.kpi`
    if (!(await gotoOrSkip(page, forged))) return

    // La fiche REND (titre espèce visible) — pas de crash, pas d'error boundary.
    await expect(page.getByText('Vulpes vulpes').first()).toBeVisible({ timeout: 15_000 })
    // Zone stats rendue (la garde n'a pas vidé la fiche — clés valides restaurées).
    await expect(page.getByRole('region', { name: 'Section Stats relations' })).toBeVisible()
    // `phenologie` (clé valide restaurée) est rendue.
    // (Conteneur de la carte promue : le libellé accessible « Phénologie mensuelle des observations »
    // appartenait au graphe en barres `EspecePhenoMois`, retiré par 16-11, `8ed5feb1`.)
    await expect(page.getByTestId('fiche-chart-phenologie').first()).toBeVisible()

    // ORACLE : le re-share encode le statsOrder RESTAURÉ → la clé taxon-only a été droppée
    // (absente), les clés valides sont présentes dans l'ordre du lien.
    await page.getByRole('button', { name: 'Copier le lien de la fiche' }).click()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(copied).toContain('stats=phenologie')
    expect(copied).toContain('fiche.kpi')
    expect(copied).not.toContain('sunburstTaxo')
  })
})
