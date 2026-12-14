// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — scripts/backfill_choropleth_ramp.ts (story backlog-choropleth-e).
 *
 * Couvre UNIQUEMENT la fonction PURE d'interpolation (aucun appel DB — l'import ne doit
 * pas ouvrir de pool). Le backfill transforme chaque `[color_start, color_end]` legacy en
 * rampe 5 stops via le MÊME interpolateur que `RampPicker` mode « Personnalisé »
 * (`generateColorRamp(5, [start, end])`).
 */
import { describe, it, expect } from 'vitest'
import { rampFromEndpoints } from '../backfill_choropleth_ramp'

const HEX = /^#[0-9a-f]{6}$/i

describe('rampFromEndpoints', () => {
  it('produit exactement 5 stops (contrat quantileBreaks / CHOROPLETH_RAMPS)', () => {
    expect(rampFromEndpoints('#edf8e9', '#006d2c')).toHaveLength(5)
  })

  it('préserve les extrémités : stop[0] = start, stop[4] = end', () => {
    const ramp = rampFromEndpoints('#edf8e9', '#006d2c')
    expect(ramp[0]).toBe('#edf8e9')
    expect(ramp[4]).toBe('#006d2c')
  })

  it('tous les stops sont au format hex #rrggbb', () => {
    for (const c of rampFromEndpoints('#eff3ff', '#084594')) {
      expect(c).toMatch(HEX)
    }
  })

  it('interpole linéairement — le stop médian est à mi-chemin des extrémités', () => {
    // #000000 → #ffffff : le milieu (i=2/4=0.5) doit être ~#808080 (128 arrondi).
    const ramp = rampFromEndpoints('#000000', '#ffffff')
    expect(ramp[2]).toBe('#808080')
  })
})
