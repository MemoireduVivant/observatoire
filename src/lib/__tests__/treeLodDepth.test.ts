// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { BASE_RENDER_DEPTH, MAX_RENDER_DEPTH, renderDepthAtZoom } from '../treeLodDepth'

describe('treeLodDepth — renderDepthAtZoom (LOD focus-only, D-Q2)', () => {
  it('vue d’ensemble (dézoomé) → profondeur de base N=3', () => {
    expect(renderDepthAtZoom(0.15)).toBe(BASE_RENDER_DEPTH)
    expect(renderDepthAtZoom(0.9)).toBe(3)
  })

  it('zoom au-delà du 1er seuil → N=4', () => {
    expect(renderDepthAtZoom(1.0)).toBe(4)
    expect(renderDepthAtZoom(1.4)).toBe(4)
  })

  it('zoom au-delà du 2e seuil → N=5 (lecture fine)', () => {
    expect(renderDepthAtZoom(1.6)).toBe(MAX_RENDER_DEPTH)
    expect(renderDepthAtZoom(4)).toBe(5)
  })

  it('monotone croissant : zoomer ne réduit jamais la profondeur', () => {
    let prev = 0
    for (let s = 0.1; s <= 4; s += 0.1) {
      const d = renderDepthAtZoom(s)
      expect(d).toBeGreaterThanOrEqual(prev)
      prev = d
    }
  })

  it('toujours borné [3, 5] ; scale non fini (NaN/Infinity) → base', () => {
    expect(renderDepthAtZoom(NaN)).toBe(BASE_RENDER_DEPTH)
    expect(renderDepthAtZoom(Infinity)).toBe(BASE_RENDER_DEPTH) // non fini → base (jamais de NaN)
    expect(renderDepthAtZoom(100)).toBe(MAX_RENDER_DEPTH)
    expect(renderDepthAtZoom(100)).toBeLessThanOrEqual(MAX_RENDER_DEPTH)
  })
})
