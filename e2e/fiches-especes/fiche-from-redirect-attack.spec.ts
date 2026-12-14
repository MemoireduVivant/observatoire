// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — sécurité Open Redirect sur `?from=`. Story 8-9 AC7.
 *
 * `parseFromHref` (Story 8-1) whiteliste uniquement `/territoire/{type}/{code}`.
 * Toute autre valeur (URL externe, chemin admin, pseudo-protocole) est rejetée
 * → le bouton retour retombe sur `/territoires`, et AUCUN lien ne pointe vers la
 * cible malveillante. `parseFromHref` s'exécute côté serveur quel que soit l'état
 * DB : les invariants de sécurité tiennent même si la fiche elle-même renvoie 404.
 *
 * Story prep-postepic9-3 : la fiche valide est rendue SANS DB via le bypass serveur
 * (`withFicheBypass` + mock `/identite`), sinon la garde SSR lève sans DB → page 500
 * sans lien `/territoires` (invariant 2 en échec). Le bypass garantit un rendu 200
 * déterministe en CI, où le fallback `parseFromHref` produit le lien « Retour ».
 */
import { test, expect } from '@playwright/test'
import { FIXTURES_ESPECES, FIXTURES_TERRITOIRES, mockEspeceClientAPIs, withFicheBypass } from './fixtures'

const ESP = FIXTURES_ESPECES.lutraLutra
const CD_REF = ESP.cdRef

const ATTACKS = [
  { name: 'URL externe', from: 'https://evil.com', forbidden: 'evil.com' },
  { name: 'chemin admin', from: '/admin/users', forbidden: '/admin/users' },
  { name: 'pseudo-protocole JS', from: 'javascript:alert(1)', forbidden: 'javascript:' },
]

test.describe('Open Redirect via ?from= (AC7)', () => {
  for (const attack of ATTACKS) {
    test(`?from=${attack.from} → repli intrinsèque, aucun lien vers la cible`, async ({ page }) => {
      await withFicheBypass(page)
      await mockEspeceClientAPIs(page, CD_REF, { espece: ESP })
      await page.goto(`/espece/${CD_REF}?from=${encodeURIComponent(attack.from)}`)
      await page.waitForLoadState('domcontentloaded')
      if (page.url().includes('/acces')) {
        test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
        return
      }

      // Invariant 1 : aucun lien ne pointe vers la cible malveillante.
      await expect(
        page.locator(`a[href*="${attack.forbidden}"]`),
        `Aucun <a> ne doit pointer vers ${attack.forbidden}`,
      ).toHaveCount(0)

      // Invariant 2 : le BOUTON RETOUR lui-même a bien replié.
      //
      // ⚠️ Story `backlog-retour-fiche-monde-intrinseque` — DEUX corrections ici, et la
      // seconde compte plus que la première.
      //   (a) La cible du repli n'est plus `/territoires` mais l'accueil du monde de la
      //       PAGE : une fiche espèce replie sur `/especes/` (repli intrinsèque, D2).
      //   (b) L'ancienne assertion cherchait `a[href^="/territoires"]` n'importe où dans
      //       la page. Elle est restée VERTE après la bascule — satisfaite par le lien de
      //       bascule d'axe du bandeau, qui n'a rien à voir avec le repli. Un test vacu
      //       est pire qu'un test absent : il documente une garantie qu'il ne vérifie
      //       plus. On cible donc l'affordance PRÉCISE, par son `data-testid`.
      const retour = page.getByTestId('fiche-back-link')
      await expect(retour).toBeVisible({ timeout: 15_000 })
      // trailingSlash: true → href normalisé `/especes/`.
      await expect(retour).toHaveAttribute('href', /^\/especes\/?$/)
    })
  }
})

/**
 * Story backlog-tests-securite-fiches (T1) — vecteurs complémentaires.
 *
 * Comble les trous W1 de la code review 8-9 : `?from=` vide, paramètre absent, et
 * double-encodage. Comportement réel VÉRIFIÉ avant écriture (procédure e2e/README) :
 * `EspecePage` lit `from` via `await searchParams` → Next.js a déjà décodé le
 * percent-encoding UNE fois quand `parseFromHref` reçoit la valeur. Donc :
 *   - `%2Fterritoire%2Fcom%2F80021` (slashes encodés une fois) → décodé en
 *     `/territoire/com/80021` → whitelisté → bouton retour = cible légitime
 *     décodée une seule fois (PAS un contournement).
 *   - `%252F%252Fevil.com` (double-encodage réel d'un `//evil.com` protocol-relative)
 *     → décodé en `%2F%2Fevil.com` → ne matche AUCUNE regex de `parseFromHref`
 *     → `null` → fallback `/territoires`. La whitelist n'est pas contournée.
 *
 * Invariant commun : le bouton retour pointe vers une cible whitelistée
 * (`/territoire/{type}/{code}`) ou le fallback `/territoires`, jamais une URL
 * non whitelistée.
 */
const TERR = FIXTURES_TERRITOIRES.baieDeSomme // { type: 'com', code: '80021' }

test.describe('Vecteurs Open Redirect complémentaires (T1)', () => {
  // `?from=` vide et paramètre absent → null → repli intrinsèque au monde de la page.
  const FALLBACK_CASES = [
    { name: '?from= vide', query: '?from=' },
    { name: '?from absent', query: '' },
  ]

  for (const c of FALLBACK_CASES) {
    test(`${c.name} → repli intrinsèque /especes/`, async ({ page }) => {
      await withFicheBypass(page)
      await mockEspeceClientAPIs(page, CD_REF, { espece: ESP })
      await page.goto(`/espece/${CD_REF}${c.query}`)
      await page.waitForLoadState('domcontentloaded')
      if (page.url().includes('/acces')) {
        test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
        return
      }

      // Bouton retour = repli INTRINSÈQUE : une fiche espèce replie sur l'accueil
      // espèces, jamais sur un monde où le visiteur n'est peut-être jamais passé
      // (story `backlog-retour-fiche-monde-intrinseque`, D2).
      await expect(page.getByTestId('fiche-back-link')).toHaveAttribute(
        'href',
        /^\/especes\/?$/,
        { timeout: 15_000 },
      )
    })
  }

  test('?from=%2Fterritoire%2Fcom%2F80021 (slashes encodés) → cible légitime décodée une seule fois', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, CD_REF, { espece: ESP })
    // Encodage des slashes une fois — Next.js décode `searchParams` une fois →
    // `parseFromHref` reçoit `/territoire/com/80021` (whitelisté).
    await page.goto(`/espece/${CD_REF}?from=%2Fterritoire%2F${TERR.type}%2F${TERR.code}`)
    await page.waitForLoadState('domcontentloaded')
    if (page.url().includes('/acces')) {
      test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
      return
    }

    // Le bouton retour pointe vers la cible territoire légitime décodée UNE fois.
    // (Le fil d'Ariane, lui, re-propage légitimement ce contexte via
    // `?from=${encodeURIComponent(...)}` — d'où des `%2F` attendus dans SES href.
    // Le bouton retour, lui, porte la valeur décodée, jamais encodée.)
    await expect(
      page.locator(`a[href^="/territoire/${TERR.type}/${TERR.code}"]`).first(),
      'Le bouton retour doit pointer vers la cible décodée une seule fois',
    ).toBeVisible({ timeout: 15_000 })
  })

  test('?from=%252F%252Fevil.com (double-encodage réel) → null → fallback, aucun lien vers evil.com', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, CD_REF, { espece: ESP })
    // Double-encodage : `//evil.com` → `%2F%2Fevil.com` → `%252F%252Fevil.com`.
    // Next.js ne décode QU'UNE fois → `parseFromHref` voit `%2F%2Fevil.com`
    // (ne matche aucune regex) → null → fallback. La whitelist tient.
    await page.goto(`/espece/${CD_REF}?from=%252F%252Fevil.com`)
    await page.waitForLoadState('domcontentloaded')
    if (page.url().includes('/acces')) {
      test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
      return
    }

    // Invariant 1 : aucun lien ne pointe vers la cible malveillante.
    await expect(
      page.locator('a[href*="evil.com"]'),
      'Aucun <a> ne doit pointer vers evil.com',
    ).toHaveCount(0)
    // Invariant 2 : le bouton retour a bien replié (repli intrinsèque, D2).
    await expect(page.getByTestId('fiche-back-link')).toHaveAttribute('href', /^\/especes\/?$/, {
      timeout: 15_000,
    })
  })
})
