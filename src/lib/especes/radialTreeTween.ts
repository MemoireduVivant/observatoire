// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T9 / AC-R14) — **interpolation d'un dépliage de la Couronne, en ANGLES.**
 * Module PUR : aucun React, aucun DOM, aucun `requestAnimationFrame` — il rend un état intermédiaire
 * pour un `t ∈ [0,1]`, le composant s'occupe du temps.
 *
 * ⚠️⚠️ **CE N'EST PAS DU POLISH, et c'est la raison d'être de l'AC.** `computeFitWhole` recalcule le
 * cadrage à chaque changement de vue : sans transition, le viewport **saute** au clic et
 * l'interaction est cassée — l'utilisateur perd le fil de ce qu'il vient d'ouvrir.
 *
 * ⚠️⚠️ **On interpole `(angle, rayon)`, JAMAIS `(x, y)`.** Une interpolation cartésienne fait passer
 * les nœuds **par la corde** : un nœud qui glisse de 9 h à 3 h traverse le CENTRE du dessin en
 * diagonale, au lieu de longer sa couronne. À 900 nœuds, c'est une implosion suivie d'une explosion —
 * exactement l'effet que la story cherche à éviter en choisissant un layout déterministe.
 *
 * ⚠️ **L'angle s'interpole par le PLUS COURT ARC.** Sans ça, un nœud passant de 350° à 10° ferait
 * 340° à l'envers (presque un tour complet) pendant que ses voisins font 20°.
 */

const TAU = Math.PI * 2

/** État minimal d'un nœud pour l'interpolation — keyé par son identité STABLE (le chemin). */
export interface TweenNode {
  id: string
  angle: number
  radius: number
}

/**
 * Interpole l'angle par le plus court arc. `t = 0` rend `a`, `t = 1` rend `b`.
 *
 * Le résultat est **normalisé dans `[0, 2π)`** : un angle négatif ou > 2π traverserait la convention
 * partagée avec `arcPath` (0 = 12 h, horaire) et ferait diverger la géométrie du reste de la page.
 */
export function lerpAngle(a: number, b: number, t: number): number {
  let delta = (b - a) % TAU
  // Ramène l'écart dans [-π, π] : au-delà, l'autre sens est plus court.
  if (delta > Math.PI) delta -= TAU
  if (delta < -Math.PI) delta += TAU
  return ((a + delta * t) % TAU + TAU) % TAU
}

/**
 * Amortissement `easeOutCubic` — départ franc, arrivée douce. Le dépliage doit se sentir **répondu
 * immédiatement** (le clic est une promesse tenue tout de suite) puis se poser sans rebond.
 */
export function easeOutCubic(t: number): number {
  const x = Math.min(Math.max(t, 0), 1)
  return 1 - Math.pow(1 - x, 3)
}

/**
 * État intermédiaire d'un dépliage. Chaque nœud de `vers` est interpolé **depuis sa position
 * d'origine s'il existait déjà**, sinon depuis celle de son plus proche ANCÊTRE encore présent.
 *
 * ⭐ **C'est là que l'identité stable par CHEMIN (D9) paie.** Un nœud apparu au dépliage n'a pas de
 * position d'avant ; le faire naître au centre le ferait traverser tout le dessin. Le faire naître
 * **sur son parent** donne le geste juste : la branche pousse depuis là où l'utilisateur a cliqué.
 * Avec l'identité à compteur DFS de la Galaxie, cet appariement serait impossible — le même taxon
 * changerait d'id entre les deux états.
 *
 * `t ≥ 1` (ou `depuis` vide) rend `vers` tel quel : aucune allocation inutile en régime permanent.
 */
export function tweenRadial(
  depuis: readonly TweenNode[],
  vers: readonly TweenNode[],
  t: number
): TweenNode[] {
  if (t >= 1 || depuis.length === 0) return vers as TweenNode[]
  const e = easeOutCubic(t)
  const avant = new Map(depuis.map((n) => [n.id, n]))

  return vers.map((n) => {
    // Origine : le nœud lui-même s'il existait, sinon son ancêtre le plus proche encore à l'écran.
    let source = avant.get(n.id)
    if (!source) {
      let chemin = n.id
      while (!source && chemin.includes('/')) {
        chemin = chemin.slice(0, chemin.lastIndexOf('/'))
        source = avant.get(chemin)
      }
    }
    // Aucun ancêtre retrouvé (premier rendu, ou racine) ⇒ le nœud est déjà à sa place : pas
    // d'animation inventée. Faire naître un orphelin au centre serait un mouvement que rien ne
    // motive.
    if (!source) return n
    return {
      id: n.id,
      angle: lerpAngle(source.angle, n.angle, e),
      radius: source.radius + (n.radius - source.radius) * e,
    }
  })
}
