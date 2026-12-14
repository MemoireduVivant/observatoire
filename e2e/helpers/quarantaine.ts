// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Quarantaine MOTIVÉE des specs E2E rouges (story `backlog-ci-e2e-suite-verte`, AC3).
 *
 * ## Pourquoi une quarantaine, et pas une réparation
 *
 * Le 2026-10-04, la CI E2E n'avait plus été verte depuis le 2026-06-08. Mesurée en local dans
 * ses conditions (pas de base, secret de contournement posé, `next dev`, un worker), la suite
 * portait **144 rouges** (134 `chromium`, 10 `mobile`) accumulés pendant quatre mois sans que
 * personne ne les voie, le job étant coupé par son plafond avant de les nommer. Décision prise
 * le même jour : **« cliquet d'abord »**. Les causes communes bon marché sont réparées
 * dans la story ; le reste entre ici, grappe par grappe, chacune avec SA story de reprise. La CI
 * redevient verte et sert de cliquet : un rouge NEUF se voit le jour où il entre.
 *
 * ## La forme, et pourquoi celle-là
 *
 * ```ts
 * test.fixme('titre', { annotation: QUARANTAINE.<grappe> }, async ({ page }) => { … })
 * ```
 *
 * - `test.fixme(titre, détails, corps)` et non un `test.fixme()` posé DANS le corps : la forme
 *   déclarative n'exécute ni le corps ni les `beforeEach` du test. Un `goto` de 30 s en quarantaine
 *   coûterait encore 30 s par run, multipliées par les relances.
 * - L'annotation voyage dans le rapport Playwright (`type: 'quarantaine'`, motif + story de
 *   reprise) : le rapport dit POURQUOI le test ne tourne pas, pas seulement qu'il ne tourne pas.
 * - ⛔ Jamais un `test.skip` muet, jamais un `fixme` sans entrée de cette table : la garde
 *   `e2e/__meta__/quarantaine.guard.test.ts` rougit sur l'un comme sur l'autre, et elle tient le
 *   COMPTE des tests en quarantaine (cliquet : il ne peut que baisser).
 *
 * ## Sortir un test de quarantaine
 *
 * Le réparer dans sa story de reprise, rendre `test(` à la place de `test.fixme(` (en retirant
 * l'argument d'annotation), puis BAISSER `PLAFOND_QUARANTAINE` dans la garde : elle exige le compte
 * exact, pour que la baisse soit écrite et ne puisse pas être reprise en silence.
 */
import type { TestDetailsAnnotation } from '@playwright/test'

/** Une grappe : une cause commune, une story de reprise. */
export interface Grappe {
  /** Fichier de story de reprise, sans extension, dans le dossier des stories (Q3 de la garde). */
  readonly story: string
  readonly annotation: TestDetailsAnnotation
}

function grappe(story: string, motif: string): Grappe {
  return {
    story,
    annotation: { type: 'quarantaine', description: `${motif} (reprise : ${story})` },
  }
}

/**
 * ⚠️ **Vide depuis le 2026-10-05**, et c'est l'état attendu : les cinq grappes posées le 2026-10-04
 * (`previewInerte`, `fichesDerive`, `a11y`, `soft404`, `mobileGeometrie`) ont été vidées par leurs
 * stories de reprise (`backlog-e2e-reprise-1` à `-5`), puis retirées. Ajouter une entrée ici est
 * une DÉCISION : `grappe('<story de reprise>', '<motif>')`, la story existant déjà.
 * ⛔ `grappe` reste déclarée bien qu’inutilisée : c’est la forme imposée de toute entrée future.
 */
const GRAPPES = {} as const satisfies Record<string, Grappe>

export type NomGrappe = keyof typeof GRAPPES

/** Les annotations à passer en 2ᵉ argument de `test.fixme`. */
export const QUARANTAINE: { readonly [K in NomGrappe]: TestDetailsAnnotation } = Object.fromEntries(
  Object.entries(GRAPPES).map(([nom, g]) => [nom, g.annotation]),
) as { readonly [K in NomGrappe]: TestDetailsAnnotation }

/** Les stories de reprise, lues par la garde (chacune doit exister). */
export const STORIES_DE_REPRISE: readonly string[] = Object.values(GRAPPES).map((g) => g.story)
