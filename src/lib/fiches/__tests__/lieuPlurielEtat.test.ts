// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-8-lieu-pluriel-fiche` (AC1, AC5) : le TYPE du lieu dans l'état de
 * la fiche. Un seul type par sélection ; le toggle de l'axe `geographic` reste celui d'avant
 * (`reduceByMode`, mode `multi`) ; le type est vidé avec le lieu ; `filterRows` le respecte.
 */
import { describe, it, expect } from 'vitest'
import { reduceFicheFilterEvent, EMPTY_FICHE_FILTERS } from '../filterEngine'
import { filterRows } from '../selectors'
import { createFicheStore } from '@/store/ficheStore'
import type { FicheFilterState } from '../types'

const geo = (value: string, typeLieu?: string) =>
  ({ axis: 'geographic', value, source: 'test', ...(typeLieu ? { typeLieu } : {}) }) as const

describe('reduceFicheFilterEvent — axe geographic et son type', () => {
  it('NON-RÉGRESSION : un événement sans type sur un état sans type ne pose aucune clé `typeLieu`', () => {
    const next = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS }, geo('80021'))
    expect(next.geographic).toBe('80021')
    expect('typeLieu' in next).toBe(false)
  })

  it('un événement typé pose le type', () => {
    const next = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS }, geo('80021', 'com'))
    expect(next).toMatchObject({ geographic: '80021', typeLieu: 'com' })
  })

  it('état hérité sans type + événement typé : le code typé REMPLACE (jamais un mélange de types)', () => {
    const next = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS, geographic: '80021' }, geo('200070035', 'epci'))
    expect(next).toMatchObject({ geographic: '200070035', typeLieu: 'epci' })
  })

  it('même type → toggle multi d’avant la story (ajout, puis retrait au re-clic)', () => {
    let s: FicheFilterState = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS }, geo('80021', 'com'))
    s = reduceFicheFilterEvent(s, geo('80100', 'com'))
    expect(s).toMatchObject({ geographic: ['80021', '80100'], typeLieu: 'com' })
    s = reduceFicheFilterEvent(s, geo('80021', 'com'))
    expect(s).toMatchObject({ geographic: '80100', typeLieu: 'com' })
  })

  it('AC5 : un lieu d’un AUTRE type remplace la sélection (jamais une commune et son EPCI ensemble)', () => {
    let s: FicheFilterState = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS }, geo('80021', 'com'))
    s = reduceFicheFilterEvent(s, geo('80100', 'com'))
    s = reduceFicheFilterEvent(s, geo('200070035', 'epci'))
    expect(s).toMatchObject({ geographic: '200070035', typeLieu: 'epci' })
  })

  it('retirer le dernier lieu vide aussi le type', () => {
    let s: FicheFilterState = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS }, geo('80021', 'com'))
    s = reduceFicheFilterEvent(s, geo('80021'))
    expect(s.geographic).toBeNull()
    expect(s.typeLieu).toBeNull()
  })

  it('un événement sans type (pastille) garde le type courant', () => {
    let s: FicheFilterState = { ...EMPTY_FICHE_FILTERS, geographic: ['80021', '80100'], typeLieu: 'com' }
    s = reduceFicheFilterEvent(s, geo('80100'))
    expect(s).toMatchObject({ geographic: '80021', typeLieu: 'com' })
  })
})

describe('filterRows — le type du lieu départage les codes (AC1, AC5)', () => {
  const rows = [
    { type_territoire: 'epci', code_zone: '220013445', an_obs: 2020, mois_obs: 5, nb_obs: 7 },
    { type_territoire: 'znieff', code_zone: '220013445', an_obs: 2020, mois_obs: 5, nb_obs: 3 },
    { type_territoire: 'com', code_zone: '80021', an_obs: 2020, mois_obs: 5, nb_obs: 2 },
  ]

  it('sans type : comportement d’avant la story (le code seul)', () => {
    const r = filterRows(rows, { ...EMPTY_FICHE_FILTERS, geographic: '220013445' })
    expect(r.map((x) => x.nb_obs)).toEqual([7, 3])
  })

  it('avec type : seules les lignes de ce type', () => {
    const r = filterRows(rows, { ...EMPTY_FICHE_FILTERS, geographic: '220013445', typeLieu: 'znieff' })
    expect(r.map((x) => x.nb_obs)).toEqual([3])
  })

  it('plusieurs lieux typés : union, somme des zones (Q3 option A)', () => {
    const plus = [...rows, { type_territoire: 'com', code_zone: '80100', an_obs: 2021, mois_obs: 6, nb_obs: 4 }]
    const r = filterRows(plus, { ...EMPTY_FICHE_FILTERS, geographic: ['80021', '80100'], typeLieu: 'com' })
    expect(r.reduce((a, x) => a + x.nb_obs, 0)).toBe(6)
  })

  it('un type sans lieu ne contraint rien', () => {
    expect(filterRows(rows, { ...EMPTY_FICHE_FILTERS, geographic: null, typeLieu: 'com' })).toHaveLength(3)
  })
})

describe('store fiche — `resetGeographic` vide le type', () => {
  it('lieu et type effacés ensemble', () => {
    const store = createFicheStore({ filters: { ...EMPTY_FICHE_FILTERS, geographic: ['80021', '80100'], typeLieu: 'com' } })
    store.getState().resetGeographic()
    expect(store.getState().filters.geographic).toBeNull()
    expect(store.getState().filters.typeLieu ?? null).toBeNull()
  })
})
