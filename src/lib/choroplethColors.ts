// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Couleurs choroplèthe par défaut.
 * Source unique pour éviter les divergences entre admin, panel, map et légende.
 *
 * Rampes : dégradés 5 classes (ColorBrewer Greens & Blues).
 * `ramp` (story backlog-choropleth-e, E2) est la SOURCE DE VÉRITÉ multi-stop.
 * `color_start`/`color_end` sont des dérivés legacy (`ramp[0]` / `ramp[last]`)
 * conservés — jamais DROP : la lecture ancienne (2 stops) reste un fallback gratuit.
 */
import { generateColorRamp, quantileBreaks, relativeLuminance } from '@/utils/colors'
// ⚠️ `import type` OBLIGATOIRE, et pas par élégance : ce module est importé par
// `/api/admin/choropleth-config/route.ts`. Un import de VALEUR depuis le registre
// d'analyses tirerait `lucide-react` dans un bundle serveur ; l'import de type, lui,
// est effacé à la compilation (story backlog-choroplethe-analyses-generiques, ADR-01).
import type { ChoroplethAnalysisId } from './choropleth/analyses'

export const CHOROPLETH_RAMPS = {
  obs:     ['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c'],
  species: ['#eff3ff', '#bdd7e7', '#6baed6', '#2171b5', '#084594'],
} as const

/**
 * ⚠️ ALIAS du type dérivé du registre d'analyses, et non plus `keyof typeof
 * CHOROPLETH_RAMPS` (story backlog-choroplethe-analyses-generiques, ADR-01) : une seule
 * source d'ids, deux noms le temps de la transition. Deux unions parallèles divergeaient
 * en silence — l'une portait les analyses, l'autre les couleurs.
 *
 * Conséquence VOULUE : ajouter une analyse au registre sans lui donner de rampe par
 * défaut ici ne compile plus (`CHOROPLETH_RAMPS[metric]` dans `Map`/`ChoroplethLegend`).
 * L'échec est bruyant, à l'endroit exact où il manque quelque chose — c'est le contraire
 * d'une régression.
 */
export type ChoroplethMetric = ChoroplethAnalysisId

// Style résolu d'une métrique choroplèthe (story backlog-choropleth-e).
// Forme MUTABLE consommée par le store, les rows admin et la carte. La rampe
// multi-stop (`ramp`) est la source de vérité ; `color_start`/`color_end` en
// sont dérivés (legacy 2-stops, jamais DROP). Contours nullable = repli sur le
// contour global `theme.polygon_color_{ton}` (E5).
export type ChoroplethStyle = {
  color_start: string
  color_end: string
  ramp: string[]
  fill_opacity: number
  outline_color_light: string | null
  outline_color_dark: string | null
}

// `max_filter_level` a QUITTÉ la config de rampe (story backlog-choropleth-b) : la
// policy de filtre vit désormais dans `admin_config['choropleth_ui'].allowed_ranks`
// (résolveur `resolveAllowedRanks` de choroplethTaxo.ts).
export type ChoroplethDefaultConfig = {
  readonly metric: ChoroplethMetric
  readonly color_start: string
  readonly color_end: string
  readonly ramp: readonly string[]
  readonly fill_opacity: number
  readonly outline_color_light: string | null
  readonly outline_color_dark: string | null
}

/**
 * Rééchantillonne une rampe multi-stop sur `n` classes (story backlog-choropleth-e, E2).
 *
 * Délègue à `generateColorRamp` pour `n ≥ 2` (interpolation entre les stops), SAUF
 * pour `n === 1` : on rend alors la couleur la plus FONCÉE, pas la plus claire — une
 * classe unique se peint au contraste maximal avec le gris d'absence (`#e8e8e8`).
 * Divergence VOULUE vs `generateColorRamp(1, …)` qui rendrait `ramp[0]`.
 *
 * ⚠️ « La plus foncée » est CALCULÉE (luminance minimale), plus prise pour `ramp[last]`.
 * L'ancien raccourci était vrai tant que les seules rampes du produit étaient des
 * ColorBrewer clair→foncé ; la librairie de rampes visiteur (story
 * `backlog-rampes-librairie-et-selecteur`) a mis dans le catalogue des rampes qui
 * FINISSENT CLAIR — `viridis` (#fde725, et elle est dans les 7 défauts), `magma`
 * (#fcfdbf), `inferno` (#fcffa4), `cubehelix` (#ffffff, soit du blanc pur sur le gris
 * d'absence). Le cas `n === 1` n'est pas théorique : `choroplethClasses` y tombe dès que
 * tous les seuils quantiles valent ≤ 1, c'est-à-dire dès qu'un filtre taxonomique étroit
 * ramène toutes les communes à une observation. La carte devenait alors illisible, et
 * l'inversion sémantique (clair = beaucoup) n'était signalée nulle part.
 */
export function resampleRamp(ramp: string[], n: number): string[] {
  if (n <= 0 || ramp.length === 0) return []
  if (n === 1) {
    return [ramp.reduce((plusFonce, c) => (relativeLuminance(c) < relativeLuminance(plusFonce) ? c : plusFonce))]
  }
  return generateColorRamp(n, ramp)
}

/**
 * Classes RÉELLEMENT peintes par le choroplèthe pour un jeu de valeurs (story
 * backlog-couches-panneau-cosmetique, revue de code).
 *
 * ⚠️ Point de calcul UNIQUE des trois surfaces qui doivent dire la même chose : les
 * polygones (`Map.tsx`), la légende de la carte (`ChoroplethLegend`) et le swatch de la
 * sidebar (`ChoroplethControls`). Le nombre de classes NE VAUT PAS `ramp.length` : il
 * dépend des données (`quantileBreaks(…, 5)` moins les seuils ≤ 1, déjà couverts par le
 * `step` de la carte). Une commune sur deux à 1 observation — cas courant dès qu'un
 * filtre taxonomique est posé — ramène la carte à 2 ou 3 classes RÉÉCHANTILLONNÉES,
 * dont les couleurs ne sont plus des stops de la rampe. Peindre `ramp` brute dans une
 * légende recréerait alors exactement l'écart legende↔carte que la story a supprimé,
 * sous une autre forme.
 *
 * `minClasses` : 1 pour la carte (une classe unique se peint au contraste maximal, cf.
 * `resampleRamp`), 2 pour les légendes (montrer l'étendue clair→foncé). Divergence
 * PRÉEXISTANTE, reprise verbatim — ce helper la rend visible au lieu de la disperser.
 */
export function choroplethClasses(
  values: readonly number[],
  ramp: readonly string[],
  minClasses = 1,
): { breaks: number[]; colors: string[] } {
  const nonZero = values.filter((v) => v > 0)
  // Filtrer les breaks ≤ 1 : le seuil 1 est déjà hardcodé dans l'expression `step` de la
  // carte — les garder décalerait la légende du rendu cartographique.
  const breaks = quantileBreaks([...nonZero], 5).filter((b) => b > 1)
  const colors = resampleRamp([...ramp], Math.max(minClasses, breaks.length + 1))
  return { breaks, colors }
}

/**
 * Dérive les endpoints legacy (`color_start`/`color_end`) d'une rampe (story
 * backlog-choropleth-e, E2). Recalculés CÔTÉ SERVEUR à l'écriture — jamais faire
 * confiance au client pour tenir `color_start/end` synchro de `ramp`.
 */
export function deriveEndpoints(ramp: string[]): { color_start: string; color_end: string } {
  return { color_start: ramp[0], color_end: ramp[ramp.length - 1] }
}

/**
 * Normalise une ligne `choropleth_config` (potentiellement LEGACY) en `ChoroplethStyle`
 * complet (story backlog-choropleth-e). Fondation de la lecture tolérante (AC2/AC7) :
 *  - `ramp` absente ou < 2 stops ⇒ repli 2-stops `[color_start, color_end]` (jamais du null) ;
 *  - `fill_opacity` absente ⇒ 1 (rendu par défaut inchangé) ;
 *  - contours absents ⇒ null (repli sur le contour global theme).
 * `color_start`/`color_end` sont TOUJOURS re-dérivés de la rampe effective (cohérence).
 */
export function styleFromRow(row: {
  color_start: string
  color_end: string
  ramp?: readonly string[] | null
  fill_opacity?: number | null
  outline_color_light?: string | null
  outline_color_dark?: string | null
}): ChoroplethStyle {
  // Copie (spread) : la rampe entrante peut être `readonly` (DEFAULT_CHOROPLETH_CONFIG,
  // frozen) — le style renvoyé est mutable et ne doit pas partager la référence figée.
  const ramp = row.ramp && row.ramp.length >= 2 ? [...row.ramp] : [row.color_start, row.color_end]
  const { color_start, color_end } = deriveEndpoints(ramp)
  return {
    color_start,
    color_end,
    ramp,
    fill_opacity: typeof row.fill_opacity === 'number' ? row.fill_opacity : 1,
    outline_color_light: row.outline_color_light ?? null,
    outline_color_dark: row.outline_color_dark ?? null,
  }
}

// `readonly` + Object.freeze() : la constante centrale ne doit jamais être
// mutée par un consommateur. Chaque consommateur doit cloner s'il a besoin
// de muter (`DEFAULT_CHOROPLETH_CONFIG.map(c => ({...c, ramp: [...c.ramp]}))`).
export const DEFAULT_CHOROPLETH_CONFIG: ReadonlyArray<ChoroplethDefaultConfig> = Object.freeze([
  Object.freeze({
    metric: 'obs' as const,
    color_start: CHOROPLETH_RAMPS.obs[0],
    color_end:   CHOROPLETH_RAMPS.obs[CHOROPLETH_RAMPS.obs.length - 1],
    ramp: CHOROPLETH_RAMPS.obs,
    fill_opacity: 1,
    outline_color_light: null,
    outline_color_dark: null,
  }),
  Object.freeze({
    metric: 'species' as const,
    color_start: CHOROPLETH_RAMPS.species[0],
    color_end:   CHOROPLETH_RAMPS.species[CHOROPLETH_RAMPS.species.length - 1],
    ramp: CHOROPLETH_RAMPS.species,
    fill_opacity: 1,
    outline_color_light: null,
    outline_color_dark: null,
  }),
])
