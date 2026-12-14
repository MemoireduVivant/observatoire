// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Revue navigateur du porteur, 2026-07-29 (`/especes/?repr=tree`) — *« J'aimerais que l'arbre soit
 * le plus collé au bord possible de l'écran »*. Noyau **pur** de la taille naturelle de l'arbre du
 * vivant en mode espèce : aucun React, aucun DOM, `Math` seul (testable golden).
 *
 * ## Le défaut corrigé, en une formule
 *
 * `naturalWidth` valait `max(480, depth × 190) + gouttières` — une **constante**, aveugle au cadre.
 * Sur l'écran du porteur (cadre 1149 × 582, ratio **1,97**) l'arbre au cadrage initial produisait un
 * contenu quasi **CARRÉ** : `910 × 822`, ratio **1,11**. Or `computeFitWhole` prend un `Math.min`
 * sur les deux axes :
 *
 * ```
 * fit = min(1149 × 0,94 / 910 ; 582 × 0,94 / 822) = min(1,187 ; 0,665) = 0,665   ← la hauteur gagne
 * ```
 *
 * ⇒ largeur occupée `910 × 0,665 = 605 px` sur 1149, dont 226 px de gouttières vides : **33 %** du
 * cadre pour le dessin utile. C'est le vide rapporté, et il n'était le symptôme d'aucun bug — juste
 * d'une forme de contenu qui ne ressemblait pas à celle de son cadre.
 *
 * ## Le geste
 *
 * La **largeur de colonne** devient la variable d'ajustement du **ratio d'aspect**. On vise
 * `width / height ≈ frameWidth / frameHeight`, borné par un plancher et un plafond. Le `Math.min` de
 * `computeFitWhole` n'a alors plus d'axe perdant : le dessin remplit le cadre aux `fitPadding` près.
 *
 * ⚠️ **La HAUTEUR n'est PAS une variable d'ajustement, et ce n'est pas un oubli.** Elle vaut
 * `leafCount × ESPECE_LEAF_PITCH` et c'est elle qui garantit que deux labels de feuilles ne se
 * chevauchent pas. L'accorder au cadre écraserait les noms les uns sur les autres sur un cadre
 * court — exactement ce que la story prep-postEpic10-2 (T2/AC5) avait acheté avec ce pas fixe.
 *
 * ⚠️ **Ce module ne fait PAS revenir les labels de rang Classe, et c'est structurel.** Élargir le
 * contenu ne change pas le `fit` (toujours piloté par la hauteur, `0,665`) ; le seuil de label de la
 * Classe se lit désormais en zoom **RELATIF au fit** (`labelVisibleAtRelativeZoom`, `labelFit.ts`
 * §2a), pas en scale absolu. Deux symptômes, une cause commune, **deux leviers indépendants** — ne
 * pas espérer que l'un répare l'autre, la question a déjà été posée et tranchée en mesure.
 */

/**
 * Largeur de colonne **PLANCHER** — la constante `ESPECE_COL_WIDTH` historique, à l'unité près.
 * C'est la valeur servie tant que le cadre n'est pas mesuré, et le minimum absolu ensuite : un cadre
 * portrait ne doit jamais rendre l'arbre plus étroit qu'avant ce geste.
 */
export const ESPECE_COL_WIDTH_MIN = 190

/**
 * Largeur de colonne **PLAFOND**. Sans elle, un focus sur une grande classe (`leafCount` de plusieurs
 * centaines ⇒ `height` de plusieurs milliers de px) demanderait, à ratio constant, des colonnes de
 * plusieurs milliers de px : l'arbre dégénérerait en fils horizontaux et le `fit` s'effondrerait.
 *
 * ⛔ **Ne pas monter « pour mieux remplir ».** Au-delà, on n'ajoute plus de lisibilité (les labels
 * font ~90 px à 11 px de police) — seulement de la distance à parcourir entre un parent et son
 * enfant.
 */
export const ESPECE_COL_WIDTH_MAX = 480

/** Hauteur réservée par feuille rendue (anti-chevauchement des labels) — inchangée depuis 10-2. */
export const ESPECE_LEAF_PITCH = 24
/** Planchers de taille naturelle — un arbre réduit à deux nœuds reste un dessin, pas un trait. */
export const ESPECE_MIN_NATURAL_W = 480
export const ESPECE_MIN_NATURAL_H = 320

export interface EspeceTreeNaturalSizeParams {
  /** Profondeur rendue en ARÊTES (`treeDepth`) : Vivant→Règne→Phylum→Classe = 3. */
  depth: number
  /** Nombre de feuilles rendues (`countLeaves`) — porte la hauteur, jamais la largeur. */
  leafCount: number
  /** Gouttières de labels (story 10-3 R1), incluses dans la boîte de contenu. */
  gutterLeft: number
  gutterRight: number
  marginTop: number
  marginBottom: number
  /** Cadre mesuré (px CSS). `0` / non fini ⇒ « pas de mesure » ⇒ comportement historique. */
  frameWidth: number
  frameHeight: number
}

export interface EspeceTreeNaturalSize {
  width: number
  height: number
  /**
   * Largeur de colonne retenue. **Informative** : `@nivo/tree` répartit lui-même les niveaux sur la
   * largeur du SVG (layout `d3.tree`), elle n'est passée à aucune prop de rendu. Exposée parce
   * qu'elle est LA variable du geste — c'est sur elle que portent le plancher, le plafond et les
   * tests, et la lire est le seul moyen de voir laquelle des trois branches a joué.
   */
  colWidth: number
}

/** `n` s'il est fini, `fallback` sinon. Une mesure cassée ne produit jamais un style CSS invalide. */
function finite(n: number, fallback: number): number {
  return Number.isFinite(n) ? n : fallback
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

/**
 * Taille naturelle de l'arbre (mode espèce) — le contenu prend la **forme** de son cadre.
 *
 * Sans mesure de cadre (`frameWidth`/`frameHeight` ≤ 0 ou non finis), rend **exactement** la taille
 * historique : aucune décision de forme ne se prend sur une absence de mesure.
 */
export function especeTreeNaturalSize(p: EspeceTreeNaturalSizeParams): EspeceTreeNaturalSize {
  const gutterLeft = finite(p.gutterLeft, 0)
  const gutterRight = finite(p.gutterRight, 0)
  const gutters = gutterLeft + gutterRight
  const leafCount = Math.max(0, finite(p.leafCount, 0))
  // `depth` peut valoir 0 (arbre réduit à sa racine) — jamais de division par zéro en aval.
  const depth = Math.max(1, Math.floor(finite(p.depth, 1)))

  const height =
    Math.max(ESPECE_MIN_NATURAL_H, leafCount * ESPECE_LEAF_PITCH) +
    finite(p.marginTop, 0) +
    finite(p.marginBottom, 0)

  const frameWidth = finite(p.frameWidth, 0)
  const frameHeight = finite(p.frameHeight, 0)

  let colWidth = ESPECE_COL_WIDTH_MIN
  if (frameWidth > 0 && frameHeight > 0) {
    // Largeur qui donnerait au contenu le ratio d'aspect exact du cadre.
    const targetWidth = height * (frameWidth / frameHeight)
    colWidth = clamp((targetWidth - gutters) / depth, ESPECE_COL_WIDTH_MIN, ESPECE_COL_WIDTH_MAX)
  }

  const width = Math.max(ESPECE_MIN_NATURAL_W, depth * colWidth) + gutters
  return { width, height, colWidth }
}
