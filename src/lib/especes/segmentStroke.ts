// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-2 — **poids du contour de repos** des représentations à pavage de l'arbre du vivant.
 * Module PUR : aucun React, aucun SVG, aucun pixel de projection. Il reçoit une taille et rend un
 * poids ; ce sont les composants de rendu qui savent d'où vient cette taille.
 *
 * Deux décisions y vivent ensemble parce qu'elles répondent à la même question (« quel trait entre
 * deux segments ? ») :
 *  · `SEGMENT_STROKE_WIDTH` — la LARGEUR, unique pour les 4 reprs à pavage ;
 *  · `strokeFadeForSize`    — le FONDU, qui affaiblit le trait des segments minuscules.
 *
 * La COULEUR, elle, n'est pas ici : elle se dérive du remplissage via `darkenHex` (`src/utils/colors.ts`),
 * dont la définition est contrainte par la parité avec Nivo. Voir ADR-26-02.
 */

/**
 * **Largeur (px) du contour de repos — source UNIQUE des 4 représentations à pavage** (Rayonnement,
 * Empilement, Mosaïque, Galaxie). ADR-26-02 demande « ~1 px » ; avant cette story les quatre valaient
 * `0.75` / `0.75` / `1.5` / `1`, soit trois graisses différentes pour une seule règle.
 *
 * ⚠️ Ne concerne QUE le repos. La bordure de **sélection active** (`2.5`) est un autre sujet,
 * explicitement hors périmètre (§3 du cadrage) — ne pas l'aspirer ici sous prétexte d'uniformité.
 */
export const SEGMENT_STROKE_WIDTH = 1

/**
 * **Facteur d'assombrissement du contour de repos — source UNIQUE des 4 reprs à pavage.**
 *
 * ⚠️ Ce nombre n'est pas un réglage esthétique : c'est **la définition de la parité** d'ADR-26-02.
 * Les deux reprs Nivo le passent au modifier `['darker', k]`, les deux reprs SVG maison à
 * `darkenHex(fill, k)` — qui reproduit exactement `d3.rgb().darker(k)`. Tant que les quatre lisent
 * *cette* constante, elles ne peuvent pas diverger.
 *
 * ⛔ Ne PAS le réinscrire en littéral dans un composant. Un `0.5` posé dans les deux SVG laisserait
 * la Mosaïque et la Galaxie à `0.6` : deux contours différents pour une seule règle, **sans qu'aucun
 * test ne rougisse** (les reprs Nivo n'ont aucune assertion de bordure — c'est la même cécité qui a
 * laissé le trait blanc survivre à sa livraison).
 */
export const SEGMENT_STROKE_DARKEN = 0.6

/**
 * Taille écran (px) **au-dessus de laquelle** le contour est rendu à pleine opacité.
 *
 * ⏳ **Valeur d'ÉCRAN, pas de calcul** (règle de processus de l'epic : plus aucun seuil visuel tranché
 * au clavier). Départ à 6 px, comparé à 9 px sur la dernière rangée d'Empilement : à 6, les lamelles
 * intermédiaires gardent un trait plein trop longtemps et la trame lit encore comme un peigne ; à 9,
 * l'affaiblissement commence assez tôt pour que la rangée se lise comme une matière, sans effacer
 * les séparations des lamelles encore cliquables. Retenu : 9.
 */
export const FADE_FULL = 9

/**
 * Taille écran (px) **au-dessous de laquelle** le contour disparaît complètement. En dessous, la
 * lamelle est à peine plus épaisse que son propre liseré : le trait cesse de séparer deux surfaces
 * et devient lui-même la barre d'un code-barres.
 *
 * ⏳ Même arbitrage d'écran (1,5 → 2,5) : à 1,5 px un trait subsistait sur des lamelles déjà réduites
 * à un filet, ce qui rajoutait du bruit là où il fallait en retirer.
 */
export const FADE_ZERO = 2.5

/**
 * **Fondu du contour de repos** — opacité `[0,1]` du trait d'un segment, en fonction de sa plus
 * petite dimension **à l'écran**.
 *
 * ADR-26-08 : au dernier niveau, les lamelles sont si fines que leurs séparations occupent autant de
 * surface qu'elles ; le peigne lit alors comme un code-barres. Affaiblir le trait à mesure que le
 * segment rétrécit rend cette rangée à sa nature de *trame* — sans rien élaguer de l'arbre.
 *
 * ⚠️ **Espace ÉCRAN, pas espace SVG — c'est la décision, pas un détail d'unité.** Les deux reprs SVG
 * vivent sous le `transform: scale()` du `PanZoomViewport`. Recevoir une dimension SVG ferait
 * disparaître le trait d'une lamelle *quel que soit le zoom* ; la recevoir × `scale` le lui rend dès
 * qu'elle occupe assez de place à l'écran. C'est la promesse d'ADR-26-10 (« le zoom révèle »)
 * appliquée au contour — et déjà la convention de `fitRadialLabel`, qui reçoit ses dimensions × `scale`.
 *
 * ⚠️ **Interpolation linéaire, jamais de palier.** Un seuil franc recréerait au point de bascule
 * exactement la frontière visible que le fondu cherche à dissoudre.
 *
 * Dimension dégénérée (rectangle écrasé, arc nul), négative, `NaN` **ou `undefined`** (appelant JS
 * non typé — ce module est exporté publiquement) → `0` : aucune valeur non finie ne doit fuiter dans
 * un attribut SVG.
 *
 * ⚠️ La garde est écrite en **négation d'une comparaison** (`!(x > FADE_ZERO)`) et non en
 * `Number.isNaN(x)`. C'est délibéré : `Number.isNaN(undefined)` vaut `false`, si bien qu'un
 * `undefined` traversait les deux comparaisons et ressortait en `NaN` par la ligne d'interpolation.
 * Toute valeur non comparable retombe désormais sur `0` par construction. `+Infinity` reste à `1`
 * (segment immense, pas un bug) et `-Infinity` à `0`.
 */
export function strokeFadeForSize(screenSizePx: number): number {
  // Vaut aussi pour NaN / undefined : la comparaison est fausse, la négation les capture.
  if (!(screenSizePx > FADE_ZERO)) return 0
  if (screenSizePx >= FADE_FULL) return 1
  return (screenSizePx - FADE_ZERO) / (FADE_FULL - FADE_ZERO)
}
