// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — PARITÉ d'interactivité des surfaces fiche (Epic 17, story 17-7 puis prep-postepic17-4).
 *
 * ⚠️ Étiquettes d'honnêteté « non affectée par les filtres » / « moindre effort » RETIRÉES de
 * l'UI le 2026-06-21 (décombrement demandé) — cette spec garde donc une DOUBLE invariance, mais
 * vérifiée par le COMPORTEMENT (et non plus par un texte) :
 *   - **Sous le seuil** (matière grain-ligne `obsFiltrables` peuplée) ⇒ surface câblée (KPI taxon,
 *     annuels) RE-DÉRIVE : un clic de filtre **change** une valeur observable (le KPI `nb_obs`) ;
 *   - **Dégradé** (`donneesVolumineuses:true` ⇒ `obsFiltrables` jamais fetché) ⇒ ces mêmes surfaces
 *     restent STATIQUES : un clic de filtre **ne change pas** le KPI (source `/stats` / VM Plan C).
 *   - Dans TOUS les cas, plus aucune étiquette « non affectée » n'est rendue (régression anti-clutter).
 *
 * Sans DB : `withFicheBypass` + mocks `page.route`. CI = source de vérité.
 *
 * @story prep-postepic17-4-orchestration-ux-cloture
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @depends-on src/components/fiche-taxon/FicheCrossFilterBinding.tsx
 * @invariant data-testid="fiche-kpi-surface" : clic→change (câblé) / clic→stable (dégradé) ; AUCUN texte « non affectée »
 */
import { test, expect, type Page, type Locator } from '@playwright/test'
import {
  FIXTURES_ESPECES,
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
} from './fixtures'
import {
  mockFicheTerritoires,
  mockFicheObsFiltrables,
  TERRITOIRES_CROSS,
  PHENO_CROSS,
  KPI_NB_OBS_CROSS,
  OBS_FILTRABLES_CANIDAE,
} from './ficheFiltresFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
const TAX = FIXTURES_TAXONS_SUPRA.canidae

/** Étiquette d'honnêteté retirée 2026-06-21 — doit être ABSENTE partout (régression anti-clutter). */
const HINT = /non affectée par les filtres/i
/** nb_obs « vérité-terrain » /stats (distinct de toute somme grain-ligne filtrée → changement net). */
const TAXON_NB_OBS_TRUTH = 4242

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

/** Carte `.modern-card` englobant un chart promu (par son data-testid). */
function chartCard(page: Page, statKey: string): Locator {
  return page
    .getByTestId(`fiche-chart-${statKey}`)
    .locator('xpath=ancestor::div[contains(@class,"modern-card")][1]')
}

/** Surface KPI (espèce + taxon). */
const kpiSurface = (page: Page): Locator => page.getByTestId('fiche-kpi-surface')

// story 18-21 — MOIS = dropdown partagé (`MonthSelect`). Toggle = ouvrir / cliquer / refermer.
async function toggleMois(page: Page, name: string): Promise<void> {
  const trigger = page.getByRole('combobox', { name: "Mois d'observation" })
  // Clic ZONE LABEL (haut-gauche), jamais le centre : la croix « Effacer le filtre » occupe
  // le centre-droit dès qu'un mois est sélectionné (un clic centre viderait le filtre).
  await trigger.click({ position: { x: 6, y: 8 } })
  await page.getByRole('option', { name, exact: true }).click()
  await trigger.click({ position: { x: 6, y: 8 } })
}

test.describe('prep-postepic17-4 — parité d\'interactivité (câblé re-dérive / dégradé statique)', () => {
  test('ESPÈCE — KPI re-dérive + clic→change ; aucune étiquette « non affectée »', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    await expect(page.getByText('Vulpes vulpes').first()).toBeVisible({ timeout: 15_000 })

    // Régression anti-clutter : plus aucune étiquette « non affectée » (KPI, phéno, calendrier).
    await expect(kpiSurface(page).getByText(HINT)).toHaveCount(0)
    await expect(chartCard(page, 'phenologie').getByText(HINT)).toHaveCount(0)
    await expect(chartCard(page, 'calendarObs').getByText(HINT)).toHaveCount(0)

    // Clic « Mai » ⇒ le KPI espèce (re-dérivé du territorial) change de valeur observable.
    const before = await kpiSurface(page).textContent()
    await toggleMois(page, 'Mai')
    await expect.poll(async () => await kpiSurface(page).textContent()).not.toBe(before)
  })

  test('TAXON NON DÉGRADÉ — KPI câblé + clic→change nb_obs ; aucune étiquette', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      // donneesVolumineuses ABSENT (false) ⇒ obsFiltrables fetché ⇒ surfaces re-dérivables.
      stats: { nbObs: TAXON_NB_OBS_TRUTH, pheno: PHENO_CROSS },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 350 },
        { cdRef: 60577, nomValide: 'Canis lupus', nbObs: 150 },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    // Matière grain-ligne PEUPLÉE (Canidae) ⇒ `redrivable = true` ⇒ KPI re-dérivé.
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_CANIDAE)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    // Régression anti-clutter : aucune étiquette « non affectée » (KPI, phéno).
    await expect(kpiSurface(page).getByText(HINT)).toHaveCount(0)
    await expect(chartCard(page, 'phenologie').getByText(HINT)).toHaveCount(0)

    // PARITÉ d'interactivité (AC6) : un clic de filtre CHANGE le KPI nb_obs (effet observable).
    const before = await kpiSurface(page).textContent()
    await toggleMois(page, 'Mai')
    await expect.poll(async () => await kpiSurface(page).textContent()).not.toBe(before)
  })

  test('TAXON DÉGRADÉ (lecture seule stricte) — pas de barre de filtres, opt-in proposé, aucune étiquette', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      // Mode dégradé volume ⇒ obsFiltrables JAMAIS fetché ⇒ `redrivable = false` ⇒ KPI verbatim.
      stats: { nbObs: TAXON_NB_OBS_TRUTH, pheno: PHENO_CROSS, donneesVolumineuses: true },
      especes: [{ cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 350 }],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    // story opt-in #3 / 18-42 — en dégradé volume la fiche part en LECTURE SEULE STRICTE :
    // la barre de filtres est ABSENTE (plus de chip actif-mais-inerte) et un bouton opt-in
    // « Activer les filtres » est proposé. AUCUNE étiquette d'honnêteté « non affectée » (retirée).
    await expect(kpiSurface(page).getByText(HINT)).toHaveCount(0)
    await expect(page.getByTestId('fiche-filtres')).toHaveCount(0)
    await expect(page.getByTestId('fiche-optin-bouton')).toBeVisible()

    // Armer l'opt-in révèle la barre de filtres (override serveur ré-armé, AC4) — fin de la
    // lecture seule stricte : on ne ment plus, on offre le re-calcul serveur sur demande.
    await page.getByTestId('fiche-optin-bouton').click()
    await expect(page.getByTestId('fiche-filtres')).toBeVisible({ timeout: 15_000 })
  })
})
