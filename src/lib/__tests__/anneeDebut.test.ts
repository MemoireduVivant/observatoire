// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { normaliserAnneeDebut, ANNEE_DEBUT_MIN, ANNEE_DEBUT_MAX } from '../anneeDebut'

// Story backlog-admin-03 (AC1) — la normalisation de `features.default_year_start`, lue dans
// la configuration EFFECTIVE (preview compris) par les deux pages fiche.

describe('normaliserAnneeDebut()', () => {
  it('un entier dans les bornes passe tel quel', () => {
    expect(normaliserAnneeDebut(2015)).toBe(2015)
    expect(normaliserAnneeDebut(ANNEE_DEBUT_MIN)).toBe(ANNEE_DEBUT_MIN)
    expect(normaliserAnneeDebut(ANNEE_DEBUT_MAX)).toBe(ANNEE_DEBUT_MAX)
  })

  it('null et absent → null (aucun défaut, statu quo)', () => {
    expect(normaliserAnneeDebut(null)).toBeNull()
    expect(normaliserAnneeDebut(undefined)).toBeNull()
  })

  it('une chaîne → null, même numérique', () => {
    expect(normaliserAnneeDebut('2015')).toBeNull()
    expect(normaliserAnneeDebut('')).toBeNull()
  })

  it('hors bornes → null', () => {
    expect(normaliserAnneeDebut(ANNEE_DEBUT_MIN - 1)).toBeNull()
    expect(normaliserAnneeDebut(ANNEE_DEBUT_MAX + 1)).toBeNull()
    expect(normaliserAnneeDebut(0)).toBeNull()
    expect(normaliserAnneeDebut(-2015)).toBeNull()
  })

  it('un flottant → null', () => {
    expect(normaliserAnneeDebut(2015.5)).toBeNull()
    expect(normaliserAnneeDebut(Number.NaN)).toBeNull()
    expect(normaliserAnneeDebut(Number.POSITIVE_INFINITY)).toBeNull()
  })

  it('les bornes sont celles du schéma d’écriture (1900, 2100)', () => {
    expect([ANNEE_DEBUT_MIN, ANNEE_DEBUT_MAX]).toEqual([1900, 2100])
  })
})
