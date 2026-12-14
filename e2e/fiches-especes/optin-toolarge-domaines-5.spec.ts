// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — débloquer l'opt-in sur les taxons `tooLarge` SANS curseur (story opt-in #5).
 *
 * Suite directe de #3 (bouton) + #4 (interactivité par carte). Le manque corrigé : sur un taxon
 * `tooLarge` (Aves, matière `/territoires` absente par construction) le bouton « Activer les filtres »
 * était ABSENT (gate `!tooLarge`), et même sur un dégradé NON-tooLarge (Columbidae) la barre opt-in
 * n'exposait que mois/année/lieu — les axes LR/statut/sous-taxon n'avaient pas de DOMAINE (grain-ligne
 * sauté). Cette story DÉCOUPLE le bouton de `tooLarge` (AC1) et SOURCE les domaines sans `/territoires` :
 *   - mois statiques 1–12 (AC2), années depuis `kpi.an_min/an_max` (AC2) ;
 *   - LR/statut depuis le cube `/statuts`, sous-taxon depuis le cube `/structure` (AC3) ;
 *   - lieu = unique exception : DÉSACTIVÉ + libellé honnête en `tooLarge` (AC4).
 *
 * PREUVE SANS DB : Aves `tooLarge` + cubes seedés. Avant opt-in #5 : lecture seule stricte, bouton
 * absent. Après le clic : barre utilisable (mois + années + LR + « Affiner sous cette classe ») avec
 * le lieu honnêtement désactivé. Columbidae (dégradé NON-tooLarge) prouve que LR/sous-taxon
 * apparaissent AUSSI là où ils manquaient (AC7).
 *
 * Sans DB : `withFicheBypass` + mocks `page.route`. CI = source de vérité.
 *
 * @story backlog-fiche-optin-5-debloquer-tooLarge-sans-curseur
 * @invariant data-testid="fiche-optin-bouton" sur tooLarge + data-testid="fiche-lieu-indisponible"
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import {
  mockFicheTerritoires,
  mockFicheTerritoiresTooLarge,
  TERRITOIRES_CROSS,
  PHENO_CROSS,
  STATUTS_CUBE_LR,
  STRUCTURE_TAXO_AVES,
  SAISON_GROUPES,
} from './ficheFiltresFixtures'

/** Seede les cubes lazy : `/statuts` (LR LC/VU) + `/structure` (5 ordres Aves → axe sous-taxon). */
async function mockTaxonCubes(page: Page, rang: string, cdRef: number) {
  const base = `/api/taxons/${rang}/${cdRef}`
  const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p
  await page.route((url) => samePath(url, `${base}/statuts`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STATUTS_CUBE_LR) }),
  )
  await page.route((url) => samePath(url, `${base}/structure`), (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ especes: STRUCTURE_TAXO_AVES, saisonnaliteGroupe: SAISON_GROUPES }),
    }),
  )
  await page.route((url) => samePath(url, `${base}/journalier`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ journalier: [] }) }),
  )
}

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('story opt-in #5 — opt-in débloqué sur tooLarge + domaines sans /territoires', () => {
  test('Aves tooLarge : bouton présent → barre utilisable (mois/années/LR/sous-taxon) + lieu honnête', async ({ page }) => {
    const TAX = FIXTURES_TAXONS_SUPRA.aves
    await withFicheBypass(page)
    await mockTaxonCubes(page, TAX.rang, TAX.cdRef)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      // Volume massif + drapeau ⇒ lecture seule stricte au montage ; an_min/an_max bornent l'axe année.
      stats: { nbObs: 2_150_000, donneesVolumineuses: true, nbEspeces: 5, anMin: 1985, anMax: 2024, pheno: PHENO_CROSS },
      especes: [],
    })
    // tooLarge : matière /territoires absente par construction (lieu réellement indisponible).
    await mockFicheTerritoiresTooLarge(page, 277_000)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    // AC1 — état initial : lecture seule stricte MAIS le bouton est désormais PRÉSENT sur tooLarge
    // (avant opt-in #5, le gate `!tooLarge` l'aurait masqué). La barre de filtres est encore absente.
    await expect(page.getByTestId('fiche-trop-large')).toBeVisible()
    const bouton = page.getByTestId('fiche-optin-bouton')
    await expect(bouton).toBeVisible()
    await expect(page.getByTestId('fiche-filtres')).toHaveCount(0)

    // Opt-in : le bandeau s'efface, la barre prend le relais.
    await bouton.click()
    await expect(page.getByTestId('fiche-trop-large')).toHaveCount(0)
    await expect(page.getByTestId('fiche-filtres')).toBeVisible({ timeout: 15_000 })

    // AC2 — mois statiques 1–12 (combobox `MonthSelect`) + années depuis le KPI (input « Depuis l'année »).
    await expect(page.getByRole('combobox', { name: "Mois d'observation" })).toBeVisible()
    await expect(page.getByLabel("Depuis l'année")).toBeVisible()

    // AC3 — domaine LR sourcé du cube `/statuts` (dropdown Liste Rouge présent, story epic18-39b)
    // + sous-taxon sourcé du cube `/structure` (contrôle « Affiner sous cette classe », ordres Aves).
    await expect(page.getByRole('combobox', { name: 'Statuts de listes rouges' })).toBeVisible()
    await expect(page.getByTestId('fiche-affiner-taxo')).toBeVisible()

    // AC4 — lieu = unique exception : contrôle DÉSACTIVÉ + libellé honnête (jamais un domaine vide muet).
    await expect(page.getByTestId('fiche-lieu-indisponible')).toBeVisible()
  })

  test('Columbidae dégradé NON-tooLarge : LR + sous-taxon désormais disponibles aussi (AC7)', async ({ page }) => {
    const TAX = FIXTURES_TAXONS_SUPRA.columbidae
    await withFicheBypass(page)
    await mockTaxonCubes(page, TAX.rang, TAX.cdRef)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      stats: { nbObs: 90_000, donneesVolumineuses: true, nbEspeces: 5, anMin: 1990, anMax: 2024, pheno: PHENO_CROSS },
      especes: [],
    })
    // Matière /territoires SERVIE (NON tooLarge) ⇒ lieu reste normal ; le grain-ligne reste sauté
    // (donneesVolumineuses) ⇒ LR/sous-taxon doivent venir des cubes (le manque que #5 comble).
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    await page.getByTestId('fiche-optin-bouton').click()
    await expect(page.getByTestId('fiche-filtres')).toBeVisible({ timeout: 15_000 })

    // AC3/AC7 — LR (cube /statuts) + sous-taxon (cube /structure) présents même hors tooLarge.
    await expect(page.getByRole('combobox', { name: 'Statuts de listes rouges' })).toBeVisible()
    await expect(page.getByTestId('fiche-affiner-taxo')).toBeVisible()
    // Lieu NORMAL (matière servie) ⇒ PAS de contrôle honnête désactivé.
    await expect(page.getByTestId('fiche-lieu-indisponible')).toHaveCount(0)
  })
})
