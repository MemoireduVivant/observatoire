// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-cliquables-4` (D4-1) : la main sur un élément de graphique qui filtre au clic, et
 * nulle part ailleurs.
 *
 * Nivo 0.99 ne pose presque jamais `cursor: pointer` sur ses formes SVG : une barre, une part ou un
 * point qui filtre montrait la flèche. Le geste unique : chaque présentation filtrable passe ces
 * deux fonctions aux props `onMouseEnter` / `onMouseLeave` (ou `onArcMouseEnter`,
 * `onNodeMouseEnter`…) de son composant Nivo, avec **le prédicat de son `onClick`** (`isFilterable`
 * et datum non inerte). Le curseur s'écrit sur la racine la plus proche (le marqueur
 * `ATTR_RACINE_ETIQUETTE` que toutes les présentations étalent par `etiquette.racineProps`, ou
 * `ATTR_RACINE_CURSEUR`) ; le SVG en hérite.
 *
 * ⚠️ **Mesh voronoï** (Line, ScatterPlot) : passant d'un point à l'autre, Nivo émet la sortie de
 * l'ancien mais jamais l'entrée du nouveau, seulement son `onMouseMove`. Ces graphiques passent
 * aussi `surEntreeDatum` à `onMouseMove`, sinon la flèche revient au deuxième point.
 *
 * Deux styles en ligne de Nivo masqueraient la racine (le mesh en `auto`, les cellules de HeatMap
 * en `pointer` sans condition) : `globals.css` les neutralise, et ce sont les deux seuls
 * `!important` de l'affaire (D4-3). Garde de câblage : `__tests__/curseurGraphiqueCablage.test.ts`.
 */
import { cursorForNode } from '@/components/dashboards/representations/gestureAffordance'
import { SELECTEUR_RACINE_ETIQUETTE } from '@/lib/responsive/etiquetteTactile'

/**
 * Racine de curseur d'un graphique qui n'a pas d'étiquette tactile (les représentations de l'accueil
 * Espèce, posée par `RepresentationFrame`). Le marqueur d'étiquette n'y est pas recopié : le bandeau
 * tactile lit ce marqueur-là pour décider de ce qu'il ferme.
 */
export const ATTR_RACINE_CURSEUR = 'data-curseur-graphique'
const SELECTEUR_RACINE = `${SELECTEUR_RACINE_ETIQUETTE}, [${ATTR_RACINE_CURSEUR}]`

/** Ce que l'on lit d'un événement souris : React remet `currentTarget` à `null` après la distribution. */
export interface EvenementDatum {
  currentTarget?: EventTarget | null
  target?: EventTarget | null
}

function racineDe(evenement: EvenementDatum | undefined): HTMLElement | null {
  const source = evenement?.currentTarget ?? evenement?.target
  if (!source || typeof (source as Element).closest !== 'function') return null
  return (source as Element).closest<HTMLElement>(SELECTEUR_RACINE)
}

/** Entrée (ou mouvement, sous un mesh) sur un datum : la main s'il est cliquable, la flèche sinon. */
export function surEntreeDatum(evenement: EvenementDatum | undefined, cliquable: boolean): void {
  const racine = racineDe(evenement)
  if (racine) racine.style.cursor = cursorForNode(cliquable, false)
}

/** Sortie d'un datum : le curseur est rendu à la feuille de style. */
export function surSortieDatum(evenement: EvenementDatum | undefined): void {
  const racine = racineDe(evenement)
  if (racine) racine.style.cursor = ''
}
