// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-6 — GOLDEN/geometry de `arcPath` (arc hand-rollé, `d3-shape` interdit §P2). Fige les
 * cas mordants « prix du hand-roll » : large-arc vs petit, sweep cohérent (aire non nulle), anneau
 * complet non dégénéré, secteur plein central (`innerRadius=0`), largeur nulle → vide. Plus le flip
 * label hémisphère gauche (`labelTransform` pur).
 */
import { describe, it, expect } from 'vitest'
import { arcPath, labelTransform } from '../arcPath'

const TAU = Math.PI * 2

/** Compte les occurrences d'une commande de path (token isolé, précédé d'espace ou en tête). */
function countCmd(d: string, cmd: string): number {
  return d.split(/[\s]/).filter((t) => t.startsWith(cmd) && /[A-Z]/.test(t[0])).length
}

describe('arcPath — secteur annulaire standard', () => {
  it('petit arc (< 180°) → large-arc flag 0, sweep externe 1', () => {
    const d = arcPath({ innerRadius: 10, outerRadius: 20, startAngle: 0, endAngle: 1 })
    // M + A(externe) + L + A(interne) + Z
    expect(countCmd(d, 'M')).toBe(1)
    expect(countCmd(d, 'A')).toBe(2)
    expect(countCmd(d, 'L')).toBe(1)
    expect(d.trim().endsWith('Z')).toBe(true)
    // arc externe : "A20.000,20.000 0 <largeArc> <sweep> x,y" → largeArc=0, sweep=1
    expect(d).toContain('A20.000,20.000 0 0 1 ')
    // arc interne : rayon 10, sweep inverse 0
    expect(d).toContain('A10.000,10.000 0 0 0 ')
  })

  it('grand arc (> 180°) → large-arc flag 1', () => {
    const d = arcPath({ innerRadius: 10, outerRadius: 20, startAngle: 0, endAngle: 4 })
    expect(d).toContain('A20.000,20.000 0 1 1 ')
    expect(d).toContain('A10.000,10.000 0 1 0 ')
  })

  it('golden byte-stable d’un secteur canonique (quart haut-droit)', () => {
    // start=0 (haut), end=π/2 (droite), rayons 10..20.
    const d = arcPath({ innerRadius: 10, outerRadius: 20, startAngle: 0, endAngle: Math.PI / 2 })
    expect(d).toMatchInlineSnapshot(
      `"M0.000,-20.000 A20.000,20.000 0 0 1 20.000,0.000 L10.000,0.000 A10.000,10.000 0 0 0 0.000,-10.000 Z"`
    )
  })

  it('sweep cohérent : le point de départ (haut) diffère du point d’arrivée (aire non nulle)', () => {
    const d = arcPath({ innerRadius: 5, outerRadius: 15, startAngle: 0.2, endAngle: 1.2 })
    // Le M initial et le point après le 1ᵉʳ A ne coïncident pas.
    const m = d.match(/^M([-\d.]+),([-\d.]+)/)!
    const firstArcTarget = d.match(/A15\.000,15\.000 0 \d \d ([-\d.]+),([-\d.]+)/)!
    expect(`${m[1]},${m[2]}`).not.toBe(`${firstArcTarget[1]},${firstArcTarget[2]}`)
  })
})

describe('arcPath — cas dégénérés', () => {
  it('anneau complet (≈ 360°) → 2 demi-arcs externes + 2 internes (jamais un arc unique)', () => {
    const d = arcPath({ innerRadius: 10, outerRadius: 20, startAngle: 0, endAngle: TAU })
    // 2 M (externe + trou), 4 A (2 demi-arcs × 2 cercles), pas de L (aucune pointe centrale).
    expect(countCmd(d, 'M')).toBe(2)
    expect(countCmd(d, 'A')).toBe(4)
    expect(countCmd(d, 'L')).toBe(0)
    // trou intérieur en sens inverse (sweep 0) → donut nonzero.
    expect(d).toContain('A10.000,10.000 0 1 0 ')
  })

  it('disque plein (360° + innerRadius 0) → un seul cercle en 2 demi-arcs, pas de trou', () => {
    const d = arcPath({ innerRadius: 0, outerRadius: 20, startAngle: 0, endAngle: TAU })
    expect(countCmd(d, 'M')).toBe(1)
    expect(countCmd(d, 'A')).toBe(2)
    expect(countCmd(d, 'L')).toBe(0)
  })

  it('secteur plein central (innerRadius 0) → L vers le centre (0,0), un seul arc', () => {
    const d = arcPath({ innerRadius: 0, outerRadius: 20, startAngle: 0, endAngle: 1 })
    expect(countCmd(d, 'A')).toBe(1)
    expect(d).toContain('L0.000,0.000')
    expect(d.trim().endsWith('Z')).toBe(true)
  })

  it('largeur nulle (start === end) → chaîne vide', () => {
    expect(arcPath({ innerRadius: 10, outerRadius: 20, startAngle: 1, endAngle: 1 })).toBe('')
  })

  it('rayon externe nul → chaîne vide', () => {
    expect(arcPath({ innerRadius: 0, outerRadius: 0, startAngle: 0, endAngle: 1 })).toBe('')
  })

  it('angle décroissant (end < start) normalisé → même aire qu’en sens croissant', () => {
    const asc = arcPath({ innerRadius: 10, outerRadius: 20, startAngle: 0, endAngle: 1 })
    const desc = arcPath({ innerRadius: 10, outerRadius: 20, startAngle: 1, endAngle: 0 })
    expect(desc).toBe(asc)
  })
})

describe('labelTransform — position + flip radial', () => {
  it('hémisphère droit (est, midAngle=π/2) → pas de flip', () => {
    const t = labelTransform(Math.PI / 2, 15)
    expect(t.flip).toBe(false)
    // est : x = 15·sin(π/2)=15, y = -15·cos(π/2)=0
    expect(t.x).toBeCloseTo(15, 5)
    expect(t.y).toBeCloseTo(0, 5)
  })

  it('hémisphère gauche (ouest, midAngle=3π/2) → flip 180° (texte lisible)', () => {
    const t = labelTransform((3 * Math.PI) / 2, 15)
    expect(t.flip).toBe(true)
    expect(t.x).toBeCloseTo(-15, 5)
  })

  it('haut (midAngle=0) et bas (midAngle=π) → pas de flip (sin=0)', () => {
    expect(labelTransform(0, 15).flip).toBe(false)
    expect(labelTransform(Math.PI, 15).flip).toBe(false)
  })
})
