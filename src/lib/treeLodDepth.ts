// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story prep-postEpic10-3 (T3 — LOD au zoom, D-Q2) — fonction **pure** pilotant la
 * profondeur de rendu du **sous-arbre en focus** selon le niveau de zoom. Le reste de
 * l'arbre (grisé, hors focus) reste à la profondeur de base `BASE_RENDER_DEPTH = 3`
 * → le DOM est borné (parade perf), seul le sous-arbre focus se déprofondit.
 *
 * Déterministe et testée (AC3 « fonction pure testée `renderDepthAtZoom(scale)` »).
 * Fonction en **escalier** : recalculer `renderNode` ne se produit qu'aux 2 seuils,
 * pas à chaque pas de molette (le `transform` CSS du viewport, lui, reste continu).
 */

/** Profondeur de base (hors focus) — Vivant→Règne→Phylum→Classe sous le nœud courant. */
export const BASE_RENDER_DEPTH = 3
/** Profondeur maximale révélée sur le sous-arbre focus au zoom le plus fort. */
export const MAX_RENDER_DEPTH = 5

/** Scale à partir duquel le sous-arbre focus passe à N=4 puis N=5. */
const LOD_SCALE_DEPTH4 = 1.0
const LOD_SCALE_DEPTH5 = 1.6

/**
 * Profondeur (relative au nœud courant) à rendre **sur le sous-arbre focus** au
 * `scale` donné : `N=3` (vue d'ensemble) → `4` → `5` (lecture fine). Bornée
 * `[BASE_RENDER_DEPTH, MAX_RENDER_DEPTH]`. `scale` non fini → base (jamais de NaN).
 */
export function renderDepthAtZoom(scale: number): number {
  if (!Number.isFinite(scale)) return BASE_RENDER_DEPTH
  let depth = BASE_RENDER_DEPTH
  if (scale >= LOD_SCALE_DEPTH4) depth = 4
  if (scale >= LOD_SCALE_DEPTH5) depth = MAX_RENDER_DEPTH
  return depth
}
