// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story prep-postEpic10-2 (D1 = wrapper maison) — cœur mathématique **pur** du
 * viewport pan/zoom (`usePanZoom` / `PanZoomViewport`). Isolé ici pour être
 * déterministe et testable sans DOM (AC2 « seuil testable », AC6 tests unitaires)
 * et **réutilisable tel quel par une future page `/arbre` plein écran** (ex-Epic 11, dissous 2026-06-05).
 *
 * Modèle de coordonnées : le viewport est la boîte visible (`vW × vH`). Le contenu
 * (arbre Nivo à taille naturelle) est `cW × cH`. La transformation appliquée au
 * wrapper est `translate(tx, ty) scale(scale)` avec `transform-origin: 0 0`.
 * Un point contenu `(x, y)` se projette en viewport `(tx + scale·x, ty + scale·y)`.
 */

export interface PanZoomState {
  scale: number
  tx: number
  ty: number
}

export const DEFAULT_MIN_SCALE = 0.15
export const DEFAULT_MAX_SCALE = 4
/** Pas de quantification du scale exposé aux labels (limite les re-renders Nivo). */
export const DEFAULT_SCALE_STEP = 0.05

/**
 * Gouttière du cadrage **fit-whole**, en fraction du viewport (3 % de chaque côté). Était un
 * littéral par défaut de `computeFitWhole` ; nommée depuis que `usePanZoom` l'expose en option
 * (`fitPadding`, revue navigateur 26-11bis) — sans quoi le défaut du hook et celui de la fonction
 * pure auraient été deux `0.06` libres de diverger en silence.
 *
 * ⚠️ **Elle PLAFONNE le fit à `1 − padding`.** Une représentation ne peut donc jamais toucher les
 * bords de son cadre tant qu'elle la conserve, quelles que soient ses marges.
 */
export const DEFAULT_FIT_PADDING = 0.06
/** Déplacement (px) sous lequel un geste pointeur reste un clic (vs un pan). */
export const DEFAULT_DRAG_THRESHOLD_PX = 5
/**
 * Story prep-postEpic10-3 (R3) — overscroll autorisé (fraction du viewport) au-delà
 * des bords. Le centrage n'est qu'une **position initiale** : ce léger débord garantit
 * que l'on peut toujours glisser pour atteindre n'importe quel bord (pan jamais
 * verrouillé au centre). Petit (¼) → on ne dérive pas dans le vide.
 *
 * ⚠️ Story 26-0 (D5) — ce ratio s'applique à `min(viewport, scaledContent)`, PAS au
 * viewport seul (cf. `constrainAxis`). Ne pas le changer pour « corriger » un sur-pan :
 * le défaut était dans la BASE de la marge, pas dans le ratio.
 */
export const DEFAULT_OVERSCROLL_RATIO = 0.25

/** Borne le facteur de zoom dans `[min, max]`. NaN → `min` (jamais de transform cassé). */
export function clampScale(scale: number, min = DEFAULT_MIN_SCALE, max = DEFAULT_MAX_SCALE): number {
  if (Number.isNaN(scale)) return min
  // `±Infinity` sont volontairement laissés à Math.min/max → `+Inf` borne à `max`, `-Inf` à `min`.
  return Math.min(max, Math.max(min, scale))
}

/**
 * Quantifie le scale par pas (`step`) — la valeur exposée au contexte des labels
 * ne change qu'aux franchissements de pas, ce qui limite les re-renders des labels
 * Nivo pendant un zoom continu (le `transform` CSS du wrapper, lui, reste fluide).
 */
export function quantizeScale(scale: number, step = DEFAULT_SCALE_STEP): number {
  if (!Number.isFinite(scale)) return 0
  if (step <= 0) return scale
  return Math.round(scale / step) * step
}

/** Un geste pointeur est un **clic** (vs un drag) si son déplacement total ≤ seuil. */
export function isClickGesture(dx: number, dy: number, threshold = DEFAULT_DRAG_THRESHOLD_PX): boolean {
  return Math.hypot(dx, dy) <= threshold
}

/**
 * Story prep-postEpic10-3 (R3) — contrainte d'un axe **déverrouillée** : on borne le
 * déplacement à l'intérieur de `[bord, bord]` **élargi d'un overscroll** (fraction du
 * viewport), sans jamais forcer un centrage. Le centrage initial vient de
 * `computeFitWhole` ; ici on autorise simplement le pan à atteindre tout bord (+ léger
 * débord), que le contenu tienne ou non dans le viewport.
 *
 * Story 26-0 (D5) — la marge est assise sur `min(viewport, scaledContent)`, jamais sur le
 * viewport seul. Pourquoi : quand le dessin TIENT dans le cadre (cas nominal, fit ≈ 0,94),
 * une marge de `viewport × 0,25` laissait le pousser d'un quart du CADRE hors de vue, alors
 * qu'il n'y a rien à aller chercher dehors — le commentaire historique « on ne dérive pas
 * dans le vide » était devenu faux dans ce régime précis. Avec `min(...)`, la dérive se borne
 * au quart du DESSIN. Régime dense (`scaledContent ≥ viewport`, zoom profond) : `min(...)`
 * vaut le viewport ⇒ marge strictement identique à avant, aucune régression. Point de
 * bascule exact : `scaledContent === viewport`.
 */
function constrainAxis(translate: number, scaledContent: number, viewport: number, overscroll: number): number {
  const margin = Math.min(viewport, scaledContent) * overscroll
  // Plage valide de `translate` : du bord « contenu collé à droite/bas » au bord
  // « contenu collé à gauche/haut », élargie de `margin` de chaque côté.
  const lo = Math.min(0, viewport - scaledContent) - margin
  const hi = Math.max(0, viewport - scaledContent) + margin
  return Math.min(hi, Math.max(lo, translate))
}

/**
 * Contraint le pan aux limites de l'arbre (pas de dérive dans le vide infini) **sans
 * verrouiller au centre** (R3). `overscroll` autorise un léger débord pour atteindre
 * n'importe quel bord. Story prep-postEpic10-2 (socle) — R3 fold (10-3).
 */
export function constrainPan(
  state: PanZoomState,
  contentWidth: number,
  contentHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  overscroll = DEFAULT_OVERSCROLL_RATIO
): PanZoomState {
  const scaledW = state.scale * contentWidth
  const scaledH = state.scale * contentHeight
  return {
    scale: state.scale,
    tx: constrainAxis(state.tx, scaledW, viewportWidth, overscroll),
    ty: constrainAxis(state.ty, scaledH, viewportHeight, overscroll),
  }
}

/**
 * D3 — *fit-to-width* : scale tel que toute la largeur de l'arbre tient dans le
 * viewport (vue d'ensemble au montage et au drill), borné `[min, max]`. Centre
 * horizontalement/verticalement quand le contenu (mis à l'échelle) est plus petit
 * que le viewport (tenant creux, petite base), sinon ancre en haut-gauche
 * (tenant dense, grande base régionale → pan vertical pour explorer le reste).
 */
export function computeFitToWidth(
  contentWidth: number,
  contentHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  min = DEFAULT_MIN_SCALE,
  max = DEFAULT_MAX_SCALE
): PanZoomState {
  const raw = viewportWidth > 0 && contentWidth > 0 ? viewportWidth / contentWidth : min
  const scale = clampScale(raw, min, max)
  const scaledW = scale * contentWidth
  const scaledH = scale * contentHeight
  const tx = scaledW <= viewportWidth ? (viewportWidth - scaledW) / 2 : 0
  const ty = scaledH <= viewportHeight ? (viewportHeight - scaledH) / 2 : 0
  return { scale, tx, ty }
}

/**
 * Story prep-postEpic10-3 (R2 — défaut fit-whole, anti sur-zoom) : scale tel que
 * **toute** la boîte de contenu (largeur ET hauteur, gouttières incluses) tient dans
 * le viewport avec un padding léger, borné `[min, max]`. Centre sur les deux axes
 * (le contenu mis à l'échelle tient toujours, sauf bridage `min`). Remplace
 * `computeFitToWidth` (qui ne cadrait que la largeur → sur-zoom vertical).
 */
export function computeFitWhole(
  contentWidth: number,
  contentHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  min = DEFAULT_MIN_SCALE,
  max = DEFAULT_MAX_SCALE,
  padding = DEFAULT_FIT_PADDING
): PanZoomState {
  if (viewportWidth <= 0 || viewportHeight <= 0 || contentWidth <= 0 || contentHeight <= 0) {
    return { scale: min, tx: 0, ty: 0 }
  }
  const usableW = viewportWidth * (1 - padding)
  const usableH = viewportHeight * (1 - padding)
  const raw = Math.min(usableW / contentWidth, usableH / contentHeight)
  const scale = clampScale(raw, min, max)
  const tx = (viewportWidth - scale * contentWidth) / 2
  const ty = (viewportHeight - scale * contentHeight) / 2
  return { scale, tx, ty }
}

/**
 * Story prep-postEpic10-3 (AC2 — reposition « le nœud focus glisse à gauche ») :
 * transform amenant la **boîte du sous-arbre focus** (`box`, coords contenu) dans le
 * viewport, **cadrée** (fit avec padding) et **ancrée à gauche** (`leftFraction` du
 * viewport depuis le bord gauche). Centrée verticalement. Pur (testé) — le viewport
 * applique le résultat avec une transition gatée `prefers-reduced-motion`.
 */
export function computeFocusTransform(
  box: { x: number; y: number; w: number; h: number },
  viewportWidth: number,
  viewportHeight: number,
  min = DEFAULT_MIN_SCALE,
  max = DEFAULT_MAX_SCALE,
  leftFraction = 0.08,
  padding = 0.12
): PanZoomState {
  if (viewportWidth <= 0 || viewportHeight <= 0) return { scale: min, tx: 0, ty: 0 }
  // Dimensions « utiles » (≥ 1 px pour éviter une division par 0 sur une boîte plate).
  const bw = Math.max(1, box.w)
  const bh = Math.max(1, box.h)
  const usableW = viewportWidth * (1 - padding)
  const usableH = viewportHeight * (1 - padding)
  const raw = Math.min(usableW / bw, usableH / bh)
  const scale = clampScale(raw, min, max)
  // Bord gauche de la boîte placé à `leftFraction · viewport` du bord gauche viewport.
  const tx = viewportWidth * leftFraction - scale * box.x
  // Boîte centrée verticalement.
  const ty = (viewportHeight - scale * bh) / 2 - scale * box.y
  return { scale, tx, ty }
}

/**
 * Story prep-postEpic10-3 (AC2 v2 — reposition « parent à gauche, zoom constant ») :
 * cadre le sous-arbre focus par sa **largeur** (`width` = du parent au descendant le
 * plus profond) → **scale constant et lisible** quelle que soit la hauteur du sous-arbre
 * (un sous-arbre très haut ne provoque plus un dézoom minuscule). Ancre `anchorX` (le
 * **parent** du nœud focus) à gauche (`leftFraction`) et **centre verticalement** sur
 * `centerY` (le nœud focus) ; la hauteur déborde → exploration au pan. Pur (testé).
 */
export function computeFocusFrameTransform(
  anchorX: number,
  centerY: number,
  width: number,
  viewportWidth: number,
  viewportHeight: number,
  min = DEFAULT_MIN_SCALE,
  max = DEFAULT_MAX_SCALE,
  leftFraction = 0.06,
  padding = 0.1
): PanZoomState {
  if (viewportWidth <= 0 || viewportHeight <= 0) return { scale: min, tx: 0, ty: 0 }
  const w = Math.max(1, width)
  const scale = clampScale((viewportWidth * (1 - padding)) / w, min, max)
  const tx = viewportWidth * leftFraction - scale * anchorX
  const ty = viewportHeight / 2 - scale * centerY
  return { scale, tx, ty }
}

/**
 * Zoom centré sur un point viewport `(px, py)` (typiquement la position du curseur
 * à la molette) : le point contenu sous le curseur reste fixe à l'écran. Le résultat
 * est re-contraint au pan (jamais de dérive hors limites).
 */
export function zoomAtPoint(
  state: PanZoomState,
  factor: number,
  px: number,
  py: number,
  contentWidth: number,
  contentHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  min = DEFAULT_MIN_SCALE,
  max = DEFAULT_MAX_SCALE
): PanZoomState {
  const newScale = clampScale(state.scale * factor, min, max)
  const k = newScale / state.scale
  const tx = px - k * (px - state.tx)
  const ty = py - k * (py - state.ty)
  return constrainPan({ scale: newScale, tx, ty }, contentWidth, contentHeight, viewportWidth, viewportHeight)
}

/**
 * Story 28-4.1 (D2) — un point du plan, en coordonnées **relatives au viewport**
 * (`clientX − rect.left`), la même convention que les `px, py` de `zoomAtPoint`.
 * Type local à ce module : aucun `Pt` n'existait dans `src/**`.
 */
export interface Pt {
  x: number
  y: number
}

/** Toutes les coordonnées d'un point sont-elles finies ? (garde de finitude, cf. `pinchTransform`) */
function estPointFini(p: Pt): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y)
}

/**
 * Story 28-4.1 (D2) — **pincement à deux doigts** : le point du contenu qui était sous le
 * milieu des deux doigts AVANT se retrouve sous le milieu APRÈS, à l'échelle près du rapport
 * des écartements. Fonction **pure** (aucun DOM, aucun React) : c'est ce qui rend l'erreur
 * ci-dessous mesurable par un test plutôt que par une lecture.
 *
 * ⛔⛔ **TROIS choses coûtent cher si on les inverse. Elles sont dans cet ordre exprès.**
 *
 * **1. La formule est CLOSE — ne pas la recomposer à partir de `zoomAtPoint`.** Le cadrage de
 * l'Epic 28 prescrivait « `zoomAtPoint(state, dNext/dPrev, midNext)` puis translation
 * `midNext − midPrev` puis `constrainPan` ». Cette composition laisse un résidu de
 * `−(k − 1)·(midNext − midPrev)` — elle SOUS-translate ; ⚠️ le §F2 de la story 28-4.1 écrit ce
 * résidu avec le signe `+`, c'est une coquille de rédaction, la magnitude et les valeurs de son
 * tableau sont justes : mesuré le 2026-09-05 sur `s = 1`, `t = 0`, doigts
 * `100 → 90` et `200 → 310` (donc `k = 2,2`, `midPrev = 150`, `midNext = 200`), elle rend
 * `tx = −190` là où la cible est **`−130`**, soit **60 px de glissement sur UNE SEULE image**.
 * Le résidu s'annule uniquement dans les deux cas dégénérés (`k = 1`, pan pur ; `midNext =
 * midPrev`, zoom pur) — c'est-à-dire jamais dans un pincement réel, qui est toujours les deux
 * à la fois. Le symptôme, « le dessin fuit sous mes doigts », est exactement celui que la
 * prescription voulait empêcher, et il ne se rattache à aucune ligne. Verrou : le test
 * « garde anti-glissement » de `panZoomMath.test.ts`, qui calcule les DEUX formules.
 * Second motif, indépendant : `zoomAtPoint` contraint DÉJÀ en sortie, donc toute composition
 * contraint deux fois, dont une **au milieu du calcul** — près des bords (régime d'overscroll)
 * la contrainte intermédiaire rogne une translation que l'étape suivante allait corriger, et le
 * geste devient collant là où personne ne le reproduit (au centre du dessin il n'arrive rien).
 *
 * **2. Le clamp est AVANT les translations.** `newScale` est borné d'abord, puis `k` en dérive,
 * puis les translations dérivent de `k`. Clamper après coup ferait dériver le dessin à chaque
 * image passée au plafond — c'est-à-dire à chaque fin de pincement, puisqu'on écarte les doigts
 * jusqu'à la butée. Même discipline que `zoomAtPoint`, qui calcule `k` **après** son clamp.
 *
 * **3. Les gardes sont de FINITUDE, pas de simples inégalités.** `NaN <= 0` vaut `false` : une
 * garde écrite `if (dPrev <= 0) return state` laisse passer le `NaN` et publie un `transform`
 * cassé. Le défaut a déjà été trouvé cinq fois dans ce dépôt (`labelFit.ts` ×4, puis
 * `usePanZoom.ts` sur la garde voisine de celle qui le documente).
 *
 * Entrée dégénérée ⇒ **`state` rendu inchangé** (jamais un transform partiel).
 */
export function pinchTransform(
  state: PanZoomState,
  prev: readonly [Pt, Pt],
  next: readonly [Pt, Pt],
  contentWidth: number,
  contentHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  min = DEFAULT_MIN_SCALE,
  max = DEFAULT_MAX_SCALE
): PanZoomState {
  // (1) Gardes de FINITUDE d'abord — sur les huit coordonnées d'entrée ET sur l'état courant.
  if (!Number.isFinite(state.scale) || !Number.isFinite(state.tx) || !Number.isFinite(state.ty)) return state
  if (!estPointFini(prev[0]) || !estPointFini(prev[1])) return state
  if (!estPointFini(next[0]) || !estPointFini(next[1])) return state
  // ⛔ **Revue adverse du 2026-09-05 — les six autres nombres, ceux qui ne sont PAS des littéraux
  // au call-site.** Les gardes ci-dessus couvraient l'état et les huit coordonnées, et manquaient
  // exactement les paramètres DÉRIVÉS : les quatre dimensions viennent des props du hook, et `max`
  // vaut `fitScale × maxZoom` (`maxScaleFor`), lui-même issu d'une mesure. Un seul `NaN` parmi eux
  // traverse `clampScale` puis `constrainAxis` et publie `translate(NaNpx, NaNpx) scale(NaN)` — que
  // le navigateur jette EN BLOC, dessin rendu non transformé. Et l'état devient alors **absorbant** :
  // la garde de `state.scale` trois lignes plus haut rend `state` inchangé à toutes les images
  // suivantes, donc plus aucun geste ne répare la vue — seul « Recadrer ».
  // ⚠️ `min`/`max` sont testés au `NaN`, PAS à la finitude : `+Infinity` est un plafond LÉGITIME
  // dans ce dépôt (l'effet de cadrage de `usePanZoom` le passe à `computeFitWhole`), et `clampScale`
  // le borne correctement. Interdire l'infini ici tuerait le pincement sur ce chemin-là.
  if (!Number.isFinite(contentWidth) || !Number.isFinite(contentHeight)) return state
  if (!Number.isFinite(viewportWidth) || !Number.isFinite(viewportHeight)) return state
  if (Number.isNaN(min) || Number.isNaN(max)) return state
  const dPrev = Math.hypot(prev[1].x - prev[0].x, prev[1].y - prev[0].y)
  const dNext = Math.hypot(next[1].x - next[0].x, next[1].y - next[0].y)
  // Seulement ensuite les inégalités : deux doigts au même point (rapport indéfini), état à
  // scale nul (le facteur `k` serait infini).
  if (dPrev <= 0 || state.scale <= 0) return state

  // (2) Clamp AVANT les translations.
  const newScale = clampScale(state.scale * (dNext / dPrev), min, max)
  // (3) Le facteur effectivement appliqué, dérivé du scale CLAMPÉ.
  const k = newScale / state.scale
  // (4) Forme close : `t' = midNext − k·(midPrev − t)`.
  const midPrevX = (prev[0].x + prev[1].x) / 2
  const midPrevY = (prev[0].y + prev[1].y) / 2
  const midNextX = (next[0].x + next[1].x) / 2
  const midNextY = (next[0].y + next[1].y) / 2
  const tx = midNextX - k * (midPrevX - state.tx)
  const ty = midNextY - k * (midPrevY - state.ty)
  // (5) UN SEUL `constrainPan`, en sortie.
  return constrainPan({ scale: newScale, tx, ty }, contentWidth, contentHeight, viewportWidth, viewportHeight)
}
