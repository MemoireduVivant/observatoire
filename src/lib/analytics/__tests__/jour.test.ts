// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC1 (story analytics-3, §Décision 3) — grain temporel `Europe/Paris`.
 *
 * ⚠️ Ce module est la SOURCE UNIQUE de la journée de comptage, des DEUX côtés : la rotation
 * du sel de `visitor_hash` (`POST /api/track`) et le `GROUP BY jour` du rollup. Désalignés,
 * le hash tourne au milieu d'une journée de rollup et la même personne compte deux fois.
 */
import { describe, it, expect } from 'vitest'
import { jourParis, moisParis, ANALYTICS_TIMEZONE } from '../jour'

describe('jourParis — la journée de comptage est parisienne, pas UTC', () => {
  it('deux instants encadrant minuit UTC dans la MÊME journée parisienne rendent le même jour', () => {
    // 2026-07-14 23:30 UTC = 2026-07-15 01:30 à Paris (UTC+2 en été)
    // 2026-07-15 00:30 UTC = 2026-07-15 02:30 à Paris → même jour parisien.
    expect(jourParis(new Date('2026-07-14T23:30:00Z'))).toBe('2026-07-15')
    expect(jourParis(new Date('2026-07-15T00:30:00Z'))).toBe('2026-07-15')
  })

  it('bascule bien au minuit PARISIEN (et pas au minuit UTC)', () => {
    // 2026-07-14 21:30 UTC = 23:30 à Paris (encore le 14)
    expect(jourParis(new Date('2026-07-14T21:30:00Z'))).toBe('2026-07-14')
    // 2026-07-14 22:30 UTC = 00:30 le 15 à Paris
    expect(jourParis(new Date('2026-07-14T22:30:00Z'))).toBe('2026-07-15')
  })

  it('gère l’heure d’hiver (UTC+1)', () => {
    // 2026-01-14 23:30 UTC = 2026-01-15 00:30 à Paris.
    expect(jourParis(new Date('2026-01-14T23:30:00Z'))).toBe('2026-01-15')
    expect(jourParis(new Date('2026-01-14T22:30:00Z'))).toBe('2026-01-14')
  })

  it('rend toujours la forme YYYY-MM-DD', () => {
    expect(jourParis(new Date('2026-03-05T12:00:00Z'))).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('moisParis — mois courant de la vitrine', () => {
  it('rend YYYY-MM sur le fuseau parisien', () => {
    expect(moisParis(new Date('2026-07-15T10:00:00Z'))).toBe('2026-07')
    // 2026-06-30 23:30 UTC = 2026-07-01 01:30 à Paris ⇒ déjà juillet.
    expect(moisParis(new Date('2026-06-30T23:30:00Z'))).toBe('2026-07')
  })
})

describe('ANALYTICS_TIMEZONE', () => {
  it('est Europe/Paris — la même constante que le SQL du rollup', () => {
    expect(ANALYTICS_TIMEZONE).toBe('Europe/Paris')
  })
})
