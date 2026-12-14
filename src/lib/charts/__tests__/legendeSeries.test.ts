// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { legendeAffichee, legendeSeries } from '../legendeSeries'

const LEGENDE = { anchor: 'bottom-right', translateX: 160 }
const RESERVE = { cote: 'right' as const, avec: 180, sans: 20 }

describe('legendeAffichee (D1)', () => {
  it('au moins deux séries : la légende distingue, elle reste', () => {
    expect(legendeAffichee(2, false)).toBe(true)
    expect(legendeAffichee(272, false)).toBe(true)
  })

  it('une série inerte : la légende ne distingue rien, elle part', () => {
    expect(legendeAffichee(1, false)).toBe(false)
  })

  it('une série cliquable : la légende est un geste, elle reste', () => {
    expect(legendeAffichee(1, true)).toBe(true)
  })

  it('aucune série : rien à légender, geste ou non', () => {
    expect(legendeAffichee(0, false)).toBe(false)
    expect(legendeAffichee(0, true)).toBe(false)
  })
})

describe('legendeSeries (D3, D4)', () => {
  it('mono-série inerte : légende vide et marge libérée', () => {
    const r = legendeSeries({ nbSeries: 1, geste: false, legende: LEGENDE, reserve: RESERVE })
    expect(r.legends).toEqual([])
    expect(r.marge).toEqual({ right: 20 })
  })

  it('multi-série : la config de légende passe telle quelle, la marge garde sa réserve', () => {
    const r = legendeSeries({ nbSeries: 3, geste: false, legende: LEGENDE, reserve: RESERVE })
    expect(r.legends).toHaveLength(1)
    expect(r.legends[0]).toBe(LEGENDE)
    expect(r.marge).toEqual({ right: 180 })
  })

  it('mono-série avec geste : légende et réserve conservées', () => {
    const r = legendeSeries({ nbSeries: 1, geste: true, legende: LEGENDE, reserve: RESERVE })
    expect(r.legends).toEqual([LEGENDE])
    expect(r.marge).toEqual({ right: 180 })
  })

  it('sans réserve (la marge porte autre chose, radar) : aucun override, quel que soit le compte', () => {
    expect(legendeSeries({ nbSeries: 1, geste: false, legende: LEGENDE }).marge).toEqual({})
    expect(legendeSeries({ nbSeries: 3, geste: false, legende: LEGENDE }).marge).toEqual({})
    expect(legendeSeries({ nbSeries: 1, geste: false, legende: LEGENDE }).legends).toEqual([])
  })

  it('réserve en bas : le côté est respecté', () => {
    const bas = { cote: 'bottom' as const, avec: 70, sans: 40 }
    expect(legendeSeries({ nbSeries: 2, geste: false, legende: LEGENDE, reserve: bas }).marge).toEqual({ bottom: 70 })
    expect(legendeSeries({ nbSeries: 1, geste: false, legende: LEGENDE, reserve: bas }).marge).toEqual({ bottom: 40 })
  })

  it('bump : la réserve compacte (80) compose avec la règle, la marge libérée reste 20', () => {
    const compact = { cote: 'right' as const, avec: 80, sans: 20 }
    expect(legendeSeries({ nbSeries: 5, geste: false, legende: LEGENDE, reserve: compact }).marge).toEqual({ right: 80 })
    expect(legendeSeries({ nbSeries: 1, geste: false, legende: LEGENDE, reserve: compact }).marge).toEqual({ right: 20 })
  })
})
