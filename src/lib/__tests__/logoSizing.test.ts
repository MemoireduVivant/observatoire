// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  LOGO_BASE_HEIGHTS,
  LOGO_MARGE_BORNES,
  LOGO_MARGE_DEFAUT,
  LOGO_SCALE_DEFAULT,
  LOGO_SCALE_MAX,
  LOGO_SCALE_MIN,
  logoHeightPx,
  logoPlafondMobilePx,
  resolveLogoMarge,
  resolveLogoScale,
} from '../logoSizing'

describe('resolveLogoScale', () => {
  it('retourne le défaut pour null/undefined', () => {
    expect(resolveLogoScale(undefined)).toBe(LOGO_SCALE_DEFAULT)
    expect(resolveLogoScale(null)).toBe(LOGO_SCALE_DEFAULT)
  })

  it('retourne le défaut pour NaN ou Infinity', () => {
    expect(resolveLogoScale(NaN)).toBe(LOGO_SCALE_DEFAULT)
    expect(resolveLogoScale(Infinity)).toBe(LOGO_SCALE_DEFAULT)
    expect(resolveLogoScale(-Infinity)).toBe(LOGO_SCALE_DEFAULT)
  })

  it('clampe aux bornes', () => {
    expect(resolveLogoScale(0.1)).toBe(LOGO_SCALE_MIN)
    expect(resolveLogoScale(10)).toBe(LOGO_SCALE_MAX)
    expect(resolveLogoScale(-1)).toBe(LOGO_SCALE_MIN)
  })

  it('laisse passer les valeurs valides', () => {
    expect(resolveLogoScale(1)).toBe(1)
    expect(resolveLogoScale(1.5)).toBe(1.5)
    expect(resolveLogoScale(LOGO_SCALE_MIN)).toBe(LOGO_SCALE_MIN)
    expect(resolveLogoScale(LOGO_SCALE_MAX)).toBe(LOGO_SCALE_MAX)
  })
})

describe('logoHeightPx', () => {
  it('retourne la hauteur de base × 1 quand scale absent', () => {
    expect(logoHeightPx('desktop', undefined)).toBe(LOGO_BASE_HEIGHTS.desktop)
    expect(logoHeightPx('mobile', undefined)).toBe(LOGO_BASE_HEIGHTS.mobile)
  })

  it('multiplie correctement la hauteur de base par le scale', () => {
    expect(logoHeightPx('desktop', 2)).toBe(LOGO_BASE_HEIGHTS.desktop * 2)
    expect(logoHeightPx('mobile', 0.75)).toBe(LOGO_BASE_HEIGHTS.mobile * 0.75)
  })

  it('clampe les valeurs hors bornes avant multiplication', () => {
    expect(logoHeightPx('desktop', 99)).toBe(LOGO_BASE_HEIGHTS.desktop * LOGO_SCALE_MAX)
    expect(logoHeightPx('mobile', 0)).toBe(LOGO_BASE_HEIGHTS.mobile * LOGO_SCALE_MIN)
  })
})

// Story backlog-admin-32 (D6) : le slot `header` est parti avec le logo flottant, jamais monté.
describe('LOGO_BASE_HEIGHTS', () => {
  it('ne porte plus que les deux accueils', () => {
    expect(Object.keys(LOGO_BASE_HEIGHTS).sort()).toEqual(['desktop', 'mobile'])
  })
})

// Story backlog-admin-32 (AC1) : la marge minimale entre le logo et le bord de son cadre.
describe('resolveLogoMarge', () => {
  it('bornes et défaut de D4', () => {
    expect(LOGO_MARGE_BORNES).toEqual({ desktop: { min: 4, max: 36 }, mobile: { min: 4, max: 12 } })
    expect(LOGO_MARGE_DEFAUT).toBe(12)
  })

  it('retourne le défaut pour null, undefined, NaN, Infinity', () => {
    for (const slot of ['desktop', 'mobile'] as const) {
      expect(resolveLogoMarge(slot, null)).toBe(LOGO_MARGE_DEFAUT)
      expect(resolveLogoMarge(slot, undefined)).toBe(LOGO_MARGE_DEFAUT)
      expect(resolveLogoMarge(slot, NaN)).toBe(LOGO_MARGE_DEFAUT)
      expect(resolveLogoMarge(slot, Infinity)).toBe(LOGO_MARGE_DEFAUT)
    }
  })

  it('clampe aux bornes du slot (défense en profondeur, le schéma refuse déjà)', () => {
    expect(resolveLogoMarge('desktop', 2)).toBe(4)
    expect(resolveLogoMarge('desktop', 50)).toBe(36)
    expect(resolveLogoMarge('mobile', 2)).toBe(4)
    expect(resolveLogoMarge('mobile', 20)).toBe(12)
  })

  it('laisse passer une valeur dans les bornes', () => {
    expect(resolveLogoMarge('desktop', 8)).toBe(8)
    expect(resolveLogoMarge('desktop', 36)).toBe(36)
    expect(resolveLogoMarge('mobile', 4)).toBe(4)
  })
})

describe('logoPlafondMobilePx', () => {
  it('44 px à la marge par défaut (statu quo), 60 px au plancher', () => {
    expect(logoPlafondMobilePx(12)).toBe(44)
    expect(logoPlafondMobilePx(4)).toBe(60)
    expect(logoPlafondMobilePx(8)).toBe(52)
  })

  it('lit la marge résolue : une valeur absente ou hors bornes ne sort pas du domaine', () => {
    expect(logoPlafondMobilePx(undefined)).toBe(44)
    expect(logoPlafondMobilePx(0)).toBe(60)
    expect(logoPlafondMobilePx(40)).toBe(44)
  })
})
