// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { ChartRenderMode } from '@/lib/chartMargins'

/**
 * Story `spec-export-png-sans-infobulle` — **les décorations de survol ne doivent rien laisser dans
 * un export.** Point unique de vérité, partagé par tous les graphiques concernés : la règle est une
 * décision produit (« un export ne montre pas la trace du pointeur »), pas un détail par chart.
 *
 * ## Pourquoi un gate au RENDU, et pas un filtre à la sérialisation
 *
 * L'infobulle est filtrée à la capture (`exportCaptureFilter.ts`) parce qu'elle est un `<div>` HTML,
 * frère du `<svg>`. **Le crosshair, lui, est un `<line>` À L'INTÉRIEUR du SVG — et il est hors
 * d'atteinte de tout `filter`** : `html-to-image` clone les éléments SVG en PROFONDEUR
 * (`cloneSingleNode` → `node.cloneNode(isSVGElement(node))`) puis `cloneChildren` **retourne
 * immédiatement** sur un SVG. Le prédicat de filtrage n'est donc JAMAIS appelé sur les descendants
 * d'un `<svg>`. Vérifié contre la lib, et verrouillé par un test de caractérisation dans
 * `src/utils/__tests__/exportCaptureFilter.test.tsx`.
 *
 * ⛔ **Ne pas re-tenter le filtrage pour quoi que ce soit qui vit dans le SVG** (crosshair, secteur
 * actif, point agrandi, bande de slice) : le prédicat serait du code mort, ses tests unitaires
 * passeraient au vert isolément, et le bug resterait visible à l'écran. C'est exactement l'erreur
 * commise le 2026-08-03, révélée par un export de « Phénologie mensuelle · Abancourt ».
 *
 * ## Ce que ce gate ne peut pas résoudre
 *
 * Ce qui est **géométrique** et non structurel — `activeOuterRadiusOffset` de `PieGroupes` détache
 * le secteur survolé — ne disparaît que si l'état de survol lui-même est neutralisé. Ce gate ne
 * traite que les décorations pilotées par une prop.
 */
export function showHoverDecorations(mode: ChartRenderMode): boolean {
  return mode !== 'export-capture'
}
