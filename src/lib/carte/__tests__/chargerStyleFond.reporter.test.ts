// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le report des contours au changement de fond (story `backlog-contours-4`, D4-13) : la source et
 * ses couches passent de l'ancien style au nouveau, le diff de `setStyle` les garde, leurs
 * `feature-state` survivent (spike `backlog-contours-2`, D1c).
 */
import { describe, expect, it } from 'vitest'
import type * as maplibregl from 'maplibre-gl'
import { chargerStyleFond, reporterDuStyle } from '../chargerStyleFond'

const REPORT = { sources: ['communes'], couches: ['communes-fill', 'communes-line', 'communes-line-selected', 'communes-choropleth'] }

const ancien = (): maplibregl.StyleSpecification => ({
  version: 8,
  sources: {
    fond_a: { type: 'vector', url: 'https://a' },
    communes: { type: 'vector', tiles: ['https://obs/api/territoires/tuiles/{z}/{x}/{y}/?type=com&v=1-a'], minzoom: 3, maxzoom: 12 },
  },
  layers: [
    { id: 'fond-a', type: 'background' },
    { id: 'communes-fill', type: 'fill', source: 'communes', 'source-layer': 'zones' },
    { id: 'communes-choropleth', type: 'fill', source: 'communes', 'source-layer': 'zones' },
    { id: 'communes-line', type: 'line', source: 'communes', 'source-layer': 'zones' },
    { id: 'communes-line-selected', type: 'line', source: 'communes', 'source-layer': 'zones' },
    { id: 'building-3d', type: 'fill-extrusion', source: 'fond_a', 'source-layer': 'building' },
  ],
})
const nouveau = (): maplibregl.StyleSpecification => ({
  version: 8,
  sources: { fond_b: { type: 'vector', url: 'https://b' } },
  layers: [{ id: 'fond-b', type: 'background' }],
})

describe('reporterDuStyle', () => {
  it('source et couches nommées à la fin du nouveau style, dans leur ordre d’origine', () => {
    const s = reporterDuStyle(ancien(), nouveau(), REPORT)
    expect(Object.keys(s.sources)).toEqual(['fond_b', 'communes'])
    expect(s.sources.communes).toEqual(ancien().sources.communes)
    expect(s.layers.map((l) => l.id)).toEqual(['fond-b', 'communes-fill', 'communes-choropleth', 'communes-line', 'communes-line-selected'])
  })

  it('rien d’autre n’est reporté (bâtiments 3D, source du fond précédent)', () => {
    const s = reporterDuStyle(ancien(), nouveau(), REPORT)
    expect(s.sources.fond_a).toBeUndefined()
    expect(s.layers.find((l) => l.id === 'building-3d')).toBeUndefined()
  })

  it('premier chargement, ou rien à reporter : le style suivant, inchangé', () => {
    const n = nouveau()
    expect(reporterDuStyle(undefined, n, REPORT)).toBe(n)
    expect(reporterDuStyle(nouveau(), n, REPORT)).toBe(n)
  })

  it('pur : le style suivant n’est pas muté', () => {
    const n = nouveau()
    reporterDuStyle(ancien(), n, REPORT)
    expect(n).toEqual(nouveau())
  })
})

describe('chargerStyleFond, option reporter', () => {
  const carte = () => {
    const appels: Array<{ options: { transformStyle: (p: unknown, s: unknown) => maplibregl.StyleSpecification } }> = []
    return {
      appels,
      setStyle: (_style: unknown, options: never) => { appels.push({ options }) },
      on: () => {},
      off: () => {},
    }
  }

  it('le transformStyle reporte quand l’option est passée', () => {
    const c = carte()
    chargerStyleFond(c as never, 'positron', {}, '', { reporter: REPORT })
    const s = c.appels[0].options.transformStyle(ancien(), nouveau())
    expect(s.layers.map((l) => l.id)).toContain('communes-line-selected')
  })

  it('sans l’option, rien n’est reporté (ObsMap, EspeceMap, aperçu, mode GeoJSON)', () => {
    const c = carte()
    chargerStyleFond(c as never, 'positron', {}, '')
    const s = c.appels[0].options.transformStyle(ancien(), nouveau())
    expect(s.sources.communes).toBeUndefined()
  })
})
