// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { MOIS_COURTS, MOIS_LONGS } from '../moisLibelles'

describe('moisLibelles (backlog-mobile-3, D8, D9)', () => {
  it('douze mois, index 0 = janvier', () => {
    expect(MOIS_COURTS).toHaveLength(12)
    expect(MOIS_LONGS).toHaveLength(12)
    expect(MOIS_COURTS[0]).toBe('Jan')
    expect(MOIS_LONGS[11]).toBe('Décembre')
  })

  it('mois courts = variante B, identité de données de la rose (au caractère près)', () => {
    expect(MOIS_COURTS).toEqual(['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'])
  })

  it('les tableaux sont figés', () => {
    expect(Object.isFrozen(MOIS_COURTS)).toBe(true)
    expect(Object.isFrozen(MOIS_LONGS)).toBe(true)
  })
})
