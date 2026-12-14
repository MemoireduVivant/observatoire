// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect } from 'react'

/**
 * Story 26-13 (étape 0, S0) — **sonde de comptage des labels** des 4 SVG maison de l'arbre du
 * vivant (`/especes`). C'est le SEUL livrable non jetable de l'instrumentation : les mesures
 * S1…S5 sont datées et consignées dans la story, la sonde, elle, reste.
 *
 * ⚠️ **Elle n'écrit RIEN dans le DOM** — ni attribut, ni nœud, ni classe. Son unique effet est de
 * publier un instantané sur `window.__labelStats`, après commit. Un recensement DOM (celui des
 * AC-4…AC-7) ne peut donc pas la confondre avec un label.
 *
 * ⚠️ **Morte en production, par élimination statique.** `process.env.NODE_ENV` est substitué
 * littéralement au build Next : le corps entier de `createLabelStatsAccu` se réduit à `return null`
 * côté bundle client, et les `noteLabel` deviennent des no-op sur un accumulateur nul. Aucune
 * allocation par nœud sur le site public.
 *
 * ⭐ **Pourquoi un accumulateur MUTÉ pendant le rendu plutôt qu'un `useMemo` qui recalculerait.**
 * Compter les labels rendus demande de rejouer `fitOrientedLabel` / `fitRadialLabel` sur chaque
 * nœud — c'est exactement ce que le `.map` de rendu vient de faire. Un second passage doublerait
 * le coût de la seule chose que la story cherche à mesurer (le budget de rendu, AC-9), et pourrait
 * diverger du rendu réel au premier `if` oublié. On note donc AU POINT DE DÉCISION, là où le
 * composant tranche, et on publie après.
 *
 * ⚠️ **Un objet neuf par passe de rendu, jamais un `useRef`.** Sous StrictMode React double-rend :
 * un accumulateur persistant compterait deux fois. Ici chaque passe crée son accumulateur, l'effet
 * capture par closure celui de SA passe, et seule la passe committée publie.
 */

/** Clé de surface — une par SVG maison. Le Tableau et la Galaxie n'écrivent aucun `<text>` mesuré ici. */
export type LabelStatsRepr = 'treemap' | 'icicle' | 'sunburst' | 'radial'

export interface LabelStatsAccu {
  /** Nœuds soumis à la décision d'étiquetage (dénominateur honnête : tout ce qui a été considéré). */
  total: number
  /** Nœuds ayant effectivement rendu un `<text>`. */
  rendered: number
  /** `rendered` ventilé par profondeur DANS LA VUE (`node.depth`), jamais par rang absolu. */
  byDepth: Record<number, number>
  /**
   * S3 — longueurs de l'axe d'écriture (px ÉCRAN) offertes aux nœuds, **séparées internes /
   * feuilles**. ⚠️ La séparation n'est pas cosmétique : sur la Mosaïque une famille est une FEUILLE
   * (`buildTaxoTree` s'arrête au level 5) jugée sur son carreau entier, là où un Ordre interne est
   * jugé sur son seul bandeau (≤ `TREEMAP_HEADER_PX`). Deux régimes géométriques ; les mélanger
   * produit un histogramme qui ne veut rien dire.
   */
  lengthsInternes: number[]
  lengthsFeuilles: number[]
}

export interface LabelStatsSnapshot extends LabelStatsAccu {
  repr: LabelStatsRepr
  /** Zoom RELATIF au fit (`PanZoomZoomContext`) — `null` hors viewport / pas de mesure. */
  z: number | null
  /** Scale ABSOLU du viewport (`PanZoomScaleContext`) — le contre-scale de police. */
  scale: number
}

/** Instantané par surface. Une seule repr est montée à la fois sur `/especes`, mais l'indexation
 *  par clé rend la sonde lisible quand un harnais de mesure en monte plusieurs dans la même page. */
export type LabelStatsWindow = Partial<Record<LabelStatsRepr, LabelStatsSnapshot>>

/** `null` en production ⇒ toutes les notations en aval deviennent des no-op. */
export function createLabelStatsAccu(): LabelStatsAccu | null {
  if (process.env.NODE_ENV === 'production') return null
  return { total: 0, rendered: 0, byDepth: {}, lengthsInternes: [], lengthsFeuilles: [] }
}

/**
 * Note UN nœud au point de décision du composant.
 *
 * @param depth profondeur DANS LA VUE (`node.depth`) — `undefined` toléré (nœud hors hiérarchie).
 * @param isLeaf régime géométrique du nœud (cf. `lengthsInternes` / `lengthsFeuilles`).
 * @param lengthScreen longueur de l'axe d'écriture offert, en px ÉCRAN (donc `× scale`).
 * @param rendered le composant a-t-il effectivement monté un `<text>` ?
 */
export function noteLabel(
  accu: LabelStatsAccu | null,
  depth: number | undefined,
  isLeaf: boolean,
  lengthScreen: number,
  rendered: boolean
): void {
  if (!accu) return
  accu.total += 1
  if (Number.isFinite(lengthScreen)) {
    ;(isLeaf ? accu.lengthsFeuilles : accu.lengthsInternes).push(lengthScreen)
  }
  if (!rendered) return
  accu.rendered += 1
  const d = depth ?? -1
  accu.byDepth[d] = (accu.byDepth[d] ?? 0) + 1
}

/**
 * Publie l'accumulateur de la passe committée sur `window.__labelStats[repr]`.
 *
 * ⚠️ **Aucun tableau de dépendances** : la sonde doit refléter le DERNIER rendu, quel qu'en soit le
 * déclencheur (zoom, sélection, resize). Une liste de dépendances la ferait mentir exactement là où
 * la story a besoin d'elle — aux paliers de zoom (S2).
 */
export function useLabelStatsProbe(
  repr: LabelStatsRepr,
  z: number | null,
  scale: number,
  accu: LabelStatsAccu | null
): void {
  useEffect(() => {
    if (!accu || typeof window === 'undefined') return
    const w = window as Window & { __labelStats?: LabelStatsWindow }
    w.__labelStats = { ...(w.__labelStats ?? {}), [repr]: { repr, z, scale, ...accu } }
  })
}
