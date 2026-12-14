// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **L'échelle du choroplèthe de mailles, calculée une seule fois pour les deux mondes.**
 *
 * Extrait de `EspeceMap.tsx` (story B10) par `backlog-perf-carte-mailles-territoire` (B12b, AC16)
 * au moment où le monde TERRITOIRE a eu, lui aussi, une carte de répartition.
 *
 * ⛔ **Extrait, jamais recopié.** La directive du dépôt est explicite sur ce cas (2026-06-30,
 * mémoire `feedback_defork_chart_actions_export`) : **parité stricte et code partagé, « improve
 * once, benefit both »**. Le dépôt a déjà payé une fois le fork de la couche menu/export de
 * carte, et le coût n'est pas le premier jour — c'est le premier correctif appliqué d'un seul
 * côté. Ici le correctif en question existe déjà et il est instructif : voir
 * {@link computeChoroplethScale}.
 *
 * ⛔ **Il ne vit PAS sous `src/lib/fiches/**`** : les deux mondes l'importent.
 *
 * ⚠️ Module **PUR**, sans MapLibre au runtime (le seul emprunt est un `import type`) et sans
 * `pool` : il est lu par deux Client Components.
 */
import type * as maplibregl from 'maplibre-gl'
import { CHOROPLETH_RAMPS } from '@/lib/choroplethColors'
import { quantileBreaks, generateColorRamp } from '@/utils/colors'

/** Nombre de classes visé — quantiles, pas intervalles égaux (voir ci-dessous). */
export const CHOROPLETH_CLASSES = 5

/** La rampe du choroplèthe existant. ⛔ Aucune palette nouvelle (AC12 de B10). */
export const RAMPE_MAILLES = CHOROPLETH_RAMPS.obs

export interface EchelleChoropleth {
  /** Seuils de classe, strictement au-dessus du minimum. */
  breaks: number[]
  /** Une couleur par classe effective (`breaks.length + 1`). */
  colors: string[]
  min: number
  max: number
}

/**
 * L'échelle en **quantiles** d'une série de comptes par maille, ou `null` si la série est vide.
 *
 * ⚠️ **Quantiles et non intervalles égaux, et ce n'est pas une préférence** : la distribution
 * d'observations par maille est très dissymétrique — des classes de largeur égale rendraient une
 * carte presque uniforme, où une seule maille prendrait la couleur haute et toutes les autres la
 * basse.
 *
 * ⛔ **Un seuil égal au MINIMUM ouvre une classe que rien ne peut peindre** — correctif de revue
 * adverse du 2026-09-15, et ce n'est pas un cas d'école : `quantileBreaks` déduplique ses seuils
 * ENTRE EUX, jamais contre le minimum, or le premier quintile d'une distribution naturaliste est
 * presque toujours occupé par la valeur la plus basse. Mesuré sur une base réelle : **11 021 espèces sur
 * 11 437 (96,4 %)**. La légende affichait alors deux fois la même borne (« 1 · 1 · 3 · 4 000 »),
 * et sa première pastille désignait une classe `nb_obs < 1` que la carte ne contient par
 * construction pas — une couleur montrée en exemple et introuvable sur le terrain.
 *
 * ⚠️ **C'est exactement le correctif qui justifie le partage** : appliqué d'un seul côté, il
 * aurait laissé la carte du territoire mentir sur sa légende dans 96 % des cas, sans qu'un test
 * ne rougisse.
 */
export function computeChoroplethScale(values: number[]): EchelleChoropleth | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const min = sorted[0]
  const max = sorted[sorted.length - 1]

  const breaks = quantileBreaks(values, CHOROPLETH_CLASSES).filter((b) => b > min)

  const effectiveClasses = breaks.length + 1
  const colors = generateColorRamp(effectiveClasses, [...RAMPE_MAILLES])
  return { breaks, colors, min, max }
}

type FillColorExpression = maplibregl.DataDrivenPropertyValueSpecification<string>

/**
 * L'expression MapLibre `step` qui peint chaque maille selon son compte.
 *
 * ⚠️ `breaks` vide — une seule valeur sur toute la carte — rend la couleur HAUTE et non la basse :
 * une carte à maille unique doit se voir.
 */
export function buildFillColorExpression(
  scale: { breaks: number[]; colors: string[] },
): FillColorExpression {
  if (scale.breaks.length === 0) {
    return scale.colors[scale.colors.length - 1] ?? RAMPE_MAILLES[RAMPE_MAILLES.length - 1]
  }
  const expr: unknown[] = ['step', ['get', 'nb_obs'], scale.colors[0]]
  scale.breaks.forEach((b, i) => {
    expr.push(b, scale.colors[i + 1] ?? scale.colors[scale.colors.length - 1])
  })
  return expr as FillColorExpression
}

/**
 * Une classe de la légende, ÉNONCÉE — c'est la version accessible de la barre graduée, et les
 * deux doivent dire la même chose.
 *
 * ⛔ Les formes `≤ x` (première classe) et `≥ x` (dernière) ont été retirées le 2026-09-15 :
 * elles TAISAIENT les deux bornes extrêmes, celles-là mêmes que la barre affiche. Un lecteur
 * d'écran entendait « ≥ 3 » là où un voyant lisait « 4 000 ». Une légende accessible qui ne dit
 * pas ce que la légende visible montre n'est pas une légende accessible.
 *
 * ⚠️ `lower === upper` ⇒ un seul nombre, jamais un intervalle : c'est le cas de la maille unique,
 * majoritaire sur les taxons rares.
 */
export function formatRange(lower: number, upper: number): string {
  const bas = lower.toLocaleString('fr-FR')
  const haut = upper.toLocaleString('fr-FR')
  return lower === upper ? bas : `${bas} – ${haut}`
}

/** Bascule la visibilité d'une liste de couches, en ignorant celles qui n'existent pas encore. */
export function toggleLayerVisibility(map: maplibregl.Map, layers: string[], visible: boolean) {
  layers.forEach((id) => {
    if (map.getLayer(id)) {
      map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
    }
  })
}

/** Étend une emprise à toute la géométrie d'un polygone ou multipolygone. */
export function extendBoundsFromGeometry(
  bounds: maplibregl.LngLatBounds,
  geom: GeoJSON.Polygon | GeoJSON.MultiPolygon,
) {
  const rings = geom.type === 'MultiPolygon' ? geom.coordinates.flat() : geom.coordinates
  rings.forEach((ring) => {
    ;(ring as [number, number][]).forEach((coord) => bounds.extend(coord))
  })
}
