// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-1 (D3, D10, D11) : la SEULE source de position des surcouches de bas
 * de carte (`ChoroplethLegend`, `MaillesLegende`, pile légende + contrôles d'`ObsMap`,
 * `ObsMapControls` seul). Les quatre sites la consomment ; aucun ne recopie un littéral
 * (garde `positionBasDeCarteCablage.test.ts`). Parité fiche et territoire par code partagé.
 *
 * ## La règle
 *
 * - **Au repos** (crédits repliés derrière le (i)), une surcouche se pose au ras du bas : 12 px.
 * - **Crédits dépliés par le visiteur**, elle remonte de la hauteur MESURÉE de la mention, pas
 *   d'une constante : une mention de contours de tenant monte à trois ou quatre lignes.
 * - **À gauche, elle s'arrête avant le coin du (i)** : 12 px de marge à gauche, et à droite le
 *   bouton (24 px), sa marge MapLibre (10 px) et un écart de 8 px, soit 3,375 rem. Sans cette
 *   réserve, `MaillesLegende` (240 px sur une carte de 264 à 360) couvrait le (i).
 * - **La légende du choroplèthe passe à droite dès 640 px** (AC6 de 7.32) : elle partage alors
 *   le coin du (i), et se pose juste au-dessus de lui, au repos comme dépliée.
 *
 * ## L'idiome : une variante de données sur un groupe nommé
 *
 * `replierAttribution` (`./replierAttribution.ts`), seul à connaître les classes de MapLibre,
 * publie sur le cadre de la carte `data-attribution="repliee" | "depliee"` et la variable
 * `--hauteur-attribution` (du bas du cadre au haut du contrôle, marge comprise). Le cadre porte
 * {@link CADRE_CARTE} (`group/carte`) ; une surcouche lit son état par
 * `group-data-[attribution=depliee]/carte:…`, c'est-à-dire « quand l'ancêtre `group/carte` porte
 * `data-attribution="depliee"` ». Le nom `/carte` évite qu'un autre `group` intermédiaire
 * capte la variante. ⛔ Jamais `group-has-[.maplibregl-compact-show]` ni `:has()` sur une
 * classe de MapLibre : ce couplage a déjà produit une règle morte (F2 de backlog-mobile-8).
 *
 * Le second argument de `var()` est le repli tant que la mesure n'est pas posée (premier rendu,
 * carte pas encore montée) : la réserve d'une ligne de mention, 56 px dépliée, 42 px repliée.
 *
 * ⚠️ Classes écrites en entier : Tailwind 4 lit ce fichier (`@source` de `globals.css`) et ne
 * reconnaît pas une classe composée à l'exécution.
 */

/** Le cadre d'une carte : parent `relative` commun à la carte et à ses surcouches. */
export const CADRE_CARTE = 'group/carte'

/**
 * Story backlog-smartphone-13 (D5) : une carte au bord de l'écran garde ses contrôles hors des
 * 20 px du geste « page précédente » d'iOS. Sous 640 px, quand le cadre porte `data-bord-ecran`
 * (la carte de la fiche, `propsBoiteCarte()` de `especeMapHeight.ts`), une surcouche de gauche
 * passe de `left-3` (12 px) à `left-5` (20 px). Inerte sur une carte qui ne va pas au bord (la
 * carte du territoire ne porte pas l'attribut) et au-delà de 640.
 */
export const RETRAIT_BORD_ECRAN = 'max-sm:group-data-[bord-ecran]/carte:left-5'

/**
 * Surcouche du coin bas gauche : `MaillesLegende` par défaut, `ObsMapControls` seul, pile
 * d'`ObsMap` en répartition. `w-fit` borne la largeur à l'espace laissé entre `left-3` et la
 * réserve du (i) ; le `max-w` propre au composant continue de s'appliquer.
 */
export const POSITION_BAS_GAUCHE = `absolute z-10 left-3 ${RETRAIT_BORD_ECRAN} right-[3.375rem] w-fit bottom-3 group-data-[attribution=depliee]/carte:bottom-[var(--hauteur-attribution,3.5rem)] transition-[bottom] duration-200`

/**
 * La légende du choroplèthe de l'accueil : à gauche en petit, au ras du bas plus la zone sûre
 * (garde `zonesSures.28-1-6.test.ts`) ; à droite dès 640 px, juste au-dessus du (i) (D10).
 */
export const POSITION_LEGENDE_CHOROPLETHE =
  'absolute z-10 left-3 right-[3.375rem] w-fit bottom-[calc(0.75rem_+_env(safe-area-inset-bottom))] group-data-[attribution=depliee]/carte:bottom-[var(--hauteur-attribution,3.5rem)] sm:left-auto sm:right-3 sm:bottom-[var(--hauteur-attribution,2.625rem)] transition-[bottom] duration-200'
