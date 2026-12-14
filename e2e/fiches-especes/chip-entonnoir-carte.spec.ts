// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — chip « entonnoir » par carte de fiche (story prep-postepic16-5, P7 — AC1/AC3/AC6).
 *
 * Verrouille **sans DB** (bypass `obs_e2e_bypass` + mocks `page.route`, patron CS1/15-6) que
 * le chip entonnoir apparaît PAR CARTE filtrable et NON sur les cartes display-only — parité
 * stricte territoire (`FilterCountBadge`, `svg.lucide-funnel`).
 *
 * Oracle (axe ANNÉE, gabarit `filtres-annee.spec.ts`) : saisir « Jusque l'année = 2015 » pose
 * l'axe `annee`, qui RE-DÉRIVE la phénologie (`phenoFromRows(filterRows(...))`) ⇒ la carte
 * `phenologie` affiche un chip. story 18-59 — le calendrier (`calendarObs`) est DÉSORMAIS réactif
 * à l'axe année (`filterJournalierTemporal` applique la borne) ⇒ il affiche AUSSI un chip, comme la
 * carte d'occurrence (`fiche.map`, axe année déclaré `F` depuis 18-15). Vider la borne ⇒ les chips
 * disparaissent.
 *
 * Sur une fiche, la SEULE source de `svg.lucide-funnel` est le chip (territoire
 * `ChoroplethTaxoSearch`/`ZoneDashboards` ne sont pas montés) ⇒ le compteur global est un
 * oracle fiable.
 *
 * CI = source de vérité (patron 13-6) : la passe sans DB peut diverger localement.
 *
 * @story prep-postepic16-5-chip-entonnoir-carte
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @depends-on src/components/FilterCountBadge.tsx
 * @depends-on src/lib/fiches/ficheChipAxes.ts
 * @invariant label "Jusque l'année" (input plage année — saisie pose le filtre affectant)
 * @invariant testId fiche-chart-phenologie (carte filtrable porteuse du chip)
 */
import { test, expect, type Page, type Locator } from '@playwright/test'
import {
  FIXTURES_ESPECES,
  withFicheBypass,
  mockEspeceClientAPIs,
  chipsEntonnoir,
} from './fixtures'
import {
  mockFicheTerritoires,
  TERRITOIRES_YEARS,
  PHENO_CROSS,
  TOP_ITEMS_CROSS,
  KPI_NB_OBS_CROSS,
} from './ficheFiltresFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes

/** Navigue et skippe proprement si le gate `site_access` redirige vers /acces. */
async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

/** La `modern-card` ancêtre d'un chart promu (le chip vit dans son en-tête). */
function promotedCard(page: Page, statKey: string): Locator {
  return page
    .getByTestId(`fiche-chart-${statKey}`)
    .locator('xpath=ancestor::div[contains(@class,"modern-card")][1]')
}
/** Les chips entonnoir (icône lucide Filter, classe `lucide-funnel` : voir `chipsEntonnoir`) sous un scope donné. */
function chips(scope: Page | Locator): Locator {
  return chipsEntonnoir(scope)
}

test.describe('Chip entonnoir par carte — parité display-only (P7)', () => {
  test('fiche ESPÈCE : filtre année ⇒ chip sur le KPI, la phéno, le calendrier (18-59) ET la carte d\'occurrence (18-15) (AC1/AC3)', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS, topType: 'com', topItems: TOP_ITEMS_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_YEARS)

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    // Zone stats rendue (charts cross-interactifs présents).
    await expect(page.getByRole('region', { name: 'Section Stats relations' })).toBeVisible({ timeout: 15_000 })
    await expect(promotedCard(page, 'phenologie')).toBeVisible()

    // État non filtré : AUCUN chip nulle part (le chip ne ment jamais sur un cross-filtre inactif).
    await expect(chips(page)).toHaveCount(0)

    // Pose l'axe année (« Jusque l'année = 2015 ») — affecte la phéno (re-dérivation filterRows).
    const jusque = page.getByLabel(/Jusque l'année/i)
    await jusque.scrollIntoViewIfNeeded()
    await jusque.fill('2015')
    // Commit au blur ou à Entrée depuis 18-62 (`ea335873`) : la frappe seule ne pose rien.
    await jusque.press('Enter')

    // La carte phéno (filtrable) porte désormais EXACTEMENT un chip.
    await expect(chips(promotedCard(page, 'phenologie'))).toHaveCount(1)
    // La carte d'occurrence applique l'axe année (re-fetch des mailles) et le DIT : chip déclaré `F`
    // pour `fiche.map` depuis 18-15 (`2144f695`, 2026-06-20). Cette spec, plus ancienne, attendait
    // zéro chip ; son sélecteur mort (`lucide-filter`) faisait passer l'assertion à vide.
    await expect(chips(page.getByRole('region', { name: "Section Carte d'occurrence" }))).toHaveCount(1)
    // story 18-59 — le calendrier est désormais réactif à l'axe année ⇒ il porte EXACTEMENT un chip.
    await expect(chips(promotedCard(page, 'calendarObs'))).toHaveCount(1)
    // Le KPI re-dérive sur TOUS les axes (année comprise) et porte lui aussi son chip (18-15).
    await expect(chips(page.getByTestId('fiche-kpi-surface'))).toHaveCount(1)
    // Oracle global : KPI + phéno + calendrier + carte d'occurrence, tous touchés par l'axe année.
    await expect(chips(page)).toHaveCount(4)

    // Vider la borne (axe année non contraint) ⇒ les chips disparaissent.
    await jusque.fill('')
    await jusque.press('Enter')
    await expect(chips(page)).toHaveCount(0)
  })
})
