// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Quelle forme prend un chargement d'une taille donnée (story `backlog-chargement-orbes`, D4). La
 * SEULE décision de taille : `<Spinner>` la lit, aucun appelant ne choisit son dessin.
 *
 * ⛔ `thinking-orbs` ne dessine qu'en 20, 32 et 64 (`PRESETS[mode][size]`, sans repli) : toute autre
 * valeur passée en `size` plante le rendu. Les autres tailles sont une mise à l'échelle CSS du
 * dessin (`style`, que la librairie applique après le sien). Garde : `chargement.test.ts` résout
 * chaque sortie avec la vraie librairie.
 */
import { TAILLE_ORBE_FICHE, type StyleChargement } from './etatsOrbe'
import type { SurfaceChargement } from './teinteSurface'

/** Les tailles des chargements du site, en pixels CSS : celles de `TAILLES_SPINNER`. */
export const TAILLES_CHARGEMENT = [32, 40, 48, 64, 80] as const
export type TailleChargement = (typeof TAILLES_CHARGEMENT)[number]

/** Les dessins réglés à la main par la librairie (32 est interpolé entre 20 et 64). */
export const DESSINS_ORBE = [20, 32, 64] as const
export type DessinOrbe = (typeof DESSINS_ORBE)[number]

/**
 * Verdict T0 : l'orbe à toutes les tailles. Le dessin natif quand la taille
 * en a un ; sinon le natif immédiatement supérieur, réduit : le canvas dessine à la densité de
 * l'écran (plafonnée à 2 par la librairie), un dessin réduit reste net, un dessin agrandi
 * s'adoucit. Au-delà de 64, le dessin 64 agrandi (aucun dessin plus grand).
 */
const DESSIN_PAR_TAILLE = {
  32: 32,
  40: 64,
  48: 64,
  64: 64,
  80: 64,
} as const satisfies Record<TailleChargement, DessinOrbe>

export type FormeChargement =
  | { forme: 'roue' }
  | { forme: 'orbe'; dessin: DessinOrbe; affichage: number }

export function formeDuChargement(
  taille: TailleChargement,
  reglage: { style: StyleChargement; tailleOrbeFiche?: number },
  surface?: SurfaceChargement,
): FormeChargement {
  if (reglage.style !== 'orbe') return { forme: 'roue' }
  // Écran d'attente des fiches : l'orbe à la taille réglée par l'admin (160 par défaut, le double
  // de la roue), dessin de la taille de la roue (64) agrandi, aucun dessin plus grand n'existe. Les
  // autres surfaces reprennent la taille de leur roue. La roue, elle, ne change pas (AC1).
  const affichage = surface === 'fiche' ? (reglage.tailleOrbeFiche ?? TAILLE_ORBE_FICHE.defaut) : taille
  return { forme: 'orbe', dessin: DESSIN_PAR_TAILLE[taille], affichage }
}
