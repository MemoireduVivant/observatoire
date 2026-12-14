// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `ticksPour` (story `backlog-mobile-6-axes-lisibles`, AC1) : table des exemples de D2 et D4,
 * propriétés sur une grille de hauteurs et de max, cas limites.
 */
import { describe, it, expect } from 'vitest'
import {
  ticksPour,
  anneesDeLEtendue,
  ECART_MIN_VALEURS_PX,
  ECART_MIN_ANNEES_PX,
  MAX_GRADUATIONS_VALEURS,
} from '../graduations'

const comptage = (max: number) => ({ type: 'lineaire' as const, max, entiers: true })
const annees = (de: number, a: number) => ({ type: 'annees' as const, valeurs: anneesDeLEtendue(de, a) })

describe('ticksPour, axe de valeurs (D2)', () => {
  it.each([
    { hauteur: 310, max: 2400, attendu: [0, 500, 1000, 1500, 2000] },
    { hauteur: 206, max: 55000, attendu: [0, 20000, 40000] },
    { hauteur: 310, max: 3, attendu: [0, 1, 2, 3] },
    { hauteur: 310, max: 0, attendu: [0] },
    { hauteur: 190, max: 2400, attendu: [0, 1000, 2000] },
    { hauteur: 86, max: 2400, attendu: [0, 2000] },
  ])('hauteur $hauteur, max $max → $attendu', ({ hauteur, max, attendu }) => {
    expect(ticksPour(hauteur, comptage(max))).toEqual(attendu)
  })

  it('un même max rend deux densités à deux hauteurs', () => {
    expect(ticksPour(310, comptage(2400)).length).toBeGreaterThan(ticksPour(120, comptage(2400)).length)
  })

  it.each([-5, NaN, Infinity, -Infinity])('max %s → [0]', (max) => {
    expect(ticksPour(310, comptage(max))).toEqual([0])
  })

  it('un domaine non entier accepte un pas décimal, écrit sans résidu flottant', () => {
    expect(ticksPour(310, { type: 'lineaire', max: 0.3, entiers: false })).toEqual([0, 0.1, 0.2, 0.3])
  })

  describe('propriétés sur une grille', () => {
    const hauteurs = [0.5, 40, 79, 80, 120, 160, 206, 250, 280, 310, 500, 900]
    const maxs = [1, 2, 3, 7, 9, 10, 11, 49, 99, 101, 999, 2400, 2437, 55000, 1_234_567]
    for (const h of hauteurs) {
      for (const max of maxs) {
        it(`h=${h} max=${max}`, () => {
          const t = ticksPour(h, comptage(max))
          expect(t[0]).toBe(0)
          expect(t.length).toBeLessThanOrEqual(MAX_GRADUATIONS_VALEURS)
          expect(new Set(t).size).toBe(t.length)
          expect(t.every(Number.isInteger)).toBe(true)
          expect(t[t.length - 1]).toBeLessThanOrEqual(max)
          if (t.length > 2) {
            const pas = t[1] - t[0]
            expect((pas / max) * h).toBeGreaterThanOrEqual(ECART_MIN_VALEURS_PX)
          }
        })
      }
    }
  })
})

describe('ticksPour, axe des années (D4)', () => {
  it('26 années à 290 px → une année sur 5, 6 étiquettes', () => {
    expect(ticksPour(290, annees(2000, 2025))).toEqual([2000, 2005, 2010, 2015, 2020, 2025])
  })

  it('26 années à 1 000 px → toutes les années', () => {
    expect(ticksPour(1000, annees(2000, 2025))).toEqual(anneesDeLEtendue(2000, 2025))
  })

  it('une seule année → elle-même', () => {
    expect(ticksPour(290, { type: 'annees', valeurs: [2013] })).toEqual([2013])
  })

  it('aucune année → []', () => {
    expect(ticksPour(290, { type: 'annees', valeurs: [] })).toEqual([])
  })

  it('aucun multiple de k dans les valeurs → la première année, jamais un axe muet', () => {
    expect(ticksPour(20, { type: 'annees', valeurs: [2001, 2003] })).toEqual([2001])
  })

  it('une année absente ne rapproche pas deux étiquettes à moins de k positions', () => {
    // k = 5 (26 × 36 / 290). 2005 manque : 2000 et 2010 seraient à 5 positions, 2010 et 2012… pas
    // multiple. On vérifie l'écart en positions de toutes les étiquettes retenues.
    const valeurs = anneesDeLEtendue(1996, 2022).filter((a) => a !== 2005)
    const t = ticksPour(290, { type: 'annees', valeurs })
    const idx = t.map((a) => valeurs.indexOf(a))
    for (let i = 1; i < idx.length; i++) expect(idx[i] - idx[i - 1]).toBeGreaterThanOrEqual(5)
  })

  it.each([60, 120, 290, 390, 550, 1000, 1200])('écart ≥ %s px entre deux étiquettes voisines', (largeur) => {
    const valeurs = anneesDeLEtendue(1980, 2025)
    const t = ticksPour(largeur, { type: 'annees', valeurs })
    const bande = largeur / valeurs.length
    for (let i = 1; i < t.length; i++) {
      const ecart = (valeurs.indexOf(t[i]) - valeurs.indexOf(t[i - 1])) * bande
      expect(ecart).toBeGreaterThanOrEqual(ECART_MIN_ANNEES_PX)
    }
    expect(new Set(t).size).toBe(t.length)
  })
})

describe('ticksPour, longueur dégénérée', () => {
  it.each([0, -10, NaN])('longueur %s → []', (l) => {
    expect(ticksPour(l, comptage(2400))).toEqual([])
    expect(ticksPour(l, annees(2000, 2025))).toEqual([])
  })
})

describe('anneesDeLEtendue', () => {
  it('bornes incluses', () => expect(anneesDeLEtendue(2019, 2021)).toEqual([2019, 2020, 2021]))
  it('étendue inversée ou non finie → []', () => {
    expect(anneesDeLEtendue(2021, 2019)).toEqual([])
    expect(anneesDeLEtendue(NaN, 2019)).toEqual([])
  })
})
