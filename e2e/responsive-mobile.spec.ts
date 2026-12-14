// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests E2E — Responsive mobile (Story 7.32)
 *
 * Couvre les ACs fonctionnels automatisables :
 *  - AC1 : Top espèces scrollable horizontalement (mobileMinWidth: 600)
 *  - AC2 : compteur + pastille de Liste des espèces masqués
 *  - AC4 : onglets ShareExportModal (déplacé dans `e2e/beta-on/responsive-mobile-partage-7-32.spec.ts`)
 *  - AC5 : bouton Retour à l'accueil dans le cadre de tête, cible ≥ 44 px (réécrit par mobile-4)
 *  - AC6 : légende choroplèthe positionnée à gauche < sm (skipée si choroplèthe non activée)
 *  - AC8 : au chargement, les contrôles de filtre ne sont pas déployés (réécrit par 28-3.3)
 *
 * AC3 (icônes stat comparaison masquées) et AC7 (menu "..." sans débord) sont
 * validés visuellement par l'opérateur lors du smoke pré-merge — l'automatisation
 * E2E serait coûteuse et fragile (positionnement absolu + Modal multi-cards).
 *
 * Trois device profiles couverts : iPhone SE (375 × 667), iPhone 14 (390 × 844),
 * Pixel 7 (412 × 915).
 *
 * Story 7-33 — `withCleanPreview()` force un AdminConfig propre côté server pour
 * stabiliser la liste des stats actives par défaut. Helpers `skipIfAccessGateActive`
 * extraits dans [e2e/helpers/skip-helpers.ts](e2e/helpers/skip-helpers.ts).
 */
import { test, expect } from '@playwright/test'
import { mockTerritoireAPIs, mockHomeAPIs, MOCK_ZONE_CODE, withCleanPreview } from './helpers/mock-api'
import { skipIfAccessGateActive } from './helpers/skip-helpers'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const TERRITOIRE_URL = withCleanPreview(`/territoire/${TYPE}/${CODE}`)

const DEVICE_PROFILES = [
  { name: 'iPhone SE', viewport: { width: 375, height: 667 } },
  { name: 'iPhone 14', viewport: { width: 390, height: 844 } },
  { name: 'Pixel 7',   viewport: { width: 412, height: 915 } },
] as const

async function waitForTerritoirePage(page: import('@playwright/test').Page) {
  // Donner 1.5s au middleware Next.js pour traiter une éventuelle redirection vers /acces.
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(500)
  if (await skipIfAccessGateActive(page)) return
  // Bouton "Retour à l'accueil" rendu immédiatement (pas conditionnel sur les data)
  await expect(
    page.getByRole('button', { name: /retour à l.accueil/i }).first()
  ).toBeVisible({ timeout: 15_000 })
}

for (const profile of DEVICE_PROFILES) {
  test.describe(`Responsive mobile — ${profile.name}`, () => {
    test.use({ viewport: profile.viewport })

    test.beforeEach(async ({ page }) => {
      await mockTerritoireAPIs(page, TYPE, CODE)
    })

    // ─── AC1 — Top espèces scrollable horizontalement ─────────────────────────
    test('AC1 — Top espèces : scrollWidth > clientWidth (scroll horizontal)', async ({ page }) => {
      await page.goto(TERRITOIRE_URL)
      await waitForTerritoirePage(page)

      // Le wrapper scrollable est à l'intérieur de la card identifiée par data-chart-key.
      // MobileScrollContainer rend un div.overflow-x-auto autour du contenu min-width: 600px.
      // Story 7-33 : topEspeces n'est rendu que si defaultVisible=true côté admin
      // config. Avec `withCleanPreview()`, l'état du registre s'applique → topEspeces
      // est défaut visible (cf. src/lib/statsRegistry/taxonomie.ts:97).
      const scroller = page.locator('[data-chart-key="topEspeces"] .overflow-x-auto').first()
      await expect(scroller).toBeVisible({ timeout: 15_000 })

      const overflow = await scroller.evaluate(
        (el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth })
      )
      expect(overflow.scrollWidth).toBeGreaterThan(overflow.clientWidth)
    })

    // ─── AC2 — Compteur + pastille Liste des espèces masqués ──────────────────
    test('AC2 — Liste des espèces : compteur + pastille masqués sur mobile', async ({ page }) => {
      await page.goto(TERRITOIRE_URL)
      await waitForTerritoirePage(page)

      // .species-count-title est wrappé en `hidden sm:inline` → display: none < sm.
      // L'élément est rendu côté DOM mais doit avoir display: none.
      const countTitle = page.locator('.species-count-title').first()
      const isHidden = await countTitle.evaluate(
        (el) => window.getComputedStyle(el).display === 'none'
      ).catch(() => null)
      expect(isHidden, '.species-count-title doit être hidden < sm').toBe(true)

      // Pastille MousePointerClick : le wrapper utilise la classe `.desktop-only-inline-flex`
      // (alias pour `hidden sm:inline-flex` — cf. src/styles/globals.css:209-211 +
      // story backlog-cleanup-dry-admin-pages 2026-05-02). On cible directement ce wrapper
      // et on vérifie que `display === 'none'` < sm.
      // Story 7-33 : ancien test parcourait le DOM ancestor → renamed CSS utility (.hidden →
      // .desktop-only-inline-flex) cassait le selector. Pattern simplifié.
      const pastilleWrapper = page
        .locator('span.desktop-only-inline-flex')
        .filter({ hasText: 'Cliquez sur une ligne pour filtrer par espèce' })
        .first()
      const wrapperCount = await pastilleWrapper.count()
      expect(wrapperCount, 'pastille "Cliquez..." doit avoir un wrapper .desktop-only-inline-flex').toBeGreaterThan(0)
      // Pas de .catch() ici : si evaluate jette (frame nav, detached node), on veut
      // l'erreur réelle propagée — pas un comparateur opaque sur 'unknown'.
      const display = await pastilleWrapper.evaluate(
        (el) => window.getComputedStyle(el).display
      )
      expect(display, 'pastille "Cliquez..." doit être hidden < sm').toBe('none')
    })

    // ─── AC4 — Onglets ShareExportModal : DÉPLACÉ ─────────────────────────────
    // Vit dans `e2e/beta-on/responsive-mobile-partage-7-32.spec.ts` depuis le 2026-10-05 (story
    // `backlog-e2e-reprise-5-mobile-responsive`) : la modale n'existe que sous `?preview=`, inerte
    // sur ce serveur, et sa preuve demande au moins trois onglets, que seul `BETA_PDF` sert.

    // ─── AC5 — Bouton Retour atteignable au pouce ─────────────────────────────
    // Réécrit par `backlog-mobile-4-rythme-vertical-fiches` (T7) : le retour n'est plus une carte
    // pleine largeur mais un petit lien en tête du cadre de tête unique (D4). L'intention d'origine
    // (un retour atteignable au pouce en petit) devient : il est DANS le cadre de tête et sa cible
    // fait au moins 44 px de haut.
    test('AC5 — Header : bouton Retour à l\'accueil dans le cadre de tête, cible ≥ 44 px', async ({ page }) => {
      await page.goto(TERRITOIRE_URL)
      await waitForTerritoirePage(page)

      const backBtn = page.getByRole('button', { name: /retour à l.accueil/i }).first()
      await expect(page.locator('[data-tete-fiche]').getByRole('button', { name: /retour à l.accueil/i })).toHaveCount(1)
      const box = await backBtn.boundingBox()
      expect(box).not.toBeNull()
      expect(box!.height).toBeGreaterThanOrEqual(44)
    })

    // ─── AC6 — Légende choroplèthe à gauche (skipée si non rendue) ────────────
    test('AC6 — Carte d\'accueil : légende choroplèthe à gauche < sm', async ({ page }) => {
      await mockHomeAPIs(page)
      await page.goto(withCleanPreview('/'))
      await page.waitForLoadState('domcontentloaded')
      await page.waitForTimeout(500)
      if (await skipIfAccessGateActive(page)) return

      // La légende choroplèthe n'est rendue que si le mode est activé en admin
      // (`adminConfig.choroplethConfig.enabled`). Sans mock dédié, elle peut être
      // absente : on skip alors gracieusement le test (validation visuelle opérateur).
      const legend = page.locator('p.text-xs.font-semibold').filter({ hasText: /choroplèthe|observations|espèces/i }).first()
      const legendCount = await legend.count()
      if (legendCount === 0) {
        test.skip(true, 'Choroplèthe non activée dans la config admin par défaut — validation visuelle.')
        return
      }

      const wrapper = legend.locator('xpath=ancestor::div[contains(@class, "absolute")]').first()
      const box = await wrapper.boundingBox()
      expect(box).not.toBeNull()
      // < sm : positionnée left-3 (au-dessus de la rangée d’attribution depuis backlog-mobile-8) → left = 12px
      // Tolérance subpixel + éventuel padding parent : 50px max.
      expect(box!.x).toBeLessThan(50)
    })

    // ─── AC8 — les contrôles de filtre ne sont pas déployés au chargement ─────
    /**
     * ⚠️ RÉÉCRIT par la story 28-3.3 (AC13), JAMAIS supprimé. La propriété protégée n'a pas
     * changé — « au chargement, sur téléphone, les filtres ne mangent pas l'écran » — mais sa
     * PREUVE a changé de nœud : sous `petit`, `FilterBar` ne rend plus une carte repliable à
     * chevron (`'Replier/Déplier les filtres'`), elle rend un DÉCLENCHEUR qui ouvre un panneau
     * plein écran. L'ancien sélecteur ne peut donc plus exister, et le réflexe de le rendre
     * silencieux (un `getAllBy` qui prend le premier, ou la suppression du test) est très
     * exactement celui que l'Epic 28 nomme : « le défaut se manifeste comme un test bruyant
     * qu'on rend silencieux ».
     *
     * ⚠️ **L'assertion sur `StatsToggle` est l'ASSERTION-TÉMOIN** (rétro Epic 25, B2) : sans
     * elle, ce test resterait vert sur une page où le chipset des statistiques, lui, serait
     * déployé au chargement.
     * ⚠️ **Réécrite le 2026-10-05** (story `backlog-e2e-reprise-5-mobile-responsive`). Elle
     * cherchait la carte à chevron « Plier statistiques », que 28-3.4 a remplacée sous `petit`
     * par un déclencheur de feuille, comme 28-3.3 l'avait fait pour les filtres. Le bouton
     * n'existait plus : le test rougissait sur « introuvable », pas sur un déploiement. Le témoin
     * porte la même propriété sur le nouveau nœud : déclencheur présent, feuille FERMÉE.
     */
    test('AC8 — au chargement, les contrôles de filtre ne sont pas déployés', async ({ page }) => {
      await page.goto(TERRITOIRE_URL)
      await waitForTerritoirePage(page)

      // backlog-bandeau-3 : sous 1024 px, les filtres sont dans le menu de la page ; son bouton
      // est le déclencheur, menu FERMÉ.
      const declencheur = page.getByTestId('menu-page-trigger')
      await expect(declencheur).toBeVisible({ timeout: 5_000 })
      // Le panneau est FERMÉ : ni déployé, ni monté.
      await expect(declencheur).toHaveAttribute('aria-expanded', 'false')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      // Et aucun dropdown de filtre ne mange l'écran (la propriété d'origine de 7-32).
      await expect(page.locator('[role="combobox"]')).toHaveCount(0)

      // ── ASSERTION-TÉMOIN — le chipset `StatsToggle` est, lui aussi, un déclencheur FERMÉ (28-3.4).
      const statsDeclencheur = page.getByTestId('stats-sheet-trigger').first()
      await expect(statsDeclencheur).toBeVisible({ timeout: 5_000 })
      await expect(statsDeclencheur).toHaveAttribute('aria-expanded', 'false')
      await expect(page.getByTestId('stats-sheet')).toHaveCount(0)
    })
  })
}
