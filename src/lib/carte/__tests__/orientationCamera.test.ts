// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-orientation-nord-inclinaison (D3) : le seuil et le rythme de la flèche du
 * nord, du bouton « Remettre à plat » et de la mention « Vue inclinée ». Un seul module, pour que
 * les trois ne se contredisent jamais.
 */
import { describe, it, expect } from 'vitest'
import {
  SEUIL_CAMERA_DEG,
  ecartAuNord,
  estInclinee,
  estTournee,
  prochainEtat,
} from '../orientationCamera'

describe('ecartAuNord : la distance au nord, quel que soit le tour (AC1)', () => {
  it('359,9°, 0,1° et -0,1° sont à la même distance du nord', () => {
    expect(ecartAuNord(359.9)).toBeCloseTo(0.1, 9)
    expect(ecartAuNord(0.1)).toBeCloseTo(0.1, 9)
    expect(ecartAuNord(-0.1)).toBeCloseTo(0.1, 9)
  })

  it('le sud est à 180°, des deux côtés', () => {
    expect(ecartAuNord(180)).toBe(180)
    expect(ecartAuNord(-180)).toBe(180)
  })

  it('reste dans [0, 180]', () => {
    expect(ecartAuNord(270)).toBe(90)
    expect(ecartAuNord(-90)).toBe(90)
    expect(ecartAuNord(720)).toBe(0)
    expect(ecartAuNord(-0)).toBe(0)
  })
})

describe('le seuil de 1° (AC2)', () => {
  it('vaut 1', () => {
    expect(SEUIL_CAMERA_DEG).toBe(1)
  })

  it('estTournee : faux jusqu’à 1° inclus, vrai au-delà, des deux côtés du nord', () => {
    for (const b of [0, 0.5, 1, -1, 359.5]) expect(estTournee(b)).toBe(false)
    for (const b of [1.01, -1.01, 7, 358]) expect(estTournee(b)).toBe(true)
  })

  it('estInclinee : faux jusqu’à 1° inclus, vrai au-delà', () => {
    for (const p of [0, 0.3, 1]) expect(estInclinee(p)).toBe(false)
    for (const p of [1.01, 55]) expect(estInclinee(p)).toBe(true)
  })
})

describe('prochainEtat : apparaître à tout moment, disparaître au relâchement (AC3)', () => {
  it.each([
    // courant, prédicat, finDeGeste, attendu
    [false, false, false, false],
    [false, false, true, false],
    [false, true, false, true],
    [false, true, true, true],
    [true, true, false, true],
    [true, true, true, true],
    [true, false, false, true],
    [true, false, true, false],
  ])('courant=%s, prédicat=%s, finDeGeste=%s ⇒ %s', (courant, predicat, finDeGeste, attendu) => {
    expect(prochainEtat(courant, predicat, finDeGeste)).toBe(attendu)
  })
})
