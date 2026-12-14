// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-13 (AC-5) — **anti-collision RÉELLE des labels de la Couronne.** Module pur : aucun
 * React, aucun DOM, `Math` seul.
 *
 * ⭐⭐ **Pourquoi cette surface, et elle seule.** Sur la Mosaïque et l'Empilement, les carreaux
 * PAVENT le plan : ne pas déborder de sa case *implique* ne pas chevaucher son voisin, et la garde
 * géométrique suffit donc à tout. Sur la Couronne, les labels sont posés sur des points DISCRETS
 * dans du vide — l'implication est **fausse**. `fitRadialLabel` borne UNE boîte ; il ne dit rien du
 * chevauchement ENTRE boîtes.
 *
 * ⭐ **Mesuré, pas supposé** (2026-07-30, fixture de ~1 045 nœuds) : le retrait du LOD par rang
 * (26-13) laissait 4 chevauchements sur la vue de repos — **préexistants**, le jeu de 27 labels y
 * étant identique avant et après — et 20 sur une branche dépliée jusqu'aux Ordres, ceux-là bien
 * causés par le retrait (les Ordres, à `depth 4`, étaient masqués par le gate). D7 avait nommé ce
 * risque asymétrique ; la mesure l'a confirmé, et c'est elle qui a déclenché ce module.
 *
 * ⚠️ **Zéro paramètre, comme le reste de 26-13.** Aucun seuil, aucune tolérance, aucune marge
 * réglable : la règle est « deux rectangles orientés ne s'intersectent pas », et le seul choix est
 * l'ORDRE DE PRIORITÉ (ci-dessous), qui est structurel.
 *
 * ⛔ **Ce n'est PAS un retour du LOD par rang.** La priorité utilise la profondeur pour ORDONNER
 * les candidats, jamais pour en refuser un : un nœud profond isolé dans du vide s'écrit. La
 * différence est testable — et testée.
 */

import { CHAR_RATIO } from './labelFit'

/** Rectangle orienté, décrit par ses 4 coins dans le repère du groupe (centre de la couronne). */
export type BoiteOrientee = ReadonlyArray<readonly [number, number]>

export interface CandidatLabel {
  /** Origine du label (position du nœud), repère centre-couronne. */
  x: number
  y: number
  /** Rotation appliquée au texte, en degrés — celle EFFECTIVEMENT rendue (flip compris). */
  rotateDeg: number
  /** Décalage le long de l'axe d'écriture, déjà signé (flip compris). */
  dx: number
  /** Ancrage EFFECTIF (flip compris). */
  anchor: 'start' | 'end' | 'middle'
  /** Largeur du texte en unités SVG (`nbCaractères × fontSize × CHAR_RATIO`). */
  largeur: number
  /** Hauteur du texte en unités SVG (= `fontSize`). */
  hauteur: number
  /** Profondeur DANS LA VUE — sert à l'ordre de priorité, jamais à refuser. */
  depth: number
  /**
   * Chemin taxonomique complet (`RadialDatum.id`, ex. `Animalia/Arthropoda/Insecta`) — la relation
   * d'ascendance s'y lit comme un préfixe. Voir `PERIMETRE` dans le doc de `rejeterCollisions`.
   */
  cheminId: string
}

/** `a` est-il un ancêtre STRICT de `b` (ou l'inverse) ? Lecture par préfixe de chemin. */
function apparentes(a: string, b: string): boolean {
  return a !== '' && b !== '' && (b.startsWith(a + '/') || a.startsWith(b + '/'))
}

/**
 * Boîte d'un label, dans le repère du groupe.
 *
 * Le composant pose `translate(x,y) rotate(deg)` : dans le repère local, le texte court le long de
 * l'axe X, centré verticalement (`dy = 0.31em`, la ligne médiane des capitales). On construit donc
 * la boîte localement puis on la ramène par la même transformation.
 */
export function boiteLabel(c: CandidatLabel): BoiteOrientee {
  const x0 = c.anchor === 'end' ? c.dx - c.largeur : c.anchor === 'middle' ? c.dx - c.largeur / 2 : c.dx
  const rad = (c.rotateDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const coins: Array<readonly [number, number]> = [
    [x0, -c.hauteur / 2],
    [x0 + c.largeur, -c.hauteur / 2],
    [x0 + c.largeur, c.hauteur / 2],
    [x0, c.hauteur / 2],
  ]
  return coins.map(([x, y]) => [c.x + x * cos - y * sin, c.y + x * sin + y * cos] as const)
}

/**
 * Intersection de deux rectangles ORIENTÉS — théorème des axes séparateurs (SAT).
 *
 * ⚠️ **Une comparaison de boîtes alignées aux axes (AABB) donnerait des faux positifs massifs** :
 * un label à 45° a une AABB bien plus large que lui, et deux voisins radiaux « s'intersecteraient »
 * sans jamais se toucher — on rejetterait des noms parfaitement lisibles. La question posée est le
 * chevauchement RÉEL, elle demande donc la géométrie réelle.
 */
export function seChevauchent(a: BoiteOrientee, b: BoiteOrientee): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i]
      const [x2, y2] = poly[(i + 1) % poly.length]
      const nx = -(y2 - y1)
      const ny = x2 - x1
      const proj = (p: BoiteOrientee) => p.map(([x, y]) => x * nx + y * ny)
      const pa = proj(a)
      const pb = proj(b)
      if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false
    }
  }
  return true
}

/**
 * Rejette gloutonnement les labels dont la boîte intersecte une boîte DÉJÀ POSÉE.
 *
 * @param candidats un par nœud, dans l'ordre DFS du layout ; `null` pour un nœud que la garde
 *   géométrique a déjà écarté (il ne concourt pas et ne bloque personne).
 * @returns le verdict, même longueur, même ordre.
 *
 * ⭐⭐ **L'ORDRE DE PRIORITÉ est `(profondeur croissante, puis largeur décroissante)`, et l'écart
 * avec D7 est délibéré.** D7 proposait « balayage par longueur décroissante » seul. Composé avec la
 * garde de parenté d'AC-7, ce critère se retourne contre lui-même : un nom long et profond évince
 * son parent plus court, puis la parenté fait tomber le long — **deux labels perdus au lieu d'un**,
 * et un trou dans la hiérarchie là où il y avait un nom. Servir les parents d'abord maximise le
 * nombre de noms conservés ET rend le résultat cohérent avec la règle qui s'applique juste après.
 * La longueur reste le tie-break à profondeur égale : entre deux frères, on garde celui qui porte
 * le plus d'information.
 *
 * ⚠️ **Déterministe à données égales** : l'ordre DFS départage les ex æquo (`indexOf` stable), donc
 * deux rendus de la même vue retiennent exactement les mêmes labels. Sans ça, un re-render de
 * survol pourrait faire clignoter des noms.
 *
 * ⭐⭐ **PÉRIMÈTRE — les paires APPARENTÉES (ancêtre ↔ descendant) sont EXEMPTÉES, et ce n'est pas
 * une commodité.** Trois faits mesurés le 2026-07-30 :
 *
 *  1. Un parent et son descendant partagent la même radiale ; leurs textes courent le long du même
 *     rayon, séparés par l'écart d'anneau (~65 px) que `LABEL_RUN` (84) dépasse. Le recouvrement y
 *     est donc **structurel et PRÉEXISTANT** — 4 paires sur la vue de repos, dont le jeu de labels
 *     est identique avant et après 26-13. Cette story ne l'a pas causé.
 *  2. Les rejeter déclenche une **cascade** : `Animaux` pose, `Arthropodes` (son enfant) est
 *     rejeté, et la garde de parenté fait tomber `Insectes` puis les 18 ordres. Mesuré sur une
 *     branche dépliée : **45 labels → 9**. Le remède serait bien pire que le mal.
 *  3. Ce que 26-13 a réellement introduit, ce sont les collisions entre **voisins angulaires sans
 *     lien** (`Blattes ∩ Malacostracés`, `Siphonaptères ∩ Arachnides`) — les Ordres, à `depth 4`,
 *     étaient masqués par le gate retiré. C'est **cela** que ce module doit fermer, et rien d'autre.
 *
 * ⭐ **Depuis `backlog-couronne-labels-2`, l'exemption est SANS OBJET GÉOMÉTRIQUE.** Le
 * recouvrement parent↔descendant a été fermé en amont, pas ici : la story 1 replie les chaînes
 * d'enfants uniques, la story 2 borne la course d'un libellé intérieur à l'espace entre son anneau
 * et le suivant (`pasAnneau − 2 × LABEL_GAP`). Deux boîtes apparentées ne peuvent plus se toucher ;
 * `suppressionLodRang2613.test.tsx` le vérifie sans exemption, à `scale ∈ {1, 2, 8}`.
 *
 * ⛔ **On la garde quand même**, pour ne jamais réarmer la cascade du fait 2 : si une course
 * redevenait trop longue, le test rougirait, au lieu de voir la parenté effacer une branche entière
 * en silence. La garde de la propriété est le test, pas le rejet.
 */
export function rejeterCollisions(candidats: ReadonlyArray<CandidatLabel | null>): boolean[] {
  const retenu: boolean[] = candidats.map((c) => c !== null)
  const ordre = candidats
    .map((c, i) => ({ c, i }))
    .filter((e): e is { c: CandidatLabel; i: number } => e.c !== null)
    .sort((a, b) => a.c.depth - b.c.depth || b.c.largeur - a.c.largeur || a.i - b.i)

  const posees: Array<{ boite: BoiteOrientee; cheminId: string }> = []
  for (const { c, i } of ordre) {
    const boite = boiteLabel(c)
    if (posees.some((p) => !apparentes(p.cheminId, c.cheminId) && seChevauchent(p.boite, boite))) {
      retenu[i] = false
      continue
    }
    posees.push({ boite, cheminId: c.cheminId })
  }
  return retenu
}

/** Largeur d'un texte en unités SVG, avec la métrique déterministe du projet. */
export function largeurTexteSvg(texte: string, fontSize: number): number {
  let n = 0
  for (const _ of texte.normalize('NFC')) n += 1
  return n * fontSize * CHAR_RATIO
}
