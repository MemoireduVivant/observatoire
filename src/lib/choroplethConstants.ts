// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Seuil de zoom du choroplèthe — **source de vérité unique**.
 *
 * Ce module est volontairement sans dépendance (aucun import de composant, de store ni de
 * `pool`) : il est consommé aussi bien par `Map.tsx` que par l'état de la légende
 * (`choroplethLegendState.ts`).
 *
 * ⚠️ **`maxzoom` est EXCLUSIF en MapLibre** : un layer n'est PAS rendu à `zoom >= maxzoom`.
 * La frontière est fermée. C'est ce qu'on oublie, et c'est ce qui a produit la story
 * `backlog-choropleth-f-seuil-zoom-cadrage` : trois `fitBounds` clampés à **exactement**
 * `CHOROPLETH_MAX_ZOOM` atterrissaient dans la zone d'extinction — invisible sur une grande
 * instance (une base régionale, ~2 457 communes : le cadrage tombe vers 7-8 et le plafond n'est jamais
 * atteint), systématique sur une petite (AuRA, un EPCI, une réserve), où le
 * visiteur croit l'analyse cassée ou le territoire vide.
 */

/**
 * Seuil produit au-delà duquel le choroplèthe cesse d'avoir un sens : à ce zoom une seule
 * zone remplit l'écran, la lecture cesse d'être comparative. **C'est une décision produit
 * assumée**, pas un réglage technique.
 *
 * ⚠️ Ne JAMAIS le remonter pour réparer un cadrage (D1 de la story) : déplacer le seuil de
 * lecture comparative pour tous les utilisateurs de toutes les instances, afin de compenser
 * un clamp de cadrage arbitraire, c'est corriger dans le mauvais sens. C'est le clamp qui
 * dérive du seuil, jamais l'inverse.
 */
export const CHOROPLETH_MAX_ZOOM = 11

/**
 * Plafond des `fitBounds` de cadrage automatique. **Dérivé** du seuil produit, strictement
 * en-dessous : le cadrage doit atterrir dans la zone où le choroplèthe est encore rendu.
 *
 * `fitBounds({ maxZoom })` clampe **par le haut** uniquement (`zoom = min(zoomAjusté, N)`) —
 * il n'existe aucune borne basse. Un territoire minuscule sort donc simplement plus bas,
 * cadré large avec du contexte autour, et le layer est peint.
 */
export const CHOROPLETH_FIT_MAX_ZOOM = CHOROPLETH_MAX_ZOOM - 0.5

/**
 * La sémantique MapLibre encodée **une seule fois**, en clair : strictement inférieur.
 * Toute décision « le choroplèthe est-il visible à ce zoom ? » passe par ici.
 *
 * ⚠️ **Ce n'est pas une commodité, c'est le point de passage obligé** — et il a un call-site
 * de production : la légende interroge `!isChoroplethVisibleAt(zoom)` pour dire le masquage
 * au-delà du seuil (`choroplethLegendState.ts`). Réécrire cette comparaison à la main (`zoom >=
 * CHOROPLETH_MAX_ZOOM`, `zoom <= …`) redupliquerait l'exclusivité de `maxzoom`, qui est
 * exactement ce qu'on oublie. Une fonction de visibilité sans appelant ne serait qu'un
 * commentaire exécutable : la garde `choroplethCablage.test.ts` vérifie qu'elle en a un.
 */
export const isChoroplethVisibleAt = (zoom: number): boolean => zoom < CHOROPLETH_MAX_ZOOM
