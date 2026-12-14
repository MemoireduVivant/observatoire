// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-couronne-labels-4` (D4-1, D4-2) : **à la position de base, la Couronne est la plus
 * grande possible et aucun nom n'est coupé par le cadre.** Module pur : aucun React, aucun DOM.
 *
 * ⭐ **Une borne fermée, en une passe.** Depuis `backlog-couronne-labels-2`, la police d'un libellé
 * est imposée par son rôle : sa largeur ne dépend plus du rayon. Les angles de `d3.tree()` n'en
 * dépendent pas non plus, et un nœud est posé à `ρ × R` (`ρ = profondeur / profondeurMax`). Le bout
 * de chaque libellé de frange est donc AFFINE en `R`, et « ce libellé tient dans le cadre » donne une
 * borne supérieure fermée sur `R`. On la prend sur **tous les candidats de frange, écrits ou non** :
 * le résultat ne dépend pas de l'anti-collision (`rejeterCollisions` n'est jamais appelé ici), donc
 * pas de boucle « rayon ⇒ libellés retenus ⇒ rayon », ni d'oscillation.
 *
 * ⚠️ **Convention angulaire d'`arcPath`** (`0 = 12 h`, horaire) : `x = r·sin θ`, `y = −r·cos θ`. Une
 * borne écrite en convention trigonométrique serait fausse d'un quart de tour, et seuls les noms à
 * 3 h et 9 h la révéleraient. Les deux hémisphères écrivent vers l'EXTÉRIEUR
 * (`radialLabelPlacement`) : la borne est la même des deux côtés, d'où les valeurs absolues.
 *
 * ⛔ **On réduit le rayon de layout, jamais l'échelle** (D4-3) : le fit de la Couronne reste 1, et le
 * plafond de zoom du tenant (`representations_config.radial.max_zoom`, relatif au fit) garde son
 * sens absolu. Un fit ≠ 1 changerait le plafond de toutes les instances en silence.
 *
 * Les nœuds intérieurs n'entrent pas dans la borne : leur course est bornée par l'anneau suivant
 * (story 2), donc à l'intérieur du disque.
 */
import { HEIGHT_FILL } from './labelFit'
import { libelleNoeudTaxo } from './libelleTaxon'
import { largeurTexteSvg } from './radialLabelCollision'
import { fitRangDessous, hauteurDeuxLignes, rangAEcrire } from './rangVisible'
import { LABEL_GAP, type RadialTreeNode } from './radialTreeLayout'
import type { RadialDatum } from './radialTreeAdapter'

/** Un libellé de frange, vu par la borne : sa direction, sa place relative et sa boîte (px SVG). */
export interface CandidatFrange {
  /** Radians, `0 = 12 h`, horaire (convention `arcPath`). */
  angle: number
  /** Rayon relatif du nœud, `profondeur / profondeurMax` (le rayon d'un layout au rayon 1). */
  rho: number
  /** Longueur du bloc le long du rayon (nom ou rang, la plus longue des lignes), sans halo. */
  largeur: number
  /** Hauteur du bloc en travers du rayon : une ligne, ou deux avec le rang (story 3), sans halo. */
  hauteur: number
  /**
   * Rayon (px SVG) sous lequel l'arc au plus proche voisin est trop mince pour le nom : il y est
   * masqué par `fitRadialLabel`, donc jamais peint, donc jamais coupé. Absent : `0` (toujours peint).
   */
  seuil?: number
}

/** La boîte INTÉRIEURE (marges déduites), centrée sur le centre de la Couronne. */
export interface CadreCouronne {
  innerW: number
  innerH: number
}

export interface OptionsCadrage {
  /** Écart nœud → libellé le long du rayon (`LABEL_GAP`). */
  gap?: number
  /** Demi-largeur du halo, ajoutée autour du bloc : c'est la peinture qui ne doit pas être coupée. */
  demiHalo?: number
}

/** Sinus ou cosinus négligeable : la contrainte de cet axe ne dépend plus de `R`. */
const EPS = 1e-9

/**
 * Plus grand `R` pour lequel le bloc de `c` tient dans le cadre, `Infinity` si aucun axe ne le
 * contraint par `R`. Le coin extrême du bloc doit tenir sur chaque axe :
 *
 *   `(ρR + g + w + h̃)·|sin θ| + (h/2 + h̃)·|cos θ| ≤ innerW / 2`
 *   `(ρR + g + w + h̃)·|cos θ| + (h/2 + h̃)·|sin θ| ≤ innerH / 2`     (h̃ = demi-halo)
 *
 * Négative quand le bloc ne tient à aucun rayon : la place au cadre (`placeAuCadre`) l'abrège alors.
 */
export function borneCandidat(c: CandidatFrange, cadre: CadreCouronne, opts: OptionsCadrage = {}): number {
  const { gap = LABEL_GAP, demiHalo = 0 } = opts
  const s = Math.abs(Math.sin(c.angle))
  const co = Math.abs(Math.cos(c.angle))
  const bout = gap + c.largeur + demiHalo
  const travers = c.hauteur / 2 + demiHalo
  const axe = (demi: number, radial: number, transverse: number) =>
    c.rho * radial > EPS ? (demi - travers * transverse - bout * radial) / (c.rho * radial) : Infinity
  return Math.min(axe(cadre.innerW / 2, s, co), axe(cadre.innerH / 2, co, s))
}

/**
 * Marge relative sous le seuil d'arc : à `seuil × (1 − MARGE_SEUIL)`, l'épaisseur calculée par le
 * rendu (sur le layout au rayon `R`, à un ulp près de `ρ × R`) reste sous la police, le nom masqué.
 */
const MARGE_SEUIL = 1e-6

/**
 * Ce que le candidat `c` impose au rayon : sa borne de cadre s'il est peint à ce rayon, sinon
 * « rester sous son seuil d'arc ». L'ensemble des rayons admissibles pour `c` est
 * `{R < seuil} ∪ {R ≤ borne}`, d'où `max(borne, seuil⁻)` : toujours une borne fermée.
 */
function contrainte(c: CandidatFrange, cadre: CadreCouronne, opts: OptionsCadrage): number {
  const borne = borneCandidat(c, cadre, opts)
  const seuil = c.seuil ?? 0
  return seuil > 0 && borne < seuil ? seuil * (1 - MARGE_SEUIL) : borne
}

export interface CadrageCouronne {
  /** Rayon du layout (px SVG). */
  rayon: number
  /** Le disque lui-même : `min(innerW, innerH) / 2`, l'ancien rayon. */
  disque: number
  /** Vrai quand `R` s'est arrêté au plancher (D4-2) : des noms s'abrègent alors au cadre. */
  auPlancher: boolean
}

/**
 * D4-2 : **plancher du rayon, en fraction du petit côté** de la boîte intérieure. Sous lui, le rayon
 * ne baisse plus : ce sont les noms qui s'abrègent à leur place au cadre.
 *
 * ⏳ **`0,4` (le disque garde 80 % du petit côté), et non le `/4` de la story** : mesuré au
 * développement sur la fixture herpéto à 390 × 844 (rayon, noms écrits, noms entiers, coupés) :
 * `/4` → 93,8 px, 0, 0, 0 (le pas d'anneau tue les noms intérieurs, la parenté éteint le reste) ;
 * `/3` → 123,3 px, 32, 18, 0 ; `0,4` → 148 px, 33, 18, 0 ; `/2` (aucune réduction) → 185 px, 30,
 * 15, 0 ; avant la story → 185 px, 33, 18, 5 coupés. `0,4` est le plus grand dessin qui garde les 18
 * noms entiers. Ligne de repli : `/3`. Le gate visuel tranche (AC9).
 */
export const PLANCHER_RAYON = 0.4

/**
 * D4-1, D4-2 : le rayon de layout de la position de base. `R` = le minimum des bornes des candidats
 * et du disque ; sous le plancher (`PLANCHER_RAYON × min(innerW, innerH)`), `R` se fixe au plancher
 * et `placeAuCadre` abrège les noms qui ne tiennent pas.
 *
 * ⭐ **Borne PAR ANGLE** (DC-4) : sur un cadre non carré, les noms qui partent vers le petit côté
 * décident, ceux qui partent vers le grand côté ne coûtent rien.
 *
 * ⭐ **Un nom que l'arc masque ne réserve pas de place** (`seuil`, mesuré au développement) : sur un
 * grand arbre, les ~750 familles serrées ne sont jamais peintes au repos ; leur réserver la course
 * de frange coûtait 23 % du rayon et, par le pas d'anneau, tous les noms intérieurs entiers (15 → 0
 * sur la grande fixture à 1280 × 800). Le critère d'arc est propre à chaque nom (angle, `ρ`,
 * police) : il ne lit aucune autre boîte, la borne reste indépendante de l'anti-collision.
 */
export function rayonSansCoupure(
  candidats: ReadonlyArray<CandidatFrange>,
  cadre: CadreCouronne,
  opts: OptionsCadrage = {}
): CadrageCouronne {
  const petit = Math.max(Math.min(cadre.innerW, cadre.innerH), 0)
  const disque = petit / 2
  if (!(disque > 0)) return { rayon: 0, disque: 0, auPlancher: false }
  const plancher = Math.min(PLANCHER_RAYON * petit, disque)
  let borne = disque
  for (const c of candidats) borne = Math.min(borne, contrainte(c, cadre, opts))
  return borne < plancher ? { rayon: plancher, disque, auPlancher: true } : { rayon: borne, disque, auPlancher: false }
}

/**
 * D4-2 : la longueur (px SVG) que le libellé de `c` peut courir, au rayon `rayon`, sans que son bloc
 * (halo compris) sorte du cadre. `Infinity` si aucun axe ne la borne ; `0` si même le départ du
 * libellé est dehors (il sera masqué, jamais coupé). La course de base d'un libellé de frange est
 * `min(LABEL_RUN, placeAuCadre(…))`.
 */
export function placeAuCadre(c: CandidatFrange, rayon: number, cadre: CadreCouronne, opts: OptionsCadrage = {}): number {
  const { gap = LABEL_GAP, demiHalo = 0 } = opts
  const s = Math.abs(Math.sin(c.angle))
  const co = Math.abs(Math.cos(c.angle))
  const travers = c.hauteur / 2 + demiHalo
  const depart = c.rho * rayon + gap + demiHalo
  const axe = (demi: number, radial: number, transverse: number) =>
    radial > EPS ? (demi - travers * transverse) / radial - depart : Infinity
  return Math.max(Math.min(axe(cadre.innerW / 2, s, co), axe(cadre.innerH / 2, co, s)), 0)
}

/**
 * Les candidats de frange d'une vue, lus sur un layout calculé au **rayon 1** (le `radius` d'un nœud
 * y vaut son `ρ`, et `angleGap` ne dépend pas du rayon). Frange = nœud dessiné sans enfant dessiné
 * (`isLeaf`), hors racine du dessin.
 *
 * `largeur` = `min(largeurTexteSvg(nom, police), course)` : un nom plus long que la course s'abrège à
 * la course. Dans une fratrie mixte (story 3), le bloc compte la ligne du rang, à sa taille et sur
 * sa largeur : la borne réserve la place du bloc à deux lignes même si le rang finit omis, ce qui ne
 * peut qu'éloigner le libellé du bord.
 */
export function candidatsFrange(
  nodes: ReadonlyArray<RadialTreeNode<RadialDatum>>,
  police: number,
  course: number
): Array<CandidatFrange & { id: string }> {
  const out: Array<CandidatFrange & { id: string }> = []
  for (const n of nodes) {
    const d = n.data
    if (!d.id || n.depth === 0 || !n.isLeaf) continue
    let largeur = Math.min(largeurTexteSvg(libelleNoeudTaxo(d.name, d.coord?.rang ?? null, d.isUnknown), police), course)
    let hauteur = police
    const texteRang = d.coord ? rangAEcrire({ fratrieMixte: d.fratrieMixte, isUnknown: d.isUnknown, coord: d.coord }) : null
    const rang = texteRang ? fitRangDessous({ longueur: Infinity, epaisseur: Infinity }, police, texteRang) : null
    if (texteRang && rang) {
      largeur = Math.max(largeur, Math.min(largeurTexteSvg(texteRang, rang.fontScreen), course))
      hauteur = hauteurDeuxLignes(police, rang)
    }
    // Arc au voisin `angleGap × ρ × R` : le nom est masqué tant que `arc × HEIGHT_FILL < police`.
    const seuil = Number.isFinite(n.angleGap) && n.angleGap > 0 && n.radius > 0 ? police / (HEIGHT_FILL * n.angleGap * n.radius) : 0
    out.push({ id: d.id, angle: n.angle, rho: n.radius, largeur, hauteur, seuil })
  }
  return out
}
