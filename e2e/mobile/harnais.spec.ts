// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Harnais du projet Playwright `mobile` (story 28-0.1, D6 / AC4).
 *
 * ── Pourquoi ? ───────────────────────────────────────────────────────────────
 * `tsconfig.json` exclut NOMMÉMENT `playwright.config.ts` **et** tout `e2e` : il n'existe
 * aucun `e2e/tsconfig.json`, donc `npm run typecheck:tests` ne voit RIEN de la configuration
 * de ce projet. Un `hasTouch` mal orthographié ne fait rougir ni `tsc`, ni Playwright — qui
 * ignore en silence une clé inconnue de `use`. Le compilateur ne garde rien ici : cette spec
 * est le seul filet contre une faute de frappe dans le projet `mobile`.
 *
 * ── Ce qu'il surveille ───────────────────────────────────────────────────────
 * Que le projet qui exécute est bien `mobile`, qu'il a la largeur demandée, et qu'il a le
 * DOIGT — ce dont dépendent tous les AC `[E2E]` des phases 3 et 4 de l'Epic 28.
 *
 * ── En cas d'échec ───────────────────────────────────────────────────────────
 * Ne pas assouplir l'assertion : relire le projet `mobile` de `playwright.config.ts`
 * (`viewport`, `deviceScaleFactor`, `isMobile`, `hasTouch`). Une spec de harnais qu'on
 * « répare » en baissant sa barre ne prouve plus rien.
 *
 * ⛔ Aucun `goto`, aucun mock, aucun bypass : ce harnais ne dépend pas de l'application.
 *
 * ⛔ Les deux assertions qu'il ne faut PAS écrire ici, parce qu'elles ont été MESURÉES
 *    FAUSSES le 2026-09-04 sous ce projet exact :
 *    - `window.innerWidth === 390` : sur `about:blank`, sous `isMobile: true`, Chromium
 *      applique son viewport de mise en page par défaut et rend **980**. La page n'a pas de
 *      `<meta name="viewport">` — c'est l'application qui en porte un (défaut Next 15), pas
 *      le harnais. Le repère est `page.viewportSize()`, LA LARGEUR DEMANDÉE.
 *    - `'ontouchstart' in window` : mesuré **`false`** alors que `hasTouch: true` est bien
 *      actif. La preuve du tactile est `navigator.maxTouchPoints` (mesuré à 1) et
 *      `(pointer: coarse)` (mesuré à `true`).
 */
import { test, expect } from '@playwright/test'

test('le projet mobile est bien celui qui exécute, et il a le doigt', async ({ page }) => {
  expect(
    test.info().project.name,
    'Cette spec vit sous `e2e/mobile/` : elle ne doit être exécutée que par le projet `mobile`. ' +
      'Si un autre projet la ramasse, son `testIgnore` a perdu `**/mobile/**` (playwright.config.ts).',
  ).toBe('mobile')

  expect(
    page.viewportSize(),
    'Largeur/hauteur DEMANDÉES au projet `mobile` (jamais `window.innerWidth`, qui vaut 980 sur `about:blank`).',
  ).toEqual({ width: 390, height: 844 })

  const sonde = await page.evaluate(() => ({
    maxTouchPoints: navigator.maxTouchPoints,
    coarse: window.matchMedia('(pointer: coarse)').matches,
    dpr: window.devicePixelRatio,
  }))

  expect(
    sonde.maxTouchPoints,
    '`hasTouch: true` a disparu du projet `mobile` : aucun AC tactile de l’Epic 28 n’est plus prouvable.',
  ).toBeGreaterThan(0)
  expect(
    sonde.coarse,
    '`(pointer: coarse)` est faux : `hasTouch`/`isMobile` manquent au projet `mobile`.',
  ).toBe(true)
  expect(
    sonde.dpr,
    '`deviceScaleFactor: 2` a disparu du projet `mobile`.',
  ).toBe(2)
})
