// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (ADR-26-15) — NOYAU PUR du **radial tree** (7ᵉ représentation de l'arbre du vivant,
 * `?repr=radial`). Aucun `'use client'`, aucun React, aucun SVG monté, aucun `pool` : il reçoit une
 * hiérarchie et un rayon, il rend des coordonnées et des chemins. C'est cette pureté qui rend le
 * déterminisme *testable* — l'argument de la story n'est pas l'esthétique, c'est que `d3.tree()`
 * rend des `(angle, rayon)` **déterministes**, donc `computeFitWhole` / `PanZoomViewport` /
 * `usePanZoom` s'appliquent tels quels (aucune 3ᵉ mécanique de cadrage à réparer pour toujours).
 *
 * **Attribution** — les mathématiques du placement (tidy tree projeté en polaire, séparation
 * `(a.parent === b.parent ? 1 : 2) / a.depth`, contre-rotation des labels de l'hémisphère gauche)
 * viennent de l'exemple Observable
 * [`@d3/radial-tree`](https://observablehq.com/@d3/radial-tree/2) — **licence ISC**, réutilisation
 * autorisée **avec attribution**. Le RENDU, lui, ne vient pas du notebook : il vient de
 * `SunburstRepresentation.tsx` (D8), et il est en JSX React, jamais en D3 impératif.
 * ⛔ **Une règle du notebook a été ÉCARTÉE, sciemment** : l'ancrage inversé feuille/interne
 * (`d.x < Math.PI === !d.children`), qui rentre les noms des nœuds internes vers le centre. Elle
 * suppose des labels courts et un étiquetage clairsemé — deux hypothèses fausses ici. Motif chiffré
 * et garde-fous : en-tête de `radialLabelPlacement` ci-dessous.
 *
 * ⛔ **`d3-shape`, `d3-selection`, `d3-scale`, `d3-path` INTERDITS et ABSENTS** (AC-R6). `d3-hierarchy`
 * est la SEULE dépendance, elle est déjà déclarée (`package.json`) et déjà en production
 * (`treeReposition.ts`, `partitionLayout.ts`). ⚠️ Ces paquets `d3-*` sont pourtant PRÉSENTS dans
 * `node_modules` — tirés transitivement par Nivo (D7) : un `import { linkRadial } from 'd3-shape'`
 * **compilerait** tout en étant une dépendance non déclarée. La preuve d'AC-R6 se fait donc sur le
 * diff de `package.json` et un grep des **imports**, jamais sur `node_modules`. Le lien de Bézier
 * est écrit à la main ci-dessous (~12 lignes), sur le modèle d'`arcPath.ts`.
 *
 * **Convention angulaire — celle d'`arcPath.ts`, pas celle du notebook** : radians, `0 = 12 h`
 * (haut), sens HORAIRE, coordonnées autour de l'ORIGINE `(0,0)` (le centre est appliqué par un
 * `<g transform="translate(cx,cy)">` côté composant). Repère écran (y vers le BAS) ⇒ `x = r·sin θ`,
 * `y = −r·cos θ`. Le notebook, lui, part de 3 h : reprendre ses formules telles quelles ferait
 * tourner toute la couronne d'un quart de tour par rapport au Rayonnement, sur la même page.
 */
import { hierarchy, tree as d3tree, type HierarchyPointNode } from 'd3-hierarchy'
import { labelTransform } from './arcPath'
import { valeurPropre } from './buildTaxoTree'

const TAU = Math.PI * 2

/** Écart angulaire / rayon négligeable — écrase les `-0` du formatage (miroir `arcPath`). */
const EPS = 1e-9

/**
 * Écart (px ÉCRAN) entre le nœud et son label, le long du rayon. Le signe est porté par l'ancrage,
 * qui vaut `start` à droite et `end` à gauche — **les deux écrivent vers l'EXTÉRIEUR**, parce que
 * l'hémisphère gauche est rendu contre-tourné de 180° (cf. `radialLabelPlacement`).
 */
export const LABEL_GAP = 6

/**
 * Contrat d'ENTRÉE du layout — sous-ensemble **covariant** et volontairement minimal : le noyau
 * géométrique ne connaît **ni taxonomie, ni couleur, ni cross-filter**. `RadialDatum`
 * (`radialTreeAdapter.ts`) le satisfait structurellement, et c'est tout ce que le layout exige.
 *
 * `value` = richesse spécifique agrégée (`COUNT(DISTINCT cd_ref_sp)`, INV-F / ADR-20-04) — lue
 * **uniquement** pour le TRI (le placement d'un tidy tree ne dépend pas des valeurs). ⚠️ Jamais
 * `nb_obs` : ce serait une autre grandeur sous le même nom.
 */
export interface RadialTreeDatum {
  name: string
  value?: number
  children?: readonly RadialTreeDatum[]
}

/** Un nœud placé — angle + rayon, et leur projection cartésienne origine-relative. */
export interface RadialTreeNode<D> {
  data: D
  /** Radians, `0 = 12 h`, horaire (convention `arcPath`). */
  angle: number
  /** Rayon, dans l'unité passée à `radialTreeLayout` (px côté composant). */
  radius: number
  /** Projection cartésienne autour de l'origine (le centre est appliqué par le `<g translate>`). */
  x: number
  y: number
  /** Profondeur DANS LA VUE MONTÉE (0 = racine). ⚠️ Pas le rang taxonomique — cf. `RadialDatum.level`. */
  depth: number
  /** Feuille **de la vue** (aucun enfant monté). Pilote l'ancrage du label (règle du notebook). */
  isLeaf: boolean
  /**
   * ⭐ **Écart angulaire (rad) au plus proche voisin de MÊME PROFONDEUR** — la place réellement
   * disponible pour écrire, en travers du rayon.
   *
   * ⚠️ **Découvert à la revue navigateur d'AC-R10, pas au clavier.** `d3.tree()` répartit l'angle
   * par nombre de FEUILLES : une branche pauvre en espèces (les Champignons, les Plantes sur
   * une base faune) occupe un secteur minuscule, et ses classes s'y retrouvent séparées de quelques
   * dixièmes de degré. Sans cette mesure, la Couronne écrivait leurs noms **quand même** — une
   * dizaine de labels empilés en colonne illisible au centre du dessin, sur la seule zone que
   * l'utilisateur regarde en premier. C'est exactement la classe de défaut que le point d'arrêt
   * existe pour attraper : invisible dans les tests, évident sur une capture.
   *
   * Seul le layout peut le calculer (il connaît toutes les positions) ; le composant s'en sert pour
   * décider, via le helper PARTAGÉ `fitRadialLabel`, si le mot tient encore à une taille lisible.
   * `Infinity` pour un nœud seul à sa profondeur (aucune contrainte de voisinage).
   */
  angleGap: number
}

/** Une arête parent→enfant, avec son chemin SVG déjà calculé. */
export interface RadialTreeLink<D> {
  source: RadialTreeNode<D>
  target: RadialTreeNode<D>
  /** Chemin SVG `d` — cubique de Bézier « bump radial », hand-rollé (⛔ `d3-shape`). */
  path: string
}

export interface RadialTreeLayoutResult<D> {
  nodes: RadialTreeNode<D>[]
  links: RadialTreeLink<D>[]
  /**
   * Story `backlog-couronne-labels-2` (D2-4) — **écart radial entre deux anneaux**, dans l'unité du
   * rayon : `d3.tree().size([2π, radius])` pose chaque nœud à `depth × radius / profondeurMax`. `0`
   * pour un arbre d'un seul nœud (aucun anneau suivant) ou une entrée dégénérée.
   *
   * ⚠️ Il dépend de la profondeur de la VUE : une vue zoomée a moins d'anneaux, donc un pas plus
   * grand. Le composant borne la course d'un libellé intérieur à ce pas ; il se relit à chaque
   * layout, jamais mémorisé d'une vue à l'autre.
   */
  pasAnneau: number
}

/**
 * Point cartésien d'un couple `(angle, rayon)` — **MÊME convention que `arcPath.ts`**.
 *
 * ⚠️ On DÉLÈGUE à `labelTransform` plutôt que de recopier `r·sin θ / −r·cos θ` : deux conventions
 * polaires dans le même dossier finiraient par diverger en silence, et l'échec serait muet — un
 * signe inversé fait tourner toute la couronne d'un quart de tour sans qu'aucun test de *forme*
 * (déterminisme, monotonie, cardinalité) ne rougisse.
 */
function radialPoint(angle: number, radius: number): { x: number; y: number } {
  const { x, y } = labelTransform(angle, radius)
  return { x, y }
}

/** Format déterministe (3 décimales) — stabilise le golden ; écrase les `-0` (miroir `arcPath`). */
function fmt(n: number): string {
  return (Math.abs(n) < EPS ? 0 : n).toFixed(3)
}

/**
 * **Lien radial en Bézier, écrit à la main** — l'équivalent de `d3.linkRadial()` (courbe
 * `curveBumpRadial`), en 4 points et sans dépendance :
 *
 *   `P0` = (angle source, rayon source) · `C1` = (angle SOURCE, rayon MOYEN)
 *   `C2` = (angle CIBLE, rayon MOYEN)  · `P3` = (angle cible, rayon cible)
 *
 * Les deux points de contrôle partagent le rayon médian : la courbe **sort radialement** du parent
 * puis **arrive radialement** dans l'enfant, ce qui donne au dessin sa lisibilité de branche. Une
 * droite `M…L…` (le réflexe) ferait passer les liens des grandes fratries à travers les nœuds
 * voisins près du centre.
 */
export function linkRadialPath(
  sourceAngle: number,
  sourceRadius: number,
  targetAngle: number,
  targetRadius: number
): string {
  const rMid = (sourceRadius + targetRadius) / 2
  const p0 = radialPoint(sourceAngle, sourceRadius)
  const c1 = radialPoint(sourceAngle, rMid)
  const c2 = radialPoint(targetAngle, rMid)
  const p3 = radialPoint(targetAngle, targetRadius)
  return `M${fmt(p0.x)},${fmt(p0.y)}C${fmt(c1.x)},${fmt(c1.y)} ${fmt(c2.x)},${fmt(c2.y)} ${fmt(p3.x)},${fmt(p3.y)}`
}

/** Placement d'un label de nœud radial — position, rotation FINALE, ancrage, décalage signé. */
export interface RadialLabelPlacement {
  /** Position du NŒUD (origine-relative) — le décalage `dx` est appliqué APRÈS la rotation. */
  x: number
  y: number
  /**
   * Rotation **FINALE** (deg, SVG horaire) : contre-rotation de 180° de l'hémisphère gauche
   * **DÉJÀ COMPRISE**.
   *
   * ⛔ **Rien à composer en aval, et surtout pas `dx`/`anchor`.** C'est la faute qui a produit le
   * défaut corrigé ici : le composant appliquait le +180° puis « compensait » le retournement du
   * rayon en inversant aussi le décalage et l'ancrage — or ceux-ci sont déjà exprimés dans le
   * repère tourné. L'inversion s'annulait donc sur la seule moitié GAUCHE du dessin, qui se
   * retrouvait en miroir : les familles y écrivaient leur nom vers le CENTRE (les Crustacés, les
   * Collemboles, les Arachnides) pendant que celles de la moitié droite l'écrivaient vers
   * l'extérieur (les Insectes). Miroir parfait ⇒ invisible à qui ne regarde qu'un côté.
   */
  rotateDeg: number
  /** `text-anchor` SVG. */
  anchor: 'start' | 'end'
  /** Décalage le long du rayon, DÉJÀ signé selon l'ancrage (`+gap` pour `start`, `−gap` pour `end`). */
  dx: number
}

/**
 * Placement PUR d'un label de nœud radial — **TOUS les labels courent vers l'EXTÉRIEUR**, quel que
 * soit l'hémisphère et quelle que soit la profondeur.
 *
 * ⭐⭐ **La règle du notebook (`d.x < Math.PI === !d.children`) est ÉCARTÉE ICI, sciemment.** Elle
 * rentre les noms des nœuds INTERNES vers le centre, ce qui suppose deux choses que la Couronne ne
 * tient pas : des labels courts (le notebook décale de `±6` px, sans course), et un étiquetage
 * clairsemé des nœuds internes. Ici tout nœud monté est candidat et un mot peut courir jusqu'à
 * `LABEL_RUN` (84 px) — alors que le premier anneau vit à `r ≈ 66` px. Les labels de règnes
 * **traversaient donc le centre** et ressortaient dans l'hémisphère opposé, où le glouton
 * anti-collision les faisait s'entretuer : **5 labels écrits sur 27** à la vue de repos (mesuré sur
 * la fixture synthétique), et la parenté tuait tout ce qui pendait dessous.
 *
 * ⚠️ **Ce n'est pas un compromis, c'est un gain mesuré** : `27/27` au repos et `41/46` sur une
 * branche dépliée, contre `39/46` avec l'ancien comportement en miroir. Le corridor de `LABEL_RUN`
 * est réservé **vers l'extérieur** par le rayon du layout ; vers l'intérieur il n'y a pas de place
 * réservée, il y a la structure de l'arbre. Écrire dans le sens de la place disponible étiquette
 * plus, pas moins.
 *
 * ⛔ **`isLeaf` n'est volontairement PAS un paramètre.** L'y remettre — même « juste pour les nœuds
 * internes » — ré-introduit l'asymétrie que le porteur a signalée en revue navigateur : une famille
 * est toujours le dernier nœud, son nom part toujours dans le vide de la frange. Garde-fous :
 * `radialTreeLayout.test.ts` (table d'ancrage) et `RadialTreeChart.sensLabel.test.tsx`, qui mesure
 * le RAYON atteint par le mot face au rayon de son nœud, dans les DEUX hémisphères.
 *
 * ⚠️ **L'hémisphère est décidé par `angle < π`, PAS par `sin(angle) < 0` (le `flip` de
 * `labelTransform`)** — et c'est délibéré : les deux prédicats divergent exactement à `angle = π`
 * (6 h, `sin = 0`). Y utiliser deux règles différentes poserait, sur ce seul angle, un label
 * **tête-en-bas avec l'ancrage de l'autre hémisphère** — un défaut invisible en revue (un nœud sur
 * des centaines) et impossible à attribuer six mois plus tard. Un seul prédicat, les deux décisions.
 */
export function radialLabelPlacement(
  angle: number,
  radius: number,
  gap: number = LABEL_GAP
): RadialLabelPlacement {
  const { x, y, rotateDeg } = labelTransform(angle, radius)
  // Hémisphère DROIT : le rayon sortant va vers `+x`, le texte s'écrit donc en `start`. Hémisphère
  // GAUCHE : le texte serait tête-en-bas, on le retourne de 180° — `+x` pointe alors vers le
  // CENTRE, et c'est `end` qui fait courir le mot vers l'extérieur. Deux écritures du même sens.
  const rightHemisphere = angle < Math.PI
  const anchor: 'start' | 'end' = rightHemisphere ? 'start' : 'end'
  return {
    x,
    y,
    rotateDeg: rightHemisphere ? rotateDeg : rotateDeg + 180,
    anchor,
    dx: anchor === 'start' ? gap : -gap,
  }
}

/**
 * Projette une hiérarchie en **couronne arborescente déterministe** : `d3.tree()` en polaire
 * (`size([2π, radius])`), fratrie triée, aplatie en pré-ordre DFS.
 *
 * Trois points qui ne sont pas des détails :
 *
 * 1. **Le TRI est celui de `buildPartition`** — valeur décroissante, tie-break `localeCompare('fr')`
 *    — pour que l'ordre des branches soit le MÊME que dans l'Empilement, le Rayonnement et la
 *    Mosaïque. Deux ordres de fratrie sur la même page, c'est deux arbres différents pour le
 *    lecteur. C'est aussi ce qui rend le golden stable.
 * 2. **`.sum()` sur les FEUILLES seules** (`children ? 0 : value`) — les valeurs internes seraient
 *    double-comptées. ⚠️ Vrai **aussi sur un arbre élagué** : une classe montée en feuille de la
 *    vue porte déjà son agrégat complet (`computeAggregates`), donc le tri d'un squelette
 *    Règne→Classe reste celui de l'arbre entier. C'est ce qui fait qu'un dépliage ne **réordonne**
 *    pas la couronne sous les yeux.
 * 3. **La séparation `(a.parent === b.parent ? 1 : 2) / a.depth`** vient du notebook : elle écarte
 *    davantage les cousins que les frères, et **divise par la profondeur** parce que le périmètre
 *    disponible croît avec le rayon. `Math.max(a.depth, 1)` est une garde de division, pas un
 *    réglage : d3 n'appelle `separation` qu'entre nœuds de `depth ≥ 1`, mais un appelant direct
 *    (test, futur portage) ne le sait pas.
 *
 * `root` nul ou `radius ≤ 0` (viewport non mesuré) → `{nodes: [], links: []}` — jamais un throw,
 * jamais un `NaN` qui fuiterait dans un attribut SVG.
 */
export function radialTreeLayout<D extends RadialTreeDatum>(
  root: D | null,
  radius: number
): RadialTreeLayoutResult<D> {
  if (!root || !(radius > 0)) return { nodes: [], links: [], pasAnneau: 0 }

  const h = hierarchy<D>(root, (d) => d.children as D[] | undefined)
    .sum(valeurPropre)
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || a.data.name.localeCompare(b.data.name, 'fr'))

  const laid = d3tree<D>()
    .size([TAU, radius])
    .separation((a, b) => (a.parent === b.parent ? 1 : 2) / Math.max(a.depth, 1))(h)

  const nodes: RadialTreeNode<D>[] = []
  const links: RadialTreeLink<D>[] = []

  // Pré-ordre DFS manuel sur les enfants DÉJÀ triés par d3 — `laid.descendants()`/`.links()` ne
  // garantissent pas cet ordre, et l'ordre de la liste EST la clé du golden (et de la stabilité des
  // clés React).
  const visit = (n: HierarchyPointNode<D>, parent: RadialTreeNode<D> | null) => {
    const angle = n.x
    const r = n.y
    const { x, y } = radialPoint(angle, r)
    const self: RadialTreeNode<D> = {
      data: n.data,
      angle,
      radius: r,
      x,
      y,
      depth: n.depth,
      isLeaf: !n.children || n.children.length === 0,
      angleGap: Infinity, // renseigné après la traversée (il faut TOUTES les positions)
    }
    nodes.push(self)
    if (parent) {
      links.push({
        source: parent,
        target: self,
        path: linkRadialPath(parent.angle, parent.radius, self.angle, self.radius),
      })
    }
    n.children?.forEach((c) => visit(c, self))
  }
  visit(laid, null)
  annoterEcartsAngulaires(nodes)

  // Même règle que d3 (`ky = dy / (bottom.depth || 1)`), relue sur la vue posée plutôt que recopiée.
  const profondeurMax = nodes.reduce((m, n) => Math.max(m, n.depth), 0)
  return { nodes, links, pasAnneau: profondeurMax > 0 ? radius / profondeurMax : 0 }
}

/**
 * Renseigne `angleGap` : pour chaque profondeur, on trie les nœuds par angle et on prend, pour
 * chacun, la plus petite distance à son voisin immédiat.
 *
 * ⚠️ **Par PROFONDEUR, pas globalement.** Deux nœuds de profondeurs différentes vivent sur des
 * anneaux différents : leurs labels ne se disputent pas la même place, même à angle identique. Un
 * calcul global écraserait les gaps et masquerait des labels parfaitement lisibles.
 *
 * ⚠️ **Le cercle se referme** : le dernier et le premier d'une profondeur sont voisins. Ignorer
 * l'enroulement donnerait à ces deux-là un `Infinity` imméritté — et ce sont justement ceux du haut
 * du dessin, les plus regardés.
 */
function annoterEcartsAngulaires<D>(nodes: RadialTreeNode<D>[]): void {
  const parProfondeur = new Map<number, RadialTreeNode<D>[]>()
  for (const n of nodes) {
    const bucket = parProfondeur.get(n.depth)
    if (bucket) bucket.push(n)
    else parProfondeur.set(n.depth, [n])
  }
  for (const bucket of parProfondeur.values()) {
    if (bucket.length < 2) continue // seul à sa profondeur : aucune contrainte de voisinage
    const tries = [...bucket].sort((a, b) => a.angle - b.angle)
    for (let i = 0; i < tries.length; i++) {
      const prec = tries[(i - 1 + tries.length) % tries.length]
      const suiv = tries[(i + 1) % tries.length]
      // Distance circulaire : un écart de −0,1 rad et un de 2π−0,1 sont le MÊME écart.
      const dPrec = Math.abs(((tries[i].angle - prec.angle) % TAU + TAU) % TAU)
      const dSuiv = Math.abs(((suiv.angle - tries[i].angle) % TAU + TAU) % TAU)
      tries[i].angleGap = Math.min(dPrec || TAU, dSuiv || TAU)
    }
  }
}
