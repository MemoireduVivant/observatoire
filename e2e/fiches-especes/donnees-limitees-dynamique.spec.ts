// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — bascule `donneesLimitees` DYNAMIQUE + état vide digne + cas dégradé tooLarge
 * (Epic 15, story 15-11 — AC3/AC4/AC4bis).
 *
 * Verrouille **CS4** sans DB (bypass `obs_e2e_bypass` + mocks `page.route`) — c'est le
 * RISQUE E2E n°1 (B.3) : `donneesLimitees` n'est plus statique, il bascule selon le
 * filtre. La fixture `TERRITOIRES_SUB5` porte un territoire **sub-5 obs** (Petit-Village,
 * 3 obs) pour piloter la transition.
 *
 * Mécanique : `donneesLimitees ⇔ kpi.nb_obs < 5` (garde A.8, parité Epic 9/10). Sous filtre,
 * seule une somme NULLE sort l'état vide (story `backlog-fiche-filtre-sous-seuil`, bug terrain
 * 2026-10-02 : 2 observations en 2015 annonçaient « Aucune observation »). Sélectionner
 * Petit-Village (3 obs, sous le seuil) ⇒ la grille RESTE. À l'état initial (kpi 503 ≥ 5) :
 * charts, aucun fallback.
 *
 * AC4 (état vide) : Abbeville (200 obs, mai uniquement) × mois « Juin » = 0 obs → phrase
 * éditoriale + bouton réinitialiser, JAMAIS un graphe blanc.
 *
 * AC4bis (tooLarge, taxon géant) : matière `{ rows: [], tooLarge: true, count }` → message
 * « taxon trop large », aucun contrôle de filtre, charts globaux non interactifs (jamais un
 * graphe blanc), `<DonneesLimitees>` ABSENT (garde 15-9 : la matière vide tooLarge ne
 * déclenche PAS le fallback).
 *
 * CI = source de vérité (patron 13-6).
 *
 * @story epic15-11-e2e-etats-filtres-cross-filtering
 * @depends-on src/components/fiche-taxon/FicheEtatVide.tsx
 * @depends-on src/components/fiche-taxon/FicheFiltres.tsx
 * @depends-on src/components/fiche-taxon/FicheTropLargeNotice.tsx
 * @invariant data-testid="fiche-etat-vide" (état vide digne — bascule donneesLimitees / 0 obs)
 * @invariant data-testid="fiche-filtres" (zone filtres — collapsée si tooLarge)
 * @invariant data-testid="fiche-trop-large" (message taxon géant — AC4bis)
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
  mockFicheTerritoiresTooLarge,
  mockFicheObsFiltrables,
  TERRITOIRES_SUB5,
  PHENO_SUB5,
  TOP_ITEMS_CROSS,
  PHENO_CROSS,
  KPI_NB_OBS_SUB5,
  SUB5_NOM,
  ABBEVILLE_NOM,
} from './ficheFiltresFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
const REGNE = FIXTURES_TAXONS_SUPRA.animalia // règne 183716 — « taxon géant »
const FAM = FIXTURES_TAXONS_SUPRA.canidae // famille 186214 — taxon petit (cumul→0 testable)

function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  return page.goto(url).then(() => page.waitForLoadState('domcontentloaded')).then(() => {
    if (page.url().includes('/acces')) {
      test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
      return false
    }
    return true
  })
}

const etatVide = (page: Page): Locator => page.getByTestId('fiche-etat-vide')
const sectionStats = (page: Page): Locator => page.getByRole('region', { name: 'Section Stats relations' })
const donneesLimitees = (page: Page): Locator => page.getByRole('region', { name: 'Section Données limitées' })
const territoireCombo = (page: Page): Locator => page.getByRole('combobox', { name: 'Filtrer par territoire' })

/** Sélectionne un territoire par nom via le typeahead (≥ 2 car. → listbox → option). */
async function selectTerritoire(page: Page, query: string, nom: string): Promise<void> {
  await territoireCombo(page).fill(query)
  await page.getByRole('option', { name: nom }).click()
}

/** story 18-21 — MOIS = dropdown partagé (`MonthSelect`). Toggle = ouvrir / cliquer / refermer. */
async function toggleMois(page: Page, name: string): Promise<void> {
  const trigger = page.getByRole('combobox', { name: "Mois d'observation" })
  // Clic ZONE LABEL (haut-gauche), jamais le centre : la croix « Effacer le filtre » occupe
  // le centre-droit dès qu'un mois est sélectionné (un clic centre viderait le filtre).
  await trigger.click({ position: { x: 6, y: 8 } })
  await page.getByRole('option', { name, exact: true }).click()
  await trigger.click({ position: { x: 6, y: 8 } })
}

test.describe('Filtre sous le seuil — territoire sub-5 (CS4, backlog-fiche-filtre-sous-seuil)', () => {
  test('espèce : état initial charts (garde) → sélection sub-5 → la grille reste', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_SUB5, pheno: PHENO_SUB5, topType: 'com', topItems: TOP_ITEMS_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_SUB5)

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    // GARDE (CS4) : état initial NON filtré, kpi 503 ≥ 5 → charts, AUCUN fallback.
    await expect(sectionStats(page)).toBeVisible({ timeout: 15_000 })
    await expect(etatVide(page)).toHaveCount(0)
    await expect(donneesLimitees(page)).toHaveCount(0)

    // Sélection du territoire sub-5 (3 obs) : 3 observations ne sont pas « aucune » → grille.
    await selectTerritoire(page, 'Petit', SUB5_NOM)
    await expect(sectionStats(page)).toBeVisible()
    await expect(etatVide(page)).toHaveCount(0)
    await expect(donneesLimitees(page)).toHaveCount(0)
  })
})

test.describe('État vide digne — filtre territoire × période à 0 obs (AC4)', () => {
  test('espèce : Abbeville (mai) + mois Juin = 0 obs → phrase éditoriale, jamais un graphe blanc', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_SUB5, pheno: PHENO_SUB5, topType: 'com', topItems: TOP_ITEMS_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_SUB5)

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    await expect(sectionStats(page)).toBeVisible({ timeout: 15_000 })

    // Abbeville (200 obs en mai ≥ seuil) → charts toujours présents (pas de fallback).
    await selectTerritoire(page, 'Abbev', ABBEVILLE_NOM)
    await expect(sectionStats(page)).toBeVisible()
    await expect(etatVide(page)).toHaveCount(0)

    // + mois « Juin » (Abbeville n'a aucune obs en juin) → 0 obs → état vide DIGNE.
    await toggleMois(page, 'Juin')
    await expect(etatVide(page)).toBeVisible()
    // Phrase éditoriale qui NOMME la cause (story filtres-especes 11, AC7, `f9479dbb`) : elle a
    // remplacé « le filtre est peut-être trop étroit » dès qu'un filtre est nommable.
    await expect(etatVide(page)).toContainText(/dans Abbeville en juin/)
    await expect(etatVide(page)).toContainText(/Retirez un filtre/)
    // JAMAIS un graphe blanc : la zone stats + la phéno ne sont pas rendues. (Le classement
    // « top territoires » qu'on vérifiait ici a quitté la fiche avec 16-11, `8ed5feb1`.)
    await expect(sectionStats(page)).toHaveCount(0)
    await expect(page.getByTestId('fiche-chart-phenologie')).toHaveCount(0)
    // Sortie possible depuis l'état vide DIGNE (temporel actif → « Réinitialiser les filtres »).
    // Scopé à la région état-vide par robustesse — depuis prep-postEpic15-5, ce libellé
    // n'existe plus QUE dans FicheEtatVide (la zone filtres porte « Tout effacer »).
    await expect(etatVide(page).getByRole('button', { name: 'Réinitialiser les filtres' })).toBeVisible()
  })
})

// prep-postepic17-4 (AC3) — l'état vide cumul→0 est COHÉRENT espèce ET taxon : le taxon
// supra rend le MÊME <FicheEtatVide> (grain « supra », copy « recensé ») quand le cumul de
// filtres tombe à 0. Verrouille la parité (le mécanisme est partagé : même
// `derived.filtreSansObservation` dans les deux Explorables).
test.describe('Filtre sous le seuil puis à 0 — TAXON supra (parité)', () => {
  test('famille : sélection sub-5 → grille ; + mois vide → état vide digne → réinitialiser', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, FAM.rang, FAM.cdRef, {
      stats: { nbObs: KPI_NB_OBS_SUB5, pheno: PHENO_SUB5, topType: 'com', topItems: TOP_ITEMS_CROSS },
      especes: [{ cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 350 }],
    })
    await mockFicheTerritoires(page, TERRITOIRES_SUB5)
    // Matière grain-ligne vide (axes 17-5 masqués) — neutre pour la bascule donneesLimitees,
    // qui dérive de la matière territoriale agrégée ; évite tout aléa réseau sur la route.
    await mockFicheObsFiltrables(page, { rows: [], statutsParEspece: {} })

    if (!(await gotoOrSkip(page, `/taxon/${FAM.rang}/${FAM.cdRef}`))) return

    // GARDE : état initial NON filtré, kpi 503 ≥ 5 → charts, AUCUN état vide.
    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    await expect(etatVide(page)).toHaveCount(0)

    // Sélection sub-5 (3 obs) : pas d'état vide (parité espèce).
    await selectTerritoire(page, 'Petit', SUB5_NOM)
    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible()
    await expect(etatVide(page)).toHaveCount(0)

    // Abbeville (mai seulement) × Juin = 0 obs → état vide digne, sortie « tous les filtres ».
    await selectTerritoire(page, 'Abbev', ABBEVILLE_NOM)
    await toggleMois(page, 'Juin')
    await expect(etatVide(page)).toBeVisible()
    await etatVide(page).getByRole('button', { name: 'Réinitialiser les filtres' }).click()
    await expect(etatVide(page)).toHaveCount(0)
  })
})

test.describe('Dégradation honnête tooLarge — taxon géant (AC4bis)', () => {
  test('règne : message « taxon trop large », aucun contrôle de filtre, DonneesLimitees absent', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, REGNE.rang, REGNE.cdRef, {
      stats: { nbObs: 2_000_000, pheno: PHENO_CROSS, topType: 'com', topItems: TOP_ITEMS_CROSS },
    })
    await mockFicheTerritoiresTooLarge(page, 277_000)

    if (!(await gotoOrSkip(page, `/taxon/${REGNE.rang}/${REGNE.cdRef}`))) return

    // Message éditorial HONNÊTE « taxon trop large ».
    await expect(page.getByTestId('fiche-trop-large')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Taxon trop large pour le filtrage interactif')).toBeVisible()

    // AUCUN contrôle de filtre rendu (zone filtres collapsée — available* vides).
    await expect(page.getByTestId('fiche-filtres')).toHaveCount(0)
    await expect(territoireCombo(page)).toHaveCount(0)
    // story 18-21 — MOIS = dropdown : l'absence du contrôle = combobox « Mois d'observation » absent.
    await expect(page.getByRole('combobox', { name: "Mois d'observation" })).toHaveCount(0)

    // Le reste de la fiche reste fonctionnel : charts globaux NON interactifs rendus
    // (jamais un graphe blanc) — pas d'invite « Cliquez une barre pour filtrer ».
    await expect(page.getByRole('region', { name: 'Section Statistiques' })).toBeVisible()
    // La phéno tient lieu de « chart global » depuis que le classement « top territoires » a quitté
    // la fiche (16-11, `8ed5feb1`).
    await expect(page.getByTestId('fiche-chart-phenologie').first()).toBeVisible()
    await expect(page.getByText('Cliquez une barre pour filtrer')).toHaveCount(0)

    // <DonneesLimitees> ABSENT : la matière vide tooLarge ne déclenche PAS le fallback
    // (garde 15-9 AC4bis) ; l'état vide non plus (aucun filtre posable).
    await expect(donneesLimitees(page)).toHaveCount(0)
    await expect(etatVide(page)).toHaveCount(0)
  })
})
