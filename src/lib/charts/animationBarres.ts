// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Réduction du coût des barres empilées (story `backlog-gel-fratrie-famille-sans-ordre`, AC5).
 *
 * ## Pourquoi un seuil
 * `useTransition` de `@react-spring/core` 10.0.3 est QUADRATIQUE : chaque barre qui se résout relit
 * `ctrl.idle` sur toute la liste (`payload.onResolve`). Nivo crée une barre par (index × clé),
 * valeurs à 0 comprises : 272 familles × 27 années = 7 344 barres, la page gèle. Ce défaut est
 * amont : on ne patche pas `node_modules`, on n'anime plus au-delà du seuil.
 *
 * ## Mesure (2026-09-30, `next dev`, Playwright, cumul bloqué sur 12 s après le choix au menu)
 * | barres | scénario | animé | `animate` coupé |
 * |---|---|---|---|
 * | 873 | Abbeville, Lepidoptera | 0,18 s | |
 * | 1 460 | Amiens Métropole, Coleoptera | 0,86 s | |
 * | 1 809 | Amiens Métropole, Lepidoptera | 0,58 s | 0,08 s |
 * | 3 500 | Abbeville, 140 familles d'insectes | 3,4 s | 2,8 s |
 * | 7 344 | Abbeville, toutes les familles | 14,9 s | 10,3 s |
 *
 * Animé, la courbe suit n² (≈ 0,28 µs par lecture). 1 500 barres coûtent ≈ 0,6 s sur un poste de
 * bureau en développement, soit ≈ 1 s sur un mobile de milieu de gamme en production.
 *
 * ⚠️ **Ce seuil n'est PAS un garde-fou contre le gel.** `animate={false}` passe Nivo en
 * `immediate`, mais la liste de transitions reste entière et reste quadratique : il retire 15 à
 * 30 % du coût au-delà de 3 000 barres, pas davantage. Ce qui empêche les 7 344 barres, c'est
 * `filtresFratrie` (`src/lib/taxonomicDrilldown.ts`), qui borne la fratrie à l'ordre.
 */
export const SEUIL_BARRES_ANIMEES = 1500

/** `true` ssi un bar chart de `nbIndex` × `nbCles` barres reste sous le seuil d'animation. */
export function barresAnimees(nbIndex: number, nbCles: number): boolean {
  return nbIndex * nbCles <= SEUIL_BARRES_ANIMEES
}
