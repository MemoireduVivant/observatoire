// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC6 — défense en profondeur côté API pour le path param `cd_ref`.
 *
 * Story 8-1 (architecture §4.2). La route `/api/especes/[cd_ref]/*` accepte
 * uniquement un entier strictement positif ≤ 9 999 999 (borne TaxRef réelle
 * + safety margin). Tout autre valeur (décimal, négatif, zéro, dépassement,
 * non-string) → null → route répond 400.
 */

import { describe, it, expect } from 'vitest'
import { parseCdRef } from '../validateCdRef'

describe('parseCdRef — défense en profondeur path param cd_ref', () => {
  describe('valeurs valides', () => {
    it('accepte "1"', () => {
      expect(parseCdRef('1')).toBe(1)
    })

    it('accepte "12345" (Lutra lutra)', () => {
      expect(parseCdRef('12345')).toBe(12345)
    })

    it('accepte "60630"', () => {
      expect(parseCdRef('60630')).toBe(60630)
    })

    it('accepte la borne haute "9999999"', () => {
      expect(parseCdRef('9999999')).toBe(9_999_999)
    })
  })

  describe('valeurs invalides', () => {
    it('rejette "abc"', () => {
      expect(parseCdRef('abc')).toBeNull()
    })

    it('rejette "-1"', () => {
      expect(parseCdRef('-1')).toBeNull()
    })

    it('rejette "0"', () => {
      expect(parseCdRef('0')).toBeNull()
    })

    it('rejette "12.5"', () => {
      expect(parseCdRef('12.5')).toBeNull()
    })

    it('rejette "10000000" (au-dessus de la borne)', () => {
      expect(parseCdRef('10000000')).toBeNull()
    })

    it('rejette chaîne vide', () => {
      expect(parseCdRef('')).toBeNull()
    })

    it('rejette une chaîne d’espaces', () => {
      expect(parseCdRef('   ')).toBeNull()
    })
  })

  describe('types non-string', () => {
    it('rejette undefined', () => {
      expect(parseCdRef(undefined)).toBeNull()
    })

    it('rejette un array vide', () => {
      expect(parseCdRef([])).toBeNull()
    })

    it('rejette un array de string', () => {
      expect(parseCdRef(['12345'])).toBeNull()
    })
  })
})
