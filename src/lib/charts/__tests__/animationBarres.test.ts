// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { SEUIL_BARRES_ANIMEES, barresAnimees } from '../animationBarres'

describe('barresAnimees (seuil d\'animation des barres empilées)', () => {
  it('compte une barre par (année × clé), zéros compris, comme Nivo', () => {
    expect(barresAnimees(30, 50)).toBe(true)   // 1 500 barres : au seuil, animé
    expect(barresAnimees(30, 51)).toBe(false)  // 1 530 barres : au-delà, figé
  })

  it('le seuil coupe l\'animation du cas mesuré du gel (272 familles × 27 années = 7 344 barres)', () => {
    expect(barresAnimees(27, 272)).toBe(false)
  })

  it('le seuil garde l\'animation des volumes mesurés sans gel (Abbeville, un ordre riche : 873 barres)', () => {
    expect(barresAnimees(27, 32)).toBe(true)
  })

  it('le seuil est nommé une fois', () => {
    expect(SEUIL_BARRES_ANIMEES).toBe(1500)
  })
})
