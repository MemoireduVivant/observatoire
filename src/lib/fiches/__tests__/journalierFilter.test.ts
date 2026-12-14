// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests pure fn TEMPORELLE `filterJournalierTemporal` (story 18-59, AC1) — hors-React, hors-DOM.
 *
 * Décode mois/année depuis `date_iso` (`YYYY-MM-DD`). Sémantique : listes vides ⇒ identité ;
 * mois × années = intersection (ET) ; OR intra-axe. Aligné `filterRows` (axe vide ne contraint pas).
 */
import { describe, it, expect } from 'vitest'
import {
  filterJournalierTemporal,
  moisSetFromTemporal,
  type JournalierPoint,
} from '../journalierFilter'

const J: JournalierPoint[] = [
  { date_iso: '2023-01-15', nb_obs: 1 }, // janv 2023
  { date_iso: '2023-06-10', nb_obs: 5 }, // juin 2023
  { date_iso: '2024-06-02', nb_obs: 3 }, // juin 2024
  { date_iso: '2024-12-25', nb_obs: 7 }, // déc 2024
]

describe('filterJournalierTemporal — identité', () => {
  it('listes vides ⇒ tous les points (copie, pas la même référence)', () => {
    const out = filterJournalierTemporal(J, { selectedMois: [], selectedAnnees: [] })
    expect(out).toEqual(J)
    expect(out).not.toBe(J)
  })

  it('tableau vide ⇒ []', () => {
    expect(filterJournalierTemporal([], { selectedMois: [6], selectedAnnees: [2024] })).toEqual([])
  })
})

describe('filterJournalierTemporal — axe mois (OR intra-axe)', () => {
  it('un seul mois ⇒ ne garde que ce mois (toutes années)', () => {
    const out = filterJournalierTemporal(J, { selectedMois: [6], selectedAnnees: [] })
    expect(out.map((p) => p.date_iso)).toEqual(['2023-06-10', '2024-06-02'])
  })

  it('plusieurs mois ⇒ union des mois', () => {
    const out = filterJournalierTemporal(J, { selectedMois: [1, 12], selectedAnnees: [] })
    expect(out.map((p) => p.date_iso)).toEqual(['2023-01-15', '2024-12-25'])
  })
})

describe('filterJournalierTemporal — axe années (OR intra-axe)', () => {
  it('une année ⇒ ne garde que cette année (tous mois)', () => {
    const out = filterJournalierTemporal(J, { selectedMois: [], selectedAnnees: [2024] })
    expect(out.map((p) => p.date_iso)).toEqual(['2024-06-02', '2024-12-25'])
  })
})

describe('filterJournalierTemporal — intersection mois ET années', () => {
  it('mois=6 ET année=2024 ⇒ un seul point', () => {
    const out = filterJournalierTemporal(J, { selectedMois: [6], selectedAnnees: [2024] })
    expect(out.map((p) => p.date_iso)).toEqual(['2024-06-02'])
  })

  it('combinaison sans recouvrement ⇒ []', () => {
    const out = filterJournalierTemporal(J, { selectedMois: [1], selectedAnnees: [2024] })
    expect(out).toEqual([])
  })

  it('ne mute pas l\'entrée', () => {
    const snapshot = J.map((p) => ({ ...p }))
    filterJournalierTemporal(J, { selectedMois: [6], selectedAnnees: [2024] })
    expect(J).toEqual(snapshot)
  })
})

describe('filterJournalierTemporal — borne année (cadrage « Depuis N »)', () => {
  it('borne min seule ⇒ retire les années antérieures', () => {
    const out = filterJournalierTemporal(J, { selectedMois: [], selectedAnnees: [], annee: { min: 2024, max: null } })
    expect(out.map((p) => p.date_iso)).toEqual(['2024-06-02', '2024-12-25'])
  })

  it('borne max seule ⇒ retire les années postérieures', () => {
    const out = filterJournalierTemporal(J, { selectedMois: [], selectedAnnees: [], annee: { min: null, max: 2023 } })
    expect(out.map((p) => p.date_iso)).toEqual(['2023-01-15', '2023-06-10'])
  })

  it('borne { null, null } ⇒ identité', () => {
    const out = filterJournalierTemporal(J, { selectedMois: [], selectedAnnees: [], annee: { min: null, max: null } })
    expect(out).toEqual(J)
  })

  it('borne ET mois ⇒ intersection', () => {
    const out = filterJournalierTemporal(J, { selectedMois: [6], selectedAnnees: [], annee: { min: 2024, max: null } })
    expect(out.map((p) => p.date_iso)).toEqual(['2024-06-02'])
  })
})

describe('moisSetFromTemporal — normalisation de l\'axe temporal du store', () => {
  it('null/undefined ⇒ [] (identité)', () => {
    expect(moisSetFromTemporal(null)).toEqual([])
    expect(moisSetFromTemporal(undefined)).toEqual([])
  })
  it('nombre simple ⇒ [n]', () => {
    expect(moisSetFromTemporal(6)).toEqual([6])
  })
  it('tableau ⇒ tel quel', () => {
    expect(moisSetFromTemporal([3, 6])).toEqual([3, 6])
  })
})
