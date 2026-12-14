// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story prep-postEpic10-3 (AC2 v8 — cadrage HYBRIDE) — calcul
 * **pur** du cadrage du nœud focalisé de l'arbre du vivant `/especes`.
 *
 * On recalcule le layout avec d3-hierarchy `tree()` (size [1,1]) — **exactement** le moteur
 * de `@nivo/tree` (mode `"tree"`, `layout="left-to-right"`) — plutôt que de mesurer le DOM
 * peint par react-spring (positions écrites sur une frame rAF *après* les effets React ⇒
 * mesure périmée). Déterministe, synchrone, sans DOM, testable, réutilisable par une future page `/arbre` plein écran (ex-Epic 11, dissous 2026-06-05).
 *
 * Projection identique à Nivo (left-to-right) : un nœud d3 `(x, y) ∈ [0,1]²` (y = profondeur,
 * x = position tidy) se projette en coords contenu `cx = mLeft + y·innerW`,
 * `cy = mTop + (1 − x)·innerH` (le `yScale` de Nivo a pour range `[innerH, 0]`).
 *
 * On renvoie le **point du nœud focus** (`cx, cy` — pour le centrer en Y et ancrer sa lignée
 * à gauche) ET la **taille de la boîte de son sous-arbre** (`w, h` — l'éventail). Le viewport
 * applique alors une échelle HYBRIDE : `min(échelle fixe lisible, échelle-qui-fait-tenir
 * l'éventail)` → échelle fixe pour les petits sous-arbres (classe/petite ordre = « parfait »),
 * dézoom juste ce qu'il faut pour les gros éventails (sinon ils débordent hors écran).
 */

import { hierarchy, tree as d3tree } from 'd3-hierarchy'

/** Sous-ensemble suffisant au layout (covariant) — `children` lu par d3-hierarchy. */
export interface ReposNode {
  name: string
  children?: readonly ReposNode[]
}

/** Cadrage : point du nœud focus (centrage) + taille du sous-arbre (fit de l'éventail). */
export interface FocusFraming {
  cx: number
  cy: number
  w: number
  h: number
}

/**
 * Cadrage (coords contenu) du nœud atteint via `focusPathNames` (racine en tête). Si le nœud
 * focus est une **feuille** (pas d'éventail à cadrer — ex. une famille cliquée), l'ancrage
 * horizontal (`cx`) et la boîte de l'éventail (`w`/`h`) sont pris sur son **parent** (= la
 * colonne de lignée + le contexte des sœurs). En revanche le **centrage vertical** (`cy`)
 * vise TOUJOURS le nœud focus RÉEL (la famille elle-même) — sinon on centrerait sur le milieu
 * de l'éventail du parent et la famille se retrouverait décentrée en Y. L'échelle du viewport
 * étant FIXE (`focusScale`, v9), ce repli parent n'affecte que l'ancrage X et la boîte
 * informative, jamais le zoom. `null` si le chemin ne se résout pas. Pur.
 */
export function computeFocusFraming(
  root: ReposNode,
  focusPathNames: readonly string[],
  innerW: number,
  innerH: number,
  mLeft: number,
  mTop: number
): FocusFraming | null {
  if (focusPathNames.length === 0) return null
  const h = hierarchy<ReposNode>(root as ReposNode)
  d3tree<ReposNode>()(h)
  let node: typeof h | undefined = h
  for (let i = 1; i < focusPathNames.length && node; i++) {
    node = node.children?.find((c) => c.data.name === focusPathNames[i])
  }
  if (!node) return null
  const focusNode = node // nœud focus RÉEL (peut être une feuille = famille)
  // Feuille ⇒ cadrer le parent (contexte des sœurs + colonne de lignée) pour `cx`/`w`/`h`.
  // Le `cy`, lui, reste sur `focusNode` (centrage Y sur la famille, pas sur le parent).
  const target = node.children && node.children.length > 0 ? node : node.parent ?? node

  const projX = (n: typeof target) => mLeft + (n as unknown as { y: number }).y * innerW
  const projY = (n: typeof target) => mTop + (1 - (n as unknown as { x: number }).x) * innerH

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  target.each((d) => {
    const cx = projX(d)
    const cy = projY(d)
    if (cx < minX) minX = cx
    if (cx > maxX) maxX = cx
    if (cy < minY) minY = cy
    if (cy > maxY) maxY = cy
  })
  return {
    cx: projX(target), // ancrage gauche sur la colonne de lignée (parent si feuille)
    cy: projY(focusNode), // centrage Y sur le nœud focus RÉEL (la famille), pas le centre de l'éventail
    w: Math.max(0, maxX - minX), // largeur de l'éventail (≈ une colonne)
    h: Math.max(0, maxY - minY), // hauteur de l'éventail (croît avec le nb de feuilles)
  }
}
