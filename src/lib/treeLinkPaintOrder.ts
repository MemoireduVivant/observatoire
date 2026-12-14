// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { ComputedLink } from '@nivo/tree'

/**
 * Story prep-postEpic10-3 (fix peinture liens focus) — ordre de rendu des liens de l'arbre.
 *
 * En SVG il n'existe pas de `z-index` : seul l'ordre du DOM décide qui peint au-dessus
 * (le dernier élément gagne). Le layer `links` natif de @nivo/tree rend les liens dans
 * l'ordre du parcours d3 (`hierarchy.links()`), indépendamment du focus. Conséquence :
 * un lien DU PARCOURS (coloré) peut être peint AVANT des liens hors-parcours (grisés)
 * qui le recouvrent alors visuellement — défaut subtil mais notable à la jonction d'un
 * nœud focalisé (cf. capture Arachnida).
 *
 * Correctif : on rejoue le tableau de liens en plaçant les liens grisés EN PREMIER et les
 * liens colorés EN DERNIER → les liens du parcours sont peints au-dessus. Le tri est
 * **stable** (préserve l'ordre relatif d'origine dans chaque groupe), donc aucun
 * réagencement visuel entre liens de même statut.
 *
 * @param links  liens calculés par @nivo/tree (couleur/épaisseur déjà résolues)
 * @param isGrey prédicat « ce lien est hors-parcours (grisé) » — découple la lib des
 *               constantes de couleur du composant
 */
export function orderLinksByPaint<Datum>(
  links: readonly ComputedLink<Datum>[],
  isGrey: (link: ComputedLink<Datum>) => boolean
): ComputedLink<Datum>[] {
  const grey: ComputedLink<Datum>[] = []
  const colored: ComputedLink<Datum>[] = []
  for (const link of links) {
    if (isGrey(link)) grey.push(link)
    else colored.push(link)
  }
  return [...grey, ...colored]
}
