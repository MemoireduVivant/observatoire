// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-lr-regionale-noms-de-lieux` (AC1, AC3) : noms de lieux des portées Liste rouge.
 */
import { describe, it, expect } from 'vitest'
import {
  cdSigANommer,
  cdSigParPortee,
  construireLibellesPorteesLr,
  libelleRegion,
  nomLieuPortee,
} from '../libellesPorteesLr'

const LRN = { cd_type_statut: 'LRN', cd_sig: 'TERFXFR', code_statut: 'VU' }
const LRE = { cd_type_statut: 'LRE', cd_sig: 'EUROPE', code_statut: 'LC' }
const LRM = { cd_type_statut: 'LRM', cd_sig: 'WORLD', code_statut: 'LC' }
const HDF = { cd_type_statut: 'LRR', cd_sig: 'INSEER32', code_statut: 'EN' }
const PIC = { cd_type_statut: 'LRR', cd_sig: 'INSEER22', code_statut: 'NT' }

const NOMS = [
  { cd_sig: 'TERFXFR', lb_adm_tr: 'France métropolitaine' },
  { cd_sig: 'EUROPE', lb_adm_tr: 'Europe' },
  { cd_sig: 'WORLD', lb_adm_tr: 'Monde' },
  { cd_sig: 'INSEER32', lb_adm_tr: 'Hauts-de-France' },
  { cd_sig: 'INSEER22', lb_adm_tr: 'Picardie' },
]

describe('cdSigParPortee', () => {
  it('répartit par portée ; une LRR hors région de référence n’est pas servie', () => {
    const s = cdSigParPortee([[LRN, HDF, PIC], [LRE], null, [LRM]], ['INSEER32'])
    expect([...s.nationale]).toEqual(['TERFXFR'])
    expect([...s.europeenne]).toEqual(['EUROPE'])
    expect([...s.mondiale]).toEqual(['WORLD'])
    expect([...s.regions]).toEqual(['INSEER32'])
    expect(cdSigANommer(s)).toEqual(['EUROPE', 'INSEER32', 'TERFXFR', 'WORLD'])
  })

  it('sans région de référence, aucune région (AC5)', () => {
    expect(cdSigParPortee([[HDF, PIC]], []).regions.size).toBe(0)
  })

  it('normalise le cd_sig (trim, majuscules)', () => {
    const s = cdSigParPortee([[{ ...HDF, cd_sig: ' inseer32 ' }]], ['INSEER32'])
    expect([...s.regions]).toEqual(['INSEER32'])
  })
})

describe('construireLibellesPorteesLr (AC1)', () => {
  it('un nom par portée simple, un par région servie', () => {
    const s = cdSigParPortee([[LRN, LRE, LRM, HDF]], ['INSEER32'])
    expect(construireLibellesPorteesLr(s, NOMS)).toEqual({
      nationale: 'France métropolitaine',
      europeenne: 'Europe',
      mondiale: 'Monde',
      regions: { INSEER32: 'Hauts-de-France' },
    })
  })

  it('deux noms distincts pour une même portée simple : pas de nom', () => {
    const s = cdSigParPortee([[LRN], [{ ...LRN, cd_sig: 'TER971' }]], [])
    const out = construireLibellesPorteesLr(s, [...NOMS, { cd_sig: 'TER971', lb_adm_tr: 'Guadeloupe' }])
    expect(out?.nationale).toBeUndefined()
  })

  it('un cd_sig sans nom, ou une ligne sans cd_sig : pas de nom', () => {
    const sansNom = cdSigParPortee([[LRN], [{ ...LRN, cd_sig: 'TERXX' }]], [])
    expect(construireLibellesPorteesLr(sansNom, NOMS)?.nationale).toBeUndefined()
    const sansSig = cdSigParPortee([[LRN], [{ ...LRN, cd_sig: null }]], [])
    expect(construireLibellesPorteesLr(sansSig, NOMS)?.nationale).toBeUndefined()
  })

  it('le même nom répété (plusieurs textes du même lieu) reste un nom', () => {
    const s = cdSigParPortee([[LRN]], [])
    const out = construireLibellesPorteesLr(s, [NOMS[0], { ...NOMS[0] }])
    expect(out).toEqual({ nationale: 'France métropolitaine' })
  })

  it('rien à nommer : null', () => {
    expect(construireLibellesPorteesLr(cdSigParPortee([], []), NOMS)).toBeNull()
    expect(construireLibellesPorteesLr(cdSigParPortee([[LRN]], []), [])).toBeNull()
  })
})

describe('libelleRegion (AC3)', () => {
  const libelles = { regions: { INSEER32: 'Hauts-de-France' } }
  it('le nom servi', () => {
    expect(libelleRegion('INSEER32', libelles)).toBe('Hauts-de-France')
  })
  it('sans nom : « Région 32 », jamais le code', () => {
    expect(libelleRegion('INSEER22', libelles)).toBe('Région 22')
    expect(libelleRegion('INSEER22', libelles)).not.toMatch(/INSEER/)
  })
  it('ancien payload (aucun dictionnaire) : « Région 32 »', () => {
    expect(libelleRegion('INSEER32', null)).toBe('Région 32')
    expect(libelleRegion('INSEER32', undefined)).toBe('Région 32')
  })
})

describe('nomLieuPortee', () => {
  const libelles = { nationale: 'France métropolitaine', regions: { INSEER32: 'Hauts-de-France', INSEER22: 'Picardie' } }
  it('portée simple : son nom, ou null', () => {
    expect(nomLieuPortee('nationale', null, [], libelles)).toBe('France métropolitaine')
    expect(nomLieuPortee('mondiale', null, [], libelles)).toBeNull()
  })
  it('régionale : la région désignée, sinon la seule servie', () => {
    expect(nomLieuPortee('regionale', 'INSEER22', ['INSEER22', 'INSEER32'], libelles)).toBe('Picardie')
    expect(nomLieuPortee('regionale', null, ['INSEER32'], libelles)).toBe('Hauts-de-France')
    expect(nomLieuPortee('regionale', null, ['INSEER22', 'INSEER32'], libelles)).toBeNull()
  })
  it('ancien payload : null partout (repli générique)', () => {
    expect(nomLieuPortee('nationale', null, [], null)).toBeNull()
    expect(nomLieuPortee('regionale', null, ['INSEER32'], null)).toBeNull()
  })
})
