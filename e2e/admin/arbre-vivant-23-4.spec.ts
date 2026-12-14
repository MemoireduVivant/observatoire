// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — composeur admin « Arbre du vivant » (story 23-4).
 *
 * ⚠️ **« Ne pas croire un E2E vert » — poussé à son terme ici.** Le serveur Playwright tourne
 * SANS DB *et* SANS session admin, et il n'existe AUCUN bypass admin (le bypass `obs_e2e_bypass`
 * ne couvre que les fiches publiques `/espece`·`/taxon` — cf. e2e/README.md ; zéro spec admin dans
 * tout le repo). Un E2E ne peut donc PAS rendre la grille du composeur : le middleware
 * (`src/proxy.ts`) redirige toute route `/admin/*` non-publique vers `/admin/login`.
 *
 * La preuve du RENDU ARIA + des garde-fous est donc UNITAIRE :
 *   - `src/app/admin/especes/__tests__/ArbreVivantComposer.test.tsx` (radiogroup, garde
 *     « au moins une vue », bandeau table, presets, save) ;
 *   - `src/app/admin/especes/__tests__/arbreComposerReducers.test.ts` (logique de mutation,
 *     invariant `default ∈ available`) ;
 *   - `src/lib/__tests__/representationsCatalog.test.ts` (presets idempotents).
 *
 * Ce spec ne prouve donc QUE ce qu'un client non authentifié peut voir : la route EXISTE et est
 * PROTÉGÉE (elle ne fuit pas le composeur au public). C'est honnête et suffisant — la persistance
 * et le hot-reload ne sont pas testables sans DB (patron shim `share_menu`, 23-3).
 *
 * @story 23-4-composeur-admin-arbre-vivant
 * @depends-on src/proxy.ts (auth gate /admin/*)
 */
import { test, expect } from '@playwright/test'

// Story backlog-admin-14a (AC16) : le composeur vit sur « Espèces › Page Espèces » (`/admin/especes`).
// La spec vise la nouvelle URL directement, sans passer par la 308 de `/admin/arbre-vivant`.
test.describe('23-4 — /admin/especes (composeur de l’arbre) : route enregistrée + protégée', () => {
  test('un visiteur non authentifié est redirigé vers /admin/login (jamais le composeur)', async ({ page }) => {
    await page.goto('/admin/especes')
    // Le middleware redirige les routes admin non-publiques vers la page de login.
    await expect(page).toHaveURL(/\/admin\/login/)
    // Garde anti-fuite : le composeur n'est JAMAIS rendu à un anonyme.
    await expect(page.getByRole('radiogroup', { name: /vue d.ouverture/i })).toHaveCount(0)
  })
})
