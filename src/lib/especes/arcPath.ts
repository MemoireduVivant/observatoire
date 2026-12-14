// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Epic 23 (story 23-6) — géométrie d'ARC PURE, hand-rollée. **`d3-shape` INTERDIT** (§P2, INV
 * multi-tenant) : un secteur annulaire = 2 arcs (`A`) + 2 segments (`L`) + `Z` ; `d3.arc` est
 * overkill et chaque dépendance transitive est payée par TOUTES les instances, même celles qui
 * n'activent pas le sunburst. Ce module est le « prix du hand-roll » — les cas limites que gère
 * `d3.arc` (flag large-arc, sweep cohérent, anneau complet dégénéré, secteur plein central) sont
 * figés par le golden `arcPath.test.ts`.
 *
 * ⚠️ **PUR et SÉPARÉ de `partitionLayout.ts`** : pas de `'use client'`, pas de React, **aucun
 * import** (trigonométrie `Math` seule), **aucune notion** de couleur/donnée/`PartitionNode` — il
 * ne connaît que des rayons + des angles. C'est le pendant, un cran plus bas, de la pureté de
 * `partitionLayout.ts` (« ni SVG, ni angle, ni pixel ») : le layout ignore l'angle, l'arc traduit
 * angle→chemin. Ne JAMAIS remonter cette math dans `partitionLayout.ts` (ce serait fermer la porte
 * à une 3ᵉ projection).
 *
 * **Convention (partagée avec le placement des labels de `SunburstChart`)** : angles en RADIANS,
 * `0 = 12 h` (haut), sens HORAIRE (lecture « poster » naturelle). Coordonnées calculées autour de
 * l'ORIGINE `(0,0)` — le centre est appliqué par un `<g transform="translate(cx,cy)">` côté
 * `SunburstChart` (arcPath reste **center-agnostic**). Repère écran (y vers le BAS) ⇒ un point à
 * l'angle `θ`, rayon `r` : `x = r·sin θ`, `y = −r·cos θ` (θ=0 → haut ; θ=π/2 → droite).
 */

const TAU = Math.PI * 2
/** En-deçà de cet écart à 2π, un secteur est traité comme un ANNEAU COMPLET (arc 360° dégénéré). */
const FULL_CIRCLE_EPS = 1e-6
/** Écart angulaire / rayon négligeable → secteur nul / pointe centrale. */
const EPS = 1e-9

/** Point cartésien (autour de l'origine) — convention 0=haut, horaire, y écran vers le bas. */
function polar(r: number, angle: number): { x: number; y: number } {
  return { x: r * Math.sin(angle), y: -r * Math.cos(angle) }
}

/** Format déterministe (3 décimales) — stabilise le golden ; écrase les `-0`. */
function fmt(n: number): string {
  return (Math.abs(n) < EPS ? 0 : n).toFixed(3)
}
function pt(p: { x: number; y: number }): string {
  return `${fmt(p.x)},${fmt(p.y)}`
}

export interface ArcSpec {
  innerRadius: number
  outerRadius: number
  /** Radians, 0 = 12 h, horaire. */
  startAngle: number
  /** Radians, 0 = 12 h, horaire. */
  endAngle: number
}

/**
 * Chemin SVG `d` d'un secteur annulaire. Gère les cas mordants du hand-roll :
 *  - **flag large-arc** : `endAngle − startAngle > π` ⇒ `1`, sinon `0` ;
 *  - **sweep** : arc externe tracé dans le sens horaire (`sweep=1`), arc interne en retour
 *    anti-horaire (`sweep=0`) ⇒ aire non nulle, cohérente inner↔outer ;
 *  - **anneau complet** (`Δ ≈ 2π`) : un arc unique à 360° est dégénéré (point de départ = point
 *    d'arrivée) → **2 demi-arcs** par cercle, trou intérieur tracé en sens inverse (règle de
 *    remplissage `nonzero` → donut) ;
 *  - **secteur plein central** (`innerRadius ≈ 0`) : la pointe interne dégénère → `L` vers le
 *    centre `(0,0)` au lieu d'un arc interne (part de tarte) ;
 *  - **largeur nulle** (`startAngle ≈ endAngle`, ou `outerRadius ≤ 0`) → chaîne **vide** `''`.
 */
export function arcPath({ innerRadius, outerRadius, startAngle, endAngle }: ArcSpec): string {
  const ro = Math.max(outerRadius, 0)
  const ri = Math.max(innerRadius, 0)
  let delta = endAngle - startAngle

  // Largeur nulle (ou rayon externe nul) → pas de chemin.
  if (Math.abs(delta) < EPS || ro <= EPS) return ''

  // Normalise en Δ > 0 (start < end) — sweep déduits de ce sens canonique.
  let a0 = startAngle
  let a1 = endAngle
  if (delta < 0) {
    a0 = endAngle
    a1 = startAngle
    delta = -delta
  }

  const innerIsPoint = ri <= EPS

  // ── Anneau / disque complet : 2 demi-arcs (un arc 360° serait dégénéré). ──
  if (delta >= TAU - FULL_CIRCLE_EPS) {
    const mid = a0 + Math.PI
    const oStart = polar(ro, a0)
    const oMid = polar(ro, mid)
    const outer = [
      `M${pt(oStart)}`,
      `A${fmt(ro)},${fmt(ro)} 0 1 1 ${pt(oMid)}`,
      `A${fmt(ro)},${fmt(ro)} 0 1 1 ${pt(oStart)}`,
      'Z',
    ]
    if (innerIsPoint) return outer.join(' ') // disque plein
    const iStart = polar(ri, a0)
    const iMid = polar(ri, mid)
    // Trou intérieur en sens INVERSE (sweep=0) → nonzero winding creuse le donut.
    return [
      ...outer,
      `M${pt(iStart)}`,
      `A${fmt(ri)},${fmt(ri)} 0 1 0 ${pt(iMid)}`,
      `A${fmt(ri)},${fmt(ri)} 0 1 0 ${pt(iStart)}`,
      'Z',
    ].join(' ')
  }

  const largeArc = delta > Math.PI ? 1 : 0
  const oStart = polar(ro, a0)
  const oEnd = polar(ro, a1)

  // ── Secteur plein central (part de tarte) : pointe au centre. ──
  if (innerIsPoint) {
    return [
      `M${pt(oStart)}`,
      `A${fmt(ro)},${fmt(ro)} 0 ${largeArc} 1 ${pt(oEnd)}`,
      `L${pt({ x: 0, y: 0 })}`,
      'Z',
    ].join(' ')
  }

  // ── Secteur annulaire standard. ──
  const iStart = polar(ri, a0)
  const iEnd = polar(ri, a1)
  return [
    `M${pt(oStart)}`,
    `A${fmt(ro)},${fmt(ro)} 0 ${largeArc} 1 ${pt(oEnd)}`,
    `L${pt(iEnd)}`,
    `A${fmt(ri)},${fmt(ri)} 0 ${largeArc} 0 ${pt(iStart)}`,
    'Z',
  ].join(' ')
}

export interface LabelTransform {
  /** Position (origine-relative) du milieu de l'arc, rayon médian. */
  x: number
  y: number
  /** Rotation de base (deg, SVG horaire) pour que le texte coure le long du RAYON (sortant). */
  rotateDeg: number
  /** `true` dans l'hémisphère GAUCHE (`sin(midAngle) < 0`) : le texte serait tête-en-bas → le
   *  caller ajoute 180° pour rester lisible (ancrage centré conservé). */
  flip: boolean
}

/**
 * Placement PUR d'un label radial : position au milieu de l'arc + rotation le long du rayon.
 * MÊME convention que `arcPath` (0=haut, horaire, origine-relative). Le **flip 180° dans
 * l'hémisphère gauche** évite le texte tête-en-bas (§P2). Gardé pur+testé (le calcul n'est pas
 * trivial : la lisibilité radiale dépend du signe de `sin`).
 */
export function labelTransform(midAngle: number, radius: number): LabelTransform {
  const { x, y } = polar(radius, midAngle)
  // Direction radiale sortante à la boussole φ (deg depuis le haut, horaire) = midAngle en deg ;
  // le texte par défaut court vers +x (est = boussole 90°) ⇒ rotation = φ − 90.
  const rotateDeg = (midAngle * 180) / Math.PI - 90
  const flip = Math.sin(midAngle) < 0
  return { x, y, rotateDeg, flip }
}
