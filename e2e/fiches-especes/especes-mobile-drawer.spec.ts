// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — `/especes` MOBILE : drawer hamburger exposant zones 5 (liste/recherche/card)
 * + 6 (filtres taxo). Story prep-postepic10-4 (possède le différé Chunk D DW3 :
 * « mobile /especes totalement non testé »).
 *
 * La suite `catalogue-especes.spec.ts` force 1440×900 (desktop) → le layout mobile
 * (`lg:hidden`) n'était JAMAIS rendu en CI. Ce spec couvre, en viewport
 * mobile (~390×844) et SANS base de données (mock catalogue + bypass signé) :
 *   - AC1 : ouvrir le hamburger → drawer plein écran (role=dialog) listant/cherchant
 *     les espèces + filtres taxo, fermable (✕ et Escape) ;
 *   - AC4 : retour focus au hamburger à la fermeture (FocusLock returnFocus) ;
 *   - AC3 : clic d'un nœud d'arbre → badge incrémenté, drawer NON auto-ouvert ;
 *   - AC6 : à 1440×900 la sidebar desktop reste intacte (zones 5/6 montées).
 *
 * ⚠️ Le layout `/especes` rend DEUX arbres et DEUX jeux de zones 5/6 (desktop +
 * mobile), l'un masqué en CSS selon le viewport. On scope donc les interactions du
 * drawer au `role="dialog"` et les clics de nœuds aux éléments VISIBLES (`:visible`).
 */
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import {
  CATALOGUE_FIXTURE,
  mockCatalogueEspeces,
  treeNodeTestId,
  type MockCatalogueOptions,
} from './catalogueFixtures'

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Mocke le catalogue puis charge `/especes`. */
async function gotoEspeces(
  page: Page,
  fixture = CATALOGUE_FIXTURE,
  opts: MockCatalogueOptions = {},
) {
  await mockCatalogueEspeces(page, fixture, opts)
  await page.goto('/especes')
}

/** Locator d'un nœud d'arbre VISIBLE (mobile) par son chemin taxonomique. */
function treeNode(page: Page, ...path: string[]) {
  return page.locator(`[data-testid="${treeNodeTestId(...path)}"]:visible`)
}

/**
 * Hamburger (ouvre le drawer). Une seule affordance visible au viewport mobile. Story
 * backlog-bandeau-7 (D7-2) : le bouton du menu de la page, « Menu de la page[, N filtres actifs] ».
 */
function hamburger(page: Page) {
  return page.getByRole('button', { name: /^Menu de la page/ })
}

// Viewport mobile (iPhone 12-ish) : garantit le layout `lg:hidden` (< 1024px).
test.describe('Mobile /especes — drawer hamburger zones 5/6', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('ouvre le drawer → liste / recherche / filtre les espèces → ferme (✕) + retour focus', async ({ page }) => {
    await gotoEspeces(page)

    // Au repos : pas de drawer, hamburger présent.
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const burger = hamburger(page)
    await expect(burger).toBeVisible()

    // Ouvre → panneau plein écran (role=dialog) listant les espèces.
    await burger.click()
    const drawer = page.getByRole('dialog')
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('button', { name: /^Sélectionner / })).toHaveCount(4)

    // Recherche locale « renard » → 1 résultat.
    const search = drawer.getByLabel("Nom de l'espèce")
    await search.fill('renard')
    await expect(drawer.getByRole('button', { name: /^Sélectionner / })).toHaveCount(1)
    await expect(drawer.getByText('Renard roux')).toBeVisible()
    await search.fill('')

    // Filtre taxo via le panneau « Filtres » du drawer (story prep-postepic10-13 — V6 :
    // convergence sur `FiltresPanel`, fin du « Nouveau filtre »). Classe → Mammifères. Chaque
    // option porte son nombre d'espèces (« Mammifères 2 ») : d'où le nom par motif.
    // Story backlog-bandeau-7 (D7-7) : le résumé du menu (une ligne, « Modifier les filtres »),
    // qui ouvre l'écran « Filtres » (il remplace l'accordéon de backlog-mobile-2).
    // backlog-smartphone-4 (AC11) : le champ Classe y est une LIGNE « Classe : Toutes › » qui
    // ouvre un écran de choix (niveau 3) ; on y coche, puis « Retour » ramène à l'écran
    // « Filtres ». Même écriture qu'avant (`applyFilterEvent`, même puce).
    const modifier = drawer.getByTestId('menu-filtres-modifier')
    await modifier.click()
    const ecranFiltres = drawer.getByTestId('menu-filtres-ecran')
    await expect(ecranFiltres).toBeVisible()
    await ecranFiltres.getByRole('button', { name: 'Classe : Toutes' }).click()
    const ecranChoix = drawer.getByTestId('ecran-de-choix')
    // Valeur affichée en français depuis les libellés FR des filtres taxo (contrat `value = latin`,
    // `label = français`) : l'option et la puce disent « Mammifères », le store garde « Mammalia ».
    await ecranChoix.getByRole('option', { name: /^Mammifères/ }).click()
    await expect(ecranChoix.getByRole('option', { name: /^Mammifères/ })).toHaveAttribute('aria-selected', 'true')
    await ecranChoix.getByRole('button', { name: 'Retour', exact: true }).click()
    await expect(ecranFiltres.getByRole('button', { name: 'Classe : Mammifères' })).toBeFocused()
    // La puce est en tête de l'écran « Filtres » ; retour au menu (pied de l'écran), dont le
    // résumé dit combien de filtres sont actifs.
    await expect(ecranFiltres.getByRole('button', { name: /Retirer le filtre Classe: Mammifères/ })).toBeVisible()
    await ecranFiltres.getByRole('button', { name: /^Retour · / }).click()
    await expect(ecranFiltres).toHaveCount(0)
    await expect(modifier).toHaveAccessibleName('Modifier les filtres, 1 filtre actif')
    // Cards réduites aux Mammifères (Renard + Loutre = 2).
    await expect(drawer.getByRole('button', { name: /^Sélectionner / })).toHaveCount(2)

    // Ferme via ✕ → drawer disparu + focus rendu au hamburger (FocusLock returnFocus).
    // backlog-smartphone-2 : le X rond de l'en-tête de feuille, nommé par ce qu'il ferme.
    await drawer.getByRole('button', { name: 'Fermer le menu' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(hamburger(page)).toBeFocused()
  })

  test('Escape ferme le drawer + rend le focus au hamburger', async ({ page }) => {
    await gotoEspeces(page)
    await hamburger(page).click()
    await expect(page.getByRole('dialog')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(hamburger(page)).toBeFocused()
  })

  test('clic d\'un nœud d\'arbre → badge incrémenté, drawer NON auto-ouvert (D3b/AC3)', async ({ page }) => {
    await gotoEspeces(page)

    // État initial : pas de badge (hamburger sans mention de filtre actif), drawer fermé.
    await expect(hamburger(page)).toBeVisible()
    await expect(page.getByRole('button', { name: /filtre actif/ })).toHaveCount(0)

    // Clic sur le Règne Animalia — nœud peu profond TOUJOURS rendu (le focus-map LOD
    // au zoom fit-whole du petit viewport mobile élague les nœuds profonds : on cible
    // donc un rang haut, déterministe). Le mesh Nivo intercepte → force.
    await treeNode(page, 'Animalia').click({ force: true })

    // Badge → 1 filtre actif (porté par le nom du bouton du menu).
    await expect(page.getByRole('button', { name: 'Menu de la page, 1 filtre actif' })).toBeVisible()
    // PAS d'auto-ouverture (D3b) : aucun dialog rendu.
    await expect(page.getByRole('dialog')).toHaveCount(0)

    // En ouvrant le drawer, le chip taxo (zone 6) posé par l'arbre est présent et la
    // card mise en avant (promotedTaxon, D3a) a survécu au cycle fermé→ouvert.
    await page.getByRole('button', { name: 'Menu de la page, 1 filtre actif' }).click()
    const drawer = page.getByRole('dialog')
    await expect(drawer).toBeVisible()
    // Story backlog-bandeau-7 (D7-7) : le résumé dit combien dès l'ouverture ; la puce est en tête
    // de l'écran « Filtres ».
    const modifier = drawer.getByTestId('menu-filtres-modifier')
    await expect(modifier).toHaveAccessibleName('Modifier les filtres, 1 filtre actif')
    await modifier.click()
    await expect(drawer.getByTestId('menu-filtres-ecran').getByRole('button', { name: /Retirer le filtre Règne:/ })).toBeVisible()
  })

  test('scan axe — drawer ouvert : 0 violation critical/serious (AC4)', async ({ page }) => {
    await gotoEspeces(page)
    await hamburger(page).click()
    const drawer = page.getByRole('dialog')
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('button', { name: /^Sélectionner / }).first()).toBeVisible()
    await page.waitForTimeout(300) // stabilité layout post-ouverture

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()

    const blocking = results.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious',
    )
    expect(
      blocking,
      JSON.stringify(blocking.map((v) => ({ id: v.id, nodes: v.nodes.length })), null, 2),
    ).toEqual([])
  })
})

// ─── AC6 — non-régression desktop (sidebar zones 5/6 intacte) ───────────────────

test.describe('Desktop /especes — sidebar inchangée (Garde #1)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('à ≥1024px : zone 5 + filtres taxo montés dans la sidebar, pas de drawer mobile', async ({ page }) => {
    await gotoEspeces(page)
    // La sidebar desktop liste les espèces (cards) + expose les filtres taxo.
    await expect(page.getByRole('button', { name: /^Sélectionner / }).first()).toBeVisible()
    await expect(page.getByLabel("Nom de l'espèce")).toBeVisible()
    // Aucun drawer ouvert (le hamburger mobile est masqué en CSS au desktop).
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})
