// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * « Ce relâché ferme-t-il le calque ? » (story backlog-smartphone-8, P7-4), prédicat PUR.
 *
 * Le calque d'une stat est NON MODAL et sans voile : rien ne le ferme « au clic dehors ». Il se
 * ferme par son X, Échap, le bouton qui l'a ouvert, ou un **toucher bref dans une AUTRE stat**.
 * Toucher le fond de page, toucher la même stat ou faire défiler la page le laisse ouvert.
 *
 * ⛔ Le toucher dans l'autre stat n'est jamais annulé (`preventDefault`) : s'il tombe sur un
 * bouton, son action s'exécute. Fermer ET avaler le geste obligerait à toucher deux fois.
 */

/** Au-delà de ce déplacement entre `pointerdown` et `pointerup`, le geste est un défilement. */
export const SEUIL_DEFILEMENT_PX = 8

/** Marqueur de la racine d'une stat qui héberge un calque (`StatCalqueHote`). */
export const ATTR_HOTE_CALQUE = 'data-stat-calque-hote'
export const SELECTEUR_HOTE_CALQUE = `[${ATTR_HOTE_CALQUE}]`

export interface RelacheCalque {
  depart: { x: number; y: number }
  arrivee: { x: number; y: number }
  /** Racine de stat sous le `pointerdown` (`null` : fond de page, en-tête, pied…). */
  hoteTouche: unknown
  /** Racine de la stat dont le calque est ouvert. */
  hotePropre: unknown
}

export function relacheFermeLeCalque({ depart, arrivee, hoteTouche, hotePropre }: RelacheCalque): boolean {
  const deplacement = Math.hypot(arrivee.x - depart.x, arrivee.y - depart.y)
  if (deplacement > SEUIL_DEFILEMENT_PX) return false
  if (hoteTouche === null || hoteTouche === undefined) return false
  return hoteTouche !== hotePropre
}
