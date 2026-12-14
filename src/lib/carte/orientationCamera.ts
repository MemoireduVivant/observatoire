// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-orientation-nord-inclinaison (D3) : quand la caméra est-elle « tournée » ou
 * « inclinée » ? Lu par `ControleOrientation` (flèche du nord, bouton « Remettre à plat ») et par
 * `useMapPitched` (mention « Vue inclinée » de la légende). Un seul module, pour que le bouton et
 * la mention apparaissent et disparaissent ensemble : une légende qui dit « inclinée » sans
 * bouton pour corriger, ou l'inverse, se contredit.
 *
 * ## Le seuil
 *
 * Sous 1°, personne ne voit que la carte a bougé : un pincement à deux doigts la fait souvent
 * tourner de 0,2°, un redressement à la main la laisse à 0,3°. On n'affiche donc rien.
 *
 * ## Le rythme
 *
 * Un seuil, deux moments de décision (ce n'est pas une hystérésis à deux seuils) :
 * - **apparition** à tout moment, pendant le geste : l'aiguille du nord doit tourner avec la
 *   carte, sinon elle ne sert à rien au moment où on la regarde ;
 * - **disparition** au relâchement seulement (`moveend`) : pas de clignotement quand le geste
 *   frôle le seuil.
 *
 * ⚠️ Ne pas recoder l'aimantation au nord : MapLibre ramène la carte au nord en fin de geste si
 * `|bearing| < bearingSnap` (7° par défaut), souris, tactile et clavier confondus. À l'arrêt, la
 * flèche ne se voit donc que pour un écart de 7° ou plus, et c'est voulu.
 */

/** En degrés. Au-delà (strictement), la caméra est tournée ou inclinée. */
export const SEUIL_CAMERA_DEG = 1

/**
 * Distance angulaire au nord, dans [0, 180]. MapLibre renvoie un bearing dans (-180, 180], mais
 * on normalise quand même : 359,9° et -0,1° sont à la même distance du nord.
 */
export function ecartAuNord(bearing: number): number {
  const signe = (((bearing % 360) + 540) % 360) - 180
  return Math.abs(signe) + 0 // `+ 0` : jamais -0
}

export function estTournee(bearing: number): boolean {
  return ecartAuNord(bearing) > SEUIL_CAMERA_DEG
}

export function estInclinee(pitch: number): boolean {
  return pitch > SEUIL_CAMERA_DEG
}

/**
 * Le rythme de D3. `courant` : l'état affiché ; `predicat` : ce que dit la caméra maintenant ;
 * `finDeGeste` : l'événement est un `moveend` (ou le semis, où il n'y a pas de geste en cours).
 */
export function prochainEtat(courant: boolean, predicat: boolean, finDeGeste: boolean): boolean {
  if (predicat) return true
  return finDeGeste ? false : courant
}
