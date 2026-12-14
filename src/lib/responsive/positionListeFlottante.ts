// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-6 : **où s'ouvre une liste flottante, calculé UNE fois.**
 *
 * Quatre composants portalisent leur liste de suggestions sur `document.body` en
 * `position: fixed` (`CustomSelect`, `SpeciesAutocomplete`, `RechercheTaxonUnifiee`,
 * `ChoroplethTaxoSearch`). Ils recopiaient chacun le même calcul, mesuré sur
 * `window.innerHeight`, et c'était faux dès qu'un clavier virtuel s'ouvrait.
 *
 * ## ⚠️ La partie VISIBLE, pas la fenêtre
 *
 * Sur iOS (et sur Chrome Android par défaut), le clavier virtuel ne réduit pas le viewport de
 * mise en page, celui où se place un `position: fixed` et que mesure `getBoundingClientRect` :
 * il réduit le **viewport visuel** (`visualViewport.height`) et peut le décaler
 * (`visualViewport.offsetTop`). `innerHeight` ignore le clavier, une liste calculée dessus se
 * peignait dessous (capture « Per » du PDF smartphone). La `VueVisible` est donc la partie que
 * le visiteur voit, exprimée dans les coordonnées du viewport de mise en page.
 *
 * Zoom par pincement : le calcul reste en coordonnées de mise en page, donc juste ; aucune
 * compensation d'échelle, la liste grossit avec la page (D5).
 *
 * ## Une seule règle de repli : « le haut fait MIEUX que le bas » (D2)
 *
 * Et non « le haut suffit ». Avec cette ancienne règle, un champ à mi-hauteur d'un viewport
 * court tombait entre les deux : ouverture vers le bas, hauteur non bornée, dernières options
 * sous le pli et inatteignables, un `position: fixed` ne se rattrapant par aucun défilement.
 * La hauteur est bornée à la place visible du côté choisi, avec un plancher de lisibilité.
 *
 * ## ⛔ Vers le haut par `top` + `translateY(-100%)`, jamais par `bottom` (D3)
 *
 * `bottom` d'un `position: fixed` se mesure depuis le bas du viewport de mise en page. Clavier
 * ouvert, ce bas est SOUS le clavier : `innerHeight - top` plaçait la liste contre un bord que
 * le visiteur ne voit pas. Une seule référence (le haut du viewport de mise en page) pour les
 * deux sens supprime cette classe d'erreur, `vh` compris.
 */
import type { CSSProperties } from 'react'

/** La partie visible de l'écran, dans les coordonnées de `getBoundingClientRect`. */
export interface VueVisible {
  haut: number
  bas: number
  gauche: number
  droite: number
}

/** L'ancre : le rectangle du champ (seuls les quatre bords servent). */
export type Ancre = Pick<DOMRect, 'top' | 'bottom' | 'left' | 'width'>

export interface OptionsPosition {
  /** Hauteur que la liste prend quand la place ne manque pas ; sert aussi à décider du sens. */
  hauteurMax: number
  /** Largeur minimale de la liste, bornée à la place à droite. Absente : la largeur du champ. */
  largeurMin?: number
}

export interface PositionListe {
  /** Le bord d'ancrage : le haut de la liste vers le bas, son BAS vers le haut (translateY). */
  top: number
  left: number
  width: number
  /** Hauteur bornée à `hauteurMax` et à la place visible du côté choisi. */
  maxHeight: number
  /**
   * La place visible du côté choisi, sans le plafond `hauteurMax` (même plancher). Pour une liste
   * dont la hauteur ne se résume pas à sa partie qui défile (`SpeciesAutocomplete` : champ, liste
   * et pastilles) : elle borne la boîte entière sans la réduire quand la place ne manque pas.
   */
  place: number
  versLeHaut: boolean
}

/** Plancher de lisibilité : mieux vaut une lucarne qui défile qu'une liste écrasée à 0. */
export const MIN_DROPDOWN_H = 120
/** Écart champ ⇄ liste. Une constante : la décision de sens et la position l'utilisent toutes deux. */
export const GAP = 4
/** Marge gardée au bord droit quand la liste est plus large que son champ. */
export const MARGE_DROITE = 16

/** Position d'une liste avant toute mesure (premier rendu, liste fermée). */
export function positionInitiale(hauteurMax: number): PositionListe {
  return { top: 0, left: 0, width: 0, maxHeight: hauteurMax, place: hauteurMax, versLeHaut: false }
}

export function calculerPositionListe(ancre: Ancre, vue: VueVisible, options: OptionsPosition): PositionListe {
  const { hauteurMax, largeurMin } = options
  const placeDessous = vue.bas - ancre.bottom - GAP
  const placeDessus = ancre.top - vue.haut - GAP
  const versLeHaut = placeDessous < hauteurMax && placeDessus > placeDessous
  const dispo = (versLeHaut ? placeDessus : placeDessous) - GAP
  const width =
    largeurMin === undefined
      ? ancre.width
      : Math.max(ancre.width, Math.min(Math.max(ancre.width, largeurMin), vue.droite - ancre.left - MARGE_DROITE))
  return {
    top: versLeHaut ? ancre.top - GAP : ancre.bottom + GAP,
    left: ancre.left,
    width,
    maxHeight: Math.max(MIN_DROPDOWN_H, Math.min(hauteurMax, dispo)),
    place: Math.max(MIN_DROPDOWN_H, dispo),
    versLeHaut,
  }
}

/**
 * Le placement de la boîte portalisée. Vers le bas, aucun `transform` (la position d'avant la
 * story, au pixel près, R-2) ; vers le haut, la boîte remonte de sa propre hauteur depuis `top`.
 */
export function styleDePosition(p: PositionListe): CSSProperties {
  return {
    position: 'fixed',
    top: p.top,
    left: p.left,
    width: p.width,
    ...(p.versLeHaut ? { transform: 'translateY(-100%)' } : {}),
  }
}

/** Deux positions égales champ à champ (la garde qui évite un rendu par événement de défilement). */
export function memePosition(a: PositionListe, b: PositionListe): boolean {
  return (
    a.top === b.top && a.left === b.left && a.width === b.width &&
    a.maxHeight === b.maxHeight && a.place === b.place && a.versLeHaut === b.versLeHaut
  )
}
