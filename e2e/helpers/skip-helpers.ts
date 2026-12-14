// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Helpers de skip gracieux pour la suite Playwright (Story 7-33).
 *
 * Consolide les deux helpers historiques :
 *   - `skipIfAccessGateActive` (introduit story 7-32 polish responsive mobile,
 *     défini localement dans `responsive-mobile.spec.ts`)
 *   - `skipIfGated` (introduit story `backlog-a11y-sweep-30-composants`, défini
 *     localement dans `axe-pages.spec.ts`)
 *
 * Les deux gèrent la même réalité : si le gate `site_access` admin est activé,
 * la page redirige vers `/acces` et les assertions de la suite tombent en
 * faux-négatif. La sémantique diffère :
 *   - `skipIfAccessGateActive` : skip silencieux pour les pages publiques
 *     (l'opérateur doit désactiver le gate avant la passe E2E).
 *   - `skipIfGated` : skip silencieux pour les pages tagguées `skipIfGated=true`,
 *     hard fail pour les pages admin/login (toujours accessibles).
 *
 * Cf. `e2e/README.md` pour la procédure pré-merge (`ACCESS_GATE` + ordre `kill 3000`).
 */
import { test } from '@playwright/test'
import type { Page } from '@playwright/test'

/**
 * Skip si la page est sur `/acces` (gate `site_access` admin actif).
 * Retourne `true` si le test doit short-circuiter (caller fait `if (...) return`).
 */
export async function skipIfAccessGateActive(page: Page): Promise<boolean> {
  if (page.url().includes('/acces')) {
    test.skip(true, 'site_access gate admin activé (cookie obs_access requis) — désactiver via /admin/securite avant la passe E2E')
    return true
  }
  return false
}

/**
 * Description d'une page pour `handleGateRedirect` : couple URL / politique de skip.
 */
export interface GatedPageDef {
  name: string
  url: string
  /** `true` → skip gracieux ; `false` → hard fail (page devrait être toujours accessible). */
  skipIfGated: boolean
}

/**
 * Skip ou fail selon la politique de la page si redirect `/acces` détecté.
 * Renvoie `true` si la page est utilisable, `false` si le test doit return.
 *
 * Pages admin/login (skipIfGated=false) → hard fail si redirect détecté
 * (ces pages ne sont pas couvertes par le gate site_access).
 */
export function handleGateRedirect(page: Page, def: GatedPageDef): boolean {
  if (!page.url().includes('/acces')) return true
  if (def.skipIfGated) {
    console.warn(`⚠️  ${def.name}: site_access gate active — page skippée. Désactiver via /admin pour audit complet.`)
    test.skip(true, `Site_access gate active sur ${def.name} (skipIfGated=true)`)
    return false
  }
  // skipIfGated=false → hard fail
  throw new Error(`${def.name} (${def.url}) ne devrait pas être gated — la gate site_access ne couvre pas /admin/login.`)
}

// Alias rétro-compat pour AC7 / AC8 Story 7-33 — la spec mentionne `skipIfGated`,
// le code a renommé en `handleGateRedirect` lors de la consolidation. Cet alias
// permet aux call-sites historiques (et lecteurs de la spec) de retrouver le
// nom attendu, sans dupliquer la logique.
export { handleGateRedirect as skipIfGated }
