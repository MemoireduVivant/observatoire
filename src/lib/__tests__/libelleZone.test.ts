// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-communes-homonymes-departement` (AC2) : le libellé d'une zone homonyme.
 *
 * Le SQL (`scripts/create_web_zones_referentiel.sql`) rend des faits, ce noyau les met en forme.
 */
import { describe, expect, it } from 'vitest'
import { libelleZone } from '../libelleZone'

describe('libelleZone', () => {
  it('nom non ambigu : le nom seul, même avec un département connu', () => {
    expect(libelleZone({ nom: 'Amiens', depNom: 'Somme', nomAmbigu: false, code: '80021' })).toBe('Amiens')
  })

  it('ambigu avec un département : « Abancourt (Nord) »', () => {
    expect(libelleZone({ nom: 'Abancourt', depNom: 'Nord', nomAmbigu: true, code: '59001' })).toBe('Abancourt (Nord)')
    expect(libelleZone({ nom: 'Abancourt', depNom: 'Oise', nomAmbigu: true, code: '60001' })).toBe('Abancourt (Oise)')
  })

  it('ambigu sans département (commune belge, référentiel sans DEP) : le code', () => {
    expect(libelleZone({ nom: 'Abancourt', depNom: null, nomAmbigu: true, code: '59001' })).toBe('Abancourt (59001)')
    expect(libelleZone({ nom: 'Abancourt', depNom: undefined, nomAmbigu: true, code: '59001' })).toBe('Abancourt (59001)')
  })

  it('ambigu et homonyme dans le même département : le département puis le code', () => {
    expect(
      libelleZone({ nom: 'Romelaere', depNom: 'Pas-de-Calais', nomAmbigu: true, depAmbigu: true, code: 'ens62_144' }),
    ).toBe('Romelaere (Pas-de-Calais, ens62_144)')
  })

  it('jamais de parenthèses vides', () => {
    // Département blanc : traité comme absent.
    expect(libelleZone({ nom: 'Abancourt', depNom: '  ', nomAmbigu: true, code: '59001' })).toBe('Abancourt (59001)')
    // Ni département ni code : le nom seul.
    expect(libelleZone({ nom: 'Abancourt', depNom: null, nomAmbigu: true, code: '' })).toBe('Abancourt')
    expect(libelleZone({ nom: 'Abancourt', depNom: '', nomAmbigu: true, depAmbigu: true, code: ' ' })).toBe('Abancourt')
    // Homonyme dans le département sans code : le département seul.
    expect(libelleZone({ nom: 'Abancourt', depNom: 'Nord', nomAmbigu: true, depAmbigu: true, code: '' })).toBe('Abancourt (Nord)')
  })

  it('nom absent ou blanc : le code, jamais un libellé vide', () => {
    expect(libelleZone({ nom: '', depNom: 'Somme', nomAmbigu: true, code: 'ens80_5' })).toBe('ens80_5')
    expect(libelleZone({ nom: null, depNom: null, nomAmbigu: false, code: '80021' })).toBe('80021')
  })
})
