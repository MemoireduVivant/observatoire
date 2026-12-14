// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — représentation TABLE de l'arbre du vivant (`/especes`), navigation clavier + axe
 * (Story 23-2, AC9). Prouve, dans un vrai navigateur et SANS base de données :
 *   - le backbone a11y `role="tree"` est monté (`.sr-only`) inconditionnellement ;
 *   - navigation clavier : →/← déplie/replie, ↑/↓ déplacent le roving tabindex (un seul
 *     `tabindex=0`), Entrée cadre le cross-filter (round-trip store observable via la pastille
 *     « Filtres ») ;
 *   - scan `@axe-core/playwright` (WCAG structurel) sans violation critical/serious.
 *
 * ⚠️ **NE PAS CROIRE UN E2E VERT** (précédent shim `share_menu`) : le serveur Playwright tourne
 * SANS DB → toujours la branche « défauts ». Cet E2E **ne prouve PAS** la sélection
 * `representations_config` ni le résolveur `?repr` (ils n'existent pas encore — 23-3/23-4). La
 * preuve de la frontière cross-filter reste **unitaire** (`representationContract.test.tsx`).
 * ⚠️ **axe-vert ≠ conformité** : axe ne teste ni la navigation clavier ni les annonces SR.
 * Passe manuelle VoiceOver+NVDA due avant ship (checklist `docs/accessibility.md`).
 *
 * @story 23-2
 * @depends-on src/components/dashboards/representations/{RepresentationHost,TaxoTreeTable}.tsx
 */
import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { gotoEspeces } from '../fiches-especes/catalogueHelpers'
import { attendreAnimationsFinies } from '../helpers/axe'

// Viewport desktop large : le layout `lg:` (≥ 1024px) monte l'arbre desktop ; le sous-arbre
// mobile (`lg:hidden`) est en `display:none` → hors arbre a11y (une seule `role=tree`).
test.use({ viewport: { width: 1440, height: 900 } })

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

test.describe('Arbre du vivant — représentation TABLE (backbone a11y, clavier)', () => {
  test('le backbone role="tree" est monté et replié sur les règnes', async ({ page }) => {
    await gotoEspeces(page)
    const tree = page.getByRole('tree').first()
    await expect(tree).toBeAttached()
    // Replié par défaut : au moins un règne (aria-level=1), aucun descendant encore visible.
    await expect(tree.locator('[role="treeitem"][aria-level="1"]').first()).toBeAttached()
    // Roving tabindex : exactement un treeitem focusable.
    await expect(tree.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1)
  })

  test('→ déplie, ↑/↓ déplacent le roving, Entrée cadre le cross-filter', async ({ page }) => {
    await gotoEspeces(page)
    const tree = page.getByRole('tree').first()
    const first = tree.locator('[role="treeitem"][aria-level="1"]').first()
    await first.focus()

    // → déplie le règne actif → un descendant level 2 apparaît + aria-expanded true.
    await page.keyboard.press('ArrowRight')
    await expect(first).toHaveAttribute('aria-expanded', 'true')
    await expect(tree.locator('[role="treeitem"][aria-level="2"]').first()).toBeAttached()
    await expect(tree.locator('[role="group"]').first()).toBeAttached()

    // ↓ déplace le roving : toujours un seul tabindex=0 (et plus le même nœud).
    await page.keyboard.press('ArrowDown')
    await expect(tree.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1)

    // ← replie le retour au parent puis Entrée sur un règne → cross-filter (pastille Filtres).
    await first.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: /Filtres — 1 filtre/ })).toBeVisible()
  })

  test('scan axe (WCAG structurel) — 0 violation critical/serious', async ({ page }) => {
    await gotoEspeces(page)
    await expect(page.getByRole('tree').first()).toBeAttached()
    await attendreAnimationsFinies(page) // l'entrée `fade-in-up` fausse le contraste de l'en-tête
    const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
    // Plus aucun filtre : l'`aria-sort` du bouton de tri, misuse toléré ici jusqu'au 2026-10-05, a
    // été retiré du produit (story backlog-e2e-reprise-3-a11y-axe). Toute violation compte.
    const violations = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
    if (violations.length > 0) {
      console.error(
        `\n/especes arbre TABLE : ${violations.length} violation(s) critical/serious :\n` +
          violations.map((v) => `  - [${v.impact}] ${v.id}: ${v.help}`).join('\n')
      )
    }
    expect(violations, '/especes arbre TABLE : 0 violation critical/serious').toEqual([])
  })
})
