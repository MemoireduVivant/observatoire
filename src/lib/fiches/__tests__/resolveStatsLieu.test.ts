// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-8-lieu-pluriel-fiche` (AC1, AC5) : `resolveStatsLieu` rend le lieu
 * du re-fetch stats sous sa forme plurielle `{ type, codes[] }`, UN SEUL type par sélection.
 */
import { describe, it, expect } from 'vitest'
import { resolveStatsLieu, type AvailableTerritoire } from '../selectors'

const DISPO: AvailableTerritoire[] = [
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Amiens' },
  { type_territoire: 'com', code_zone: '80100', nom_zone: 'Abbeville' },
  { type_territoire: 'epci', code_zone: '200070035', nom_zone: 'CA Amiens Métropole' },
]

describe('resolveStatsLieu', () => {
  it('aucun lieu → null', () => {
    expect(resolveStatsLieu(null, DISPO)).toBeNull()
    expect(resolveStatsLieu([], DISPO)).toBeNull()
    expect(resolveStatsLieu(undefined, DISPO)).toBeNull()
  })

  it('un seul code connu → cas particulier, codes de longueur 1 (AC1)', () => {
    expect(resolveStatsLieu('80021', DISPO)).toEqual({ type: 'com', codes: ['80021'] })
  })

  it('code inconnu sans type déclaré → null (comportement d’avant la story)', () => {
    expect(resolveStatsLieu('99999', DISPO)).toBeNull()
  })

  it('plusieurs codes d’un même type → tous transmis, dans l’ordre', () => {
    expect(resolveStatsLieu(['80100', '80021'], DISPO)).toEqual({ type: 'com', codes: ['80100', '80021'] })
  })

  it('types mêlés sans type déclaré → le type du premier code, les autres types écartés (AC5)', () => {
    expect(resolveStatsLieu(['80021', '200070035', '80100'], DISPO)).toEqual({ type: 'com', codes: ['80021', '80100'] })
  })

  it('type déclaré (lien partagé, héritage) → codes pris tels quels, même hors matière chargée', () => {
    // Fiche `tooLarge` : la matière de zone n'est pas servie, `available` est vide. Le type porté
    // par l'état suffit à interroger la bonne VM.
    expect(resolveStatsLieu(['80021', '80100'], [], 'com')).toEqual({ type: 'com', codes: ['80021', '80100'] })
  })

  it('type déclaré → départage un code qui existerait sous deux types', () => {
    const collision: AvailableTerritoire[] = [
      { type_territoire: 'znieff', code_zone: '220013445', nom_zone: 'Marais' },
    ]
    expect(resolveStatsLieu('220013445', collision, 'epci')).toEqual({ type: 'epci', codes: ['220013445'] })
  })

  it('codes dédoublonnés', () => {
    expect(resolveStatsLieu(['80021', '80021'], DISPO)).toEqual({ type: 'com', codes: ['80021'] })
  })
})
