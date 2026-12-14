// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T8), réécrit par `backlog-especes-vue-derivee-du-filtre-2` (C1, C2) : **la
 * profondeur de la vue ZOOMÉE de la Couronne.** Module PUR : aucun React, aucun DOM, aucun `pool`.
 * Le budget est calculé **dans le layout**, jamais en comptant des nœuds peints (AC-R1) : un budget
 * mesuré au DOM arriverait toujours trop tard (après le montage, après le reflow).
 *
 * ⭐ **LA RÈGLE EST CARDINALE, JAMAIS NOMINALE** (D10 de 26-11, conservée). *« Une vue ne monte
 * jamais plus que le budget ; au-delà, on s'arrête au rang suivant et on le dit. »*
 *
 * ⛔ **Aucun nom de taxon dans ce fichier** — ni `Insecta`, ni `Coleoptera`, ni `Animalia`. AC-R3 le
 * prouve par grep. La raison n'est pas la propreté : *d'autres instances ont d'autres formes d'arbre*.
 * Un seuil calé sur un nom de taxon marcherait sur une base et échouerait **en silence** ailleurs.
 * Les nombres vivent dans la FIXTURE (`__tests__/fixtures/catalogueShape.ts`) ; ici il n'y a que la
 * règle.
 *
 * ⛔⛔ **L'OPTION B D'ADR-26-15 EST ABROGÉE (2026-09-29), ne pas la « restaurer » en relisant l'ADR.**
 * Elle gardait, autour de la branche ouverte, un squelette Règne→Classe de tout le reste de
 * l'arbre, pour déplier « sans jamais crever le budget ». Deux faits l'ont rendue sans objet :
 *  1. les feuilles de `buildTaxoTree` sont les FAMILLES (aucun nœud d'espèce n'existe à
 *     l'exécution), et au réglage par défaut du tenant (`'famille'`) la vue de repos monte DÉJÀ
 *     toutes les familles. Déplier n'ajoutait donc rien à l'écran : l'option B y RETIRAIT le reste
 *     de l'arbre, et c'était tout son effet. Le budget n'était jamais atteint en production
 *     (Insecta 512 nœuds montés, Animalia 1 004, squelette compris) ;
 *  2. la Couronne rejoint l'Empilement et le Rayonnement (story 1) : le double clic SÉLECTIONNE et
 *     RE-ROOTE. Le sous-arbre est dessiné seul, sur les 360°, c'est ce qui rend la place aux noms.
 * Ses deux alternatives (repli total, tassement angulaire) avaient été rejetées par leurs propres
 * auteurs ; aucun mode hybride ne les remplace.
 *
 * ⭐ **Ce que vit l'utilisateur** (26-11, toujours vrai) : *« il ne rencontre jamais une
 * exception, il rencontre une résistance proportionnelle à l'abondance. »* On creuse en changeant
 * de racine : un nœud tronqué garde son anneau `hasHiddenChildren`, et un double clic dessus
 * re-roote plus profond.
 */
import type { TaxonDatum } from './buildTaxoTree'
import { estMonteSousRacine, trouverParChemin, type RadialViewSpec } from './radialTreeAdapter'
import { MAX_MOUNTED_NODES } from './radialTreeDepth'
import { isDrillableNode } from './partitionLayout'

export { MAX_MOUNTED_NODES }

/** Rang le plus profond de la hiérarchie (`6` = Espèce). Borne dure de la vue zoomée. */
export const MAX_LEVEL = 6

/** Ce qu'un double clic sur un nœud produirait, calculé AVANT le clic pour l'affordance (AC13). */
export interface VueZoomeeOutcome {
  /** La racine de vue à monter. `null` si le chemin ne résout pas ou si le nœud n'a aucun enfant
   *  (l'appelant retombe alors sur la vue globale : jamais d'écran vide). */
  racine: RadialViewSpec['racine']
  /** Rang le plus profond monté sous la racine. */
  level: number
  /** Nombre total de nœuds montés, **racine comprise**. */
  mounted: number
  /** `true` si le sous-arbre ENTIER tient dans le budget. */
  complet: boolean
}

/**
 * ⭐ **Le geste central : centrer la Couronne sur un taxon sans jamais crever le budget** (C2).
 *
 * `montes = 1 (la racine) + descendants du sous-arbre jusqu'au rang L` :
 *  - si le sous-arbre entier tient dans le budget ⇒ tout est monté (jusqu'aux feuilles) ;
 *  - sinon ⇒ le **rang suivant seulement**, même s'il crève le budget à lui seul.
 *
 * ⚠️⚠️ **La décision est BINAIRE, et la troncature est par RANG COMPLET.** Une descente progressive
 * « tant que ça tient » ouvrirait au nœud résistant ses ordres ET ses familles et s'arrêterait
 * ailleurs : une vue à géométrie variable dont personne ne peut prédire la profondeur. Une frange
 * partielle (« les N premiers ») serait pire, un mensonge par omission sans signal.
 *
 * ⚠️ **Plancher : les enfants directs sont TOUJOURS montés** (AC-R3), même s'ils crèvent seuls le
 * budget. C'est le seul dépassement, et il est délibéré : l'alternative serait un double clic qui
 * ne fait **rien**. Le dépassement reste borné par la largeur d'un rang et il est signalé avant le
 * clic (`complet === false`, `seraTronque`).
 *
 * ⛔ La profondeur TENANT (`representations_config.radial.default_depth`) ne s'applique PAS ici :
 * elle gouverne l'atterrissage (vue globale) et lui seul.
 *
 * ⚠️ **Le budget compte des NŒUDS MONTÉS**, pas `nodes + links` (écart assumé avec la lettre
 * d'AC-R1, argumenté à `MAX_MOUNTED_NODES`).
 */
export function vueZoomee(
  root: TaxonDatum | null,
  chemin: string | null,
  budget: number = MAX_MOUNTED_NODES
): VueZoomeeOutcome {
  const vide: VueZoomeeOutcome = { racine: null, level: 0, mounted: 0, complet: false }
  if (!root || !chemin) return vide

  const cible = trouverParChemin(root, chemin)
  // Chemin périmé (taxon disparu au refresh de VM TaxRef, segment mal orthographié) ⇒ repli
  // silencieux : l'appelant garde la vue globale. Jamais d'erreur, jamais d'écran vide.
  if (!cible) return vide
  // Un nœud SANS descendance ne devient jamais racine : son dessin serait un point seul.
  if (!cible.node.children?.length) return vide

  const taille = compterSousArbre(cible.node)
  const complet = !seraTronque(taille, budget)
  const level = complet ? MAX_LEVEL : Math.min(cible.level + 1, MAX_LEVEL)

  return {
    racine: { path: chemin, level },
    level,
    mounted: 1 + compterMontes(cible.node, cible.depth, level),
    complet,
  }
}

/** Descendants d'un nœud dans le catalogue complet (hors soi). */
function compterSousArbre(n: TaxonDatum): number {
  let total = 0
  n.children?.forEach((c) => {
    total += 1 + compterSousArbre(c)
  })
  return total
}

/** Descendants MONTÉS sous une racine de vue, par le même prédicat que `buildRadialTree`. */
function compterMontes(racine: TaxonDatum, depthRacine: number, racineLevel: number): number {
  const visiter = (n: TaxonDatum, depth: number, estRacine: boolean): number => {
    let total = 0
    n.children?.forEach((c) => {
      const childLevel = c.level ?? depth + 1
      if (estMonteSousRacine(childLevel, estRacine, racineLevel)) total += 1 + visiter(c, depth + 1, false)
    })
    return total
  }
  return visiter(racine, depthRacine, true)
}

/**
 * ⭐ **L'affordance d'AC13, calculée AVANT le clic** : `true` si un double clic sur ce nœud ne le
 * montera **pas entièrement**. Le tooltip et l'anneau épais le disent au lieu de laisser le visiteur
 * découvrir la résistance en la subissant.
 *
 * ⭐⭐ **C'est la fonction qui DÉCIDE** (`vueZoomee` l'appelle) : promesse et comportement ne peuvent
 * pas diverger (leçon code-review 26-11, où deux formules jumelles se contredisaient aux bornes).
 * Sans squelette, le coût d'une vue zoomée n'a plus que deux termes : la racine et sa descendance.
 */
export function seraTronque(subtreeSize: number, budget: number = MAX_MOUNTED_NODES): boolean {
  return 1 + subtreeSize > budget
}

/**
 * Un nœud de la Couronne est-il FORABLE (son double clic re-roote-t-il la vue) ? Pur. **Prédicat
 * unique**, lu par le gate du double clic (`RadialTreeChart`), par le curseur et par la ligne de
 * geste du tooltip (`RadialTreeRepresentation`) : promesse et comportement ne peuvent pas diverger.
 *
 *  - `isDrillableNode` (le prédicat de l'Empilement et du Rayonnement) : ni « Inconnu », ni une
 *    famille (D2 : une famille ne devient jamais racine) ;
 *  - une coordonnée (une espèce n'en a pas) et une descendance (un nœud sans enfant ferait un
 *    dessin réduit à un point) ;
 *  - jamais la racine de la vue elle-même : elle est déjà au centre.
 */
export function estForableCouronne(
  d: { isUnknown: boolean; level: number; coord: unknown; subtreeSize: number },
  estRacineDeVue: boolean
): boolean {
  return !estRacineDeVue && d.coord !== null && d.subtreeSize > 0 && isDrillableNode(d)
}
