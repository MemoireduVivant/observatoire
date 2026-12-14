// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Épaisseur des contours de polygones, story `backlog-admin-26-epaisseur-contours-accueil`.
 * Doc : `docs/admin-config/choropleth-style.md` § « Épaisseur des contours ».
 *
 * ⛔ **MODULE PUR, sans React ni MapLibre** : importé par la carte d'accueil, par l'aperçu de
 * l'écran admin (Client Component) et par le noyau de la clé `choropleth_style`.
 *
 * ⚠️ **La seule source des épaisseurs de contour.** Une propriété `'line-width'` qui ne passe pas
 * par `largeurContour`, `largeurSelection` ou l'une des deux largeurs fixes
 * (`LARGEUR_CONTOUR_TERRITOIRE_PAGE`, `LARGEUR_SELECTION_EXPORT`) est prise par
 * `contourEpaisseurCablage.test.ts`, sauf valve `line-width-exempt: <raison>`.
 *
 * ## Pourquoi « Épais » vaut 1,5 et pas 2
 *
 * La sélection reste fixe (`PALIERS_CONTOUR_SELECTION`) : c'est elle qui porte le contraste non
 * textuel (WCAG 1.4.11). À ×2, le contour ordinaire atteindrait 4 px au zoom 15, l'épaisseur de
 * la sélection, et la commune choisie se confondrait avec ses voisines. `polygonOutline.test.ts`
 * (AC4) vérifie l'écart cran par cran : un cran ajouté ici est contrôlé d'office.
 *
 * ## Couleur (story `backlog-admin-28`)
 *
 * La couleur d'un contour ordinaire vient du thème du tenant (`polygon_color_light` /
 * `polygon_color_dark`), par `couleurContourTheme` et lui seul. Une `'line-color'` littérale est
 * prise par `contourEpaisseurCablage.test.ts` (AC6), sauf les sélections `#cd853f`, nommées.
 */
import { resolveTheme, type ThemeStocke } from './themeResolve'

/** Les crans du réglage, stockés comme un multiplicateur de l'épaisseur d'avant la story. */
export const FACTEURS_CONTOUR = [0, 0.5, 1, 1.5] as const

export type FacteurContour = (typeof FACTEURS_CONTOUR)[number]

/** « Normal » : reproduit l'épaisseur d'avant la story, à l'identique. */
export const FACTEUR_CONTOUR_DEFAUT: FacteurContour = 1

/** Un palier `[zoom, largeur en px]` de l'interpolation linéaire MapLibre. */
export type PalierContour = readonly [zoom: number, largeur: number]

/** Contour ordinaire des zones de la carte d'accueil : 1 px au zoom 5, 2 px au zoom 15. */
export const PALIERS_CONTOUR_ZONES: readonly PalierContour[] = [
  [5, 1],
  [15, 2],
]

/** Contour de la zone sélectionnée : fixe, hors réglage. */
export const PALIERS_CONTOUR_SELECTION: readonly PalierContour[] = [
  [5, 2],
  [15, 4],
]

/**
 * Contour des mailles, page territoire et fiches : 0,5 px à tout zoom, multiplié par le facteur
 * (story `backlog-admin-27`). Deux paliers égaux plutôt qu'un nombre : `largeurContour` sert
 * toutes les couches réglables.
 */
export const PALIERS_CONTOUR_MAILLES: readonly PalierContour[] = [
  [5, 0.5],
  [15, 0.5],
]

/** Contour des territoires voisins dans l'image d'export : 0,8 px à tout zoom, réglable. */
export const PALIERS_CONTOUR_VOISINS_EXPORT: readonly PalierContour[] = [
  [5, 0.8],
  [15, 0.8],
]

/**
 * Contour du territoire de la page territoire, fixe, hors réglage. Son remplissage est à 0,05
 * d'opacité : le contour est le seul repère du territoire, il ne doit pas disparaître au cran 0.
 */
export const LARGEUR_CONTOUR_TERRITOIRE_PAGE = 2

/** Contour du territoire exporté, fixe, hors réglage : c'est la sélection de l'image. */
export const LARGEUR_SELECTION_EXPORT = 3

/** Vrai si `v` est l'un des crans légaux (égalité stricte : 0,75 ou `'1'` ne le sont pas). */
export function estFacteurContour(v: unknown): v is FacteurContour {
  return typeof v === 'number' && (FACTEURS_CONTOUR as readonly number[]).includes(v)
}

/**
 * L'expression MapLibre `line-width` des paliers, chaque largeur multipliée par `facteur`.
 * Le type de retour est volontairement large : `ExpressionSpecification` vit dans MapLibre.
 */
export function largeurContour(paliers: readonly PalierContour[], facteur: number): unknown[] {
  const f = estFacteurContour(facteur) ? facteur : FACTEUR_CONTOUR_DEFAUT
  return ['interpolate', ['linear'], ['zoom'], ...paliers.flatMap(([z, l]) => [z, l * f])]
}

/** L'expression MapLibre `line-width` du contour de sélection, fixe. */
export function largeurSelection(): unknown[] {
  return largeurContour(PALIERS_CONTOUR_SELECTION, 1)
}

/**
 * La largeur en pixels que MapLibre trace à `zoom` : interpolation linéaire entre les paliers,
 * bornée aux extrêmes comme `interpolate`. Sert l'aperçu admin et les tests.
 */
export function largeurAuZoom(paliers: readonly PalierContour[], facteur: number, zoom: number): number {
  const premier = paliers[0]
  const dernier = paliers[paliers.length - 1]
  if (zoom <= premier[0]) return premier[1] * facteur
  if (zoom >= dernier[0]) return dernier[1] * facteur
  for (let i = 1; i < paliers.length; i++) {
    const [z1, l1] = paliers[i]
    if (zoom <= z1) {
      const [z0, l0] = paliers[i - 1]
      return (l0 + ((zoom - z0) / (z1 - z0)) * (l1 - l0)) * facteur
    }
  }
  return dernier[1] * facteur
}

// ─── Couleur (story backlog-admin-28) ───────────────────────────────────────

/** Les deux couleurs de contour du thème, telles que le thème STOCKÉ les porte. */
export type ThemeContour = Partial<Pick<ThemeStocke, 'polygon_color_light' | 'polygon_color_dark'>>

/** La paire résolue des deux tons, pour une carte qui choisit le sien selon son fond. */
export interface CouleursContour {
  claire: string
  sombre: string
}

/**
 * La couleur des contours ordinaires sur un fond clair (`sombre: false`) ou sombre. Repli champ par
 * champ par la règle de `resolveTheme`, défauts lus dans `DEFAULT_THEME` : un ton non réglé, ou
 * illisible, retombe sur le sien (un hex cassé passé à MapLibre ferait disparaître la couche).
 */
export function couleurContourTheme(theme: ThemeContour | null | undefined, sombre: boolean): string {
  const resolu = resolveTheme(theme ?? null)
  return sombre ? resolu.polygon_color_dark : resolu.polygon_color_light
}

/** Les deux tons à la fois (contexte de rendu des fiches et de l'export). */
export function couleursContourTheme(theme: ThemeContour | null | undefined): CouleursContour {
  return { claire: couleurContourTheme(theme, false), sombre: couleurContourTheme(theme, true) }
}
