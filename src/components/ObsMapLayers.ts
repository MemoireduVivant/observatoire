// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { GROUPE_KEYS, DEFAULT_COLOR } from '../utils/obsMapColors'

/**
 * Extractions pures (pas de dépendance React) depuis ObsMap.tsx (R3-bis Phase D).
 * Constantes + fonctions de génération SVG / clusterProperties / expression couleurs MapLibre.
 */

/**
 * Plafond de clustering SOUHAITÉ de la carte territoire.
 *
 * ⚠️ **Ce n'est pas la valeur effective** : `ObsMap.tsx` la passe à `addSource` bornée par le
 * plafond de zoom réel de la carte — `Math.min(CLUSTER_MAX_ZOOM, m.getMaxZoom() - 1)`. Le
 * `maxZoom` étant administrable jusqu'à 10, un `clusterMaxZoom` figé à 14 rendrait tout amas
 * indéfiniment irréductible chez un tenant qui abaisse ce réglage — et depuis
 * `backlog-clic-cluster-territoire`, où le clic sur un amas ne fait plus que zoomer, un amas
 * irréductible est un geste mort. La raison longue vit au point d'usage, dans `addSource`.
 *
 * ⛔ Ne pas la ré-importer pour reconstruire la branche `getClusterLeaves → panneau` que cette
 * même story a supprimée du handler de clic (garde : `ObsMap.cluster.test.ts`).
 */
export const CLUSTER_MAX_ZOOM = 14

/** Mapping noms de groupes → clés safe pour clusterProperties (sans accents) */
export const GROUPE_SAFE_KEYS = GROUPE_KEYS.map(k => ({
  original: k,
  safe: `count_${k.normalize('NFD').replace(/[\u0300-\u036f]/g, '')}`,
}))

/** Valeurs group2_inpn standard de TaxRef — couvre les données d'une base réelle */
export const GROUP2_KEYS = [
  // Chordés
  'Mammifères', 'Oiseaux', 'Reptiles', 'Amphibiens',
  'Actinoptérygiens', 'Chondrichtyens', 'Pétromyzontidés',
  // Arthropodes
  'Insectes', 'Arachnides', 'Crustacés', 'Myriapodes', 'Entognathes',
  // Mollusques
  'Gastéropodes', 'Bivalves',
  // Trachéophytes
  'Angiospermes', 'Gymnospermes', 'Fougères',
  // Bryophytes
  'Mousses', 'Hépatiques', 'Anthocérotes',
  // Algues
  'Algues vertes', 'Algues rouges', 'Algues brunes', 'Diatomées',
  // Fungi & Lichens
  'Ascomycètes', 'Basidiomycètes', 'Lichens',
  // Autres invertébrés
  'Annélides', 'Plathelminthes', 'Némertes', 'Nématodes',
  // Catch-all
  'Inconnu',
]

export const GROUP2_SAFE_KEYS = GROUP2_KEYS.map(k => ({
  original: k,
  safe: `count2_${k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '_')}`,
}))

export const MONTH_NAMES = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
]

export function monthNameToNumber(name: string | number): number {
  if (typeof name === 'number') return name
  const idx = MONTH_NAMES.indexOf(name)
  return idx !== -1 ? idx + 1 : parseInt(name as string) || 0
}

/** Construit les clusterProperties MapLibre : compteurs par group1 ET group2 */
export function buildClusterProperties(): Record<string, any> {
  const props: Record<string, any> = {}
  for (const { original, safe } of GROUPE_SAFE_KEYS) {
    props[safe] = ['+', ['case', ['==', ['get', 'groupe'], original], 1, 0]]
  }
  for (const { original, safe } of GROUP2_SAFE_KEYS) {
    props[safe] = ['+', ['case', ['==', ['get', 'g2'], original], 1, 0]]
  }
  return props
}

/** Calcule le rayon du cluster en pixels (même step que l'ancien cercle natif) */
export function getClusterRadius(pointCount: number): number {
  if (pointCount < 10) return 16
  if (pointCount < 100) return 24
  return 32
}

/**
 * Génère le SVG donut (ou cercle uni pour petits clusters).
 * Technique : <circle> empilés avec stroke-dasharray proportionnel.
 */
export function createDonutSVG(
  groupCounts: Array<{ key: string; count: number }>,
  totalCount: number,
  radius: number,
  colors: Record<string, string>,
  highlightGroup?: string | null,
): string {
  const size = radius * 2
  const strokeWidth = 6
  const r = radius - strokeWidth / 2

  // Aucun groupe comptabilisé OU totalCount nul → cercle neutre avec le label
  // (garde defensive : count/0 produit Infinity → stroke-dasharray invalide).
  if (groupCounts.length === 0 || totalCount <= 0) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle r="${r}" cx="${radius}" cy="${radius}" fill="${DEFAULT_COLOR}" opacity="1"/>
      <circle r="${r - 4}" cx="${radius}" cy="${radius}" fill="rgba(255,255,255,0.85)"/>
      <text x="${radius}" y="${radius}" text-anchor="middle" dominant-baseline="central"
        font-size="9" font-weight="600" fill="#374151">${totalCount}</text>
    </svg>`
  }

  // Petits clusters → cercle uni (couleur du groupe majoritaire)
  if (radius < 18) {
    const major = groupCounts.reduce((a, b) => (a.count >= b.count ? a : b), groupCounts[0])
    const color = major ? (colors[major.key] ?? DEFAULT_COLOR) : DEFAULT_COLOR
    const op = highlightGroup && major && major.key !== highlightGroup ? 0.3 : 1
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle r="${r}" cx="${radius}" cy="${radius}" fill="${color}" opacity="${op}"/>
      <circle r="${r - 4}" cx="${radius}" cy="${radius}" fill="rgba(255,255,255,0.85)"/>
      <text x="${radius}" y="${radius}" text-anchor="middle" dominant-baseline="central"
        font-size="9" font-weight="600" fill="#374151">${totalCount}</text>
    </svg>`
  }

  // Donut : arcs proportionnels
  const circumference = 2 * Math.PI * r
  let offset = 0
  const arcs = groupCounts.map(({ key, count }) => {
    const proportion = count / totalCount
    const dash = proportion * circumference
    const gap = circumference - dash
    const arcOpacity = highlightGroup && key !== highlightGroup ? 0.3 : 1
    const arc = `<circle r="${r}" cx="${radius}" cy="${radius}" fill="none"
      stroke="${colors[key] ?? DEFAULT_COLOR}" stroke-width="${strokeWidth}"
      stroke-dasharray="${dash.toFixed(1)} ${gap.toFixed(1)}"
      stroke-dashoffset="${(-offset).toFixed(1)}"
      transform="rotate(-90 ${radius} ${radius})"
      opacity="${arcOpacity}"/>`
    offset += dash
    return arc
  })

  const innerR = r - strokeWidth
  const label = totalCount >= 10000
    ? `${Math.round(totalCount / 1000)}k`
    : totalCount >= 1000
      ? `${(totalCount / 1000).toFixed(1)}k`
      : String(totalCount)
  const fontSize = label.length > 3 ? 10 : 12

  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    ${arcs.join('\n    ')}
    <circle r="${innerR}" cx="${radius}" cy="${radius}" fill="rgba(255,255,255,0.85)"/>
    <text x="${radius}" y="${radius}" text-anchor="middle" dominant-baseline="central"
      font-size="${fontSize}" font-weight="600" fill="#374151">${label}</text>
  </svg>`
}

/** Construit l'expression MapLibre match pour colorier les points par groupe */
export function buildColorExpression(colors: Record<string, string>, field: string = 'groupe'): any {
  const pairs: string[] = []
  for (const [group, color] of Object.entries(colors)) {
    pairs.push(group, color)
  }
  // MapLibre 'match' requiert au moins une paire input/output ; sans paires,
  // retourner directement la couleur par défaut comme expression littérale.
  if (pairs.length === 0) return DEFAULT_COLOR
  return ['match', ['get', field], ...pairs, DEFAULT_COLOR]
}

/**
 * Format des features GeoJSON retournées par /api/territoires/points avec clés compressées.
 * Vague 2 T4 : a=an_obs, m=mois_obs, r=cd_ref, g2=group2_inpn, n=nom_vulgaire ; d=date_min au jour
 * (`YYYY-MM-DD`), lue par le panneau de clic seul ; optionnelle, une réponse en cache peut la précéder.
 */
import type { DegradeTerritoire } from '@/lib/territoireVolumeCore'

export interface RawGeoJSON {
  type: 'FeatureCollection'
  features: Array<{
    type: 'Feature'
    geometry: { type: 'Point'; coordinates: [number, number] }
    properties: {
      id: number
      a: number
      m: number
      d?: string
      r: string
      groupe: string
      g2: string
      ordre: string
      famille: string
      nom_scientifique: string
      n: string
    }
  }>
  meta?: {
    truncated: boolean
    returned: number
    limit: number
    /**
     * Story A5 — la route a REFUSÉ de servir les points (volume) ou s'est fait COUPER
     * (ceinture de route). `features` est alors vide **et nommé** : la carte rend un encart
     * explicite, jamais une carte grise sans un mot.
     */
    degrade?: DegradeTerritoire
    /**
     * Story `backlog-sensibilite-5a` (D-R15) : observations diffusées du même périmètre et des
     * mêmes filtres qui ne se dessinent pas (grain autre que `precis`). Dit par
     * `CompteurDiffusionCarte` (story `backlog-sensibilite-7`, AC6). Absent d'une réponse ancienne.
     */
    nb_non_ponctuelles?: number
    /**
     * Le même compteur ventilé en `[an, mois, cd_ref, n]` (grain des VMs zonales) : la carte du
     * territoire filtre ses points côté client, le compteur doit pouvoir suivre ces filtres
     * (arbitrage B4 de la story 5a). `cd_ref` en texte, comme `properties.r`.
     */
    non_ponctuelles?: Array<[number, number, string, number]>
  }
}
