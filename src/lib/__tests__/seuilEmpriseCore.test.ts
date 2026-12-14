// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau pur de la clé `seuil_emprise` (story `backlog-territoires-6`, AC2) : forme, repli, règle de
 * lecture D6-2, exceptions, empreinte de cache D6-7.
 */
import { describe, it, expect } from 'vitest'
import {
  SEUIL_EMPRISE_DEFAUT,
  SEUIL_EMPRISE_MAX_EXCEPTIONS,
  empreinteSeuilEmprise,
  exceptionsDuType,
  exceptionsEnConflit,
  resolveSeuilEmprise,
  sanitizeStoredSeuilEmprise,
  zoneAffichee,
  type SeuilEmprise,
} from '../seuilEmpriseCore'

const reglage = (r: Partial<SeuilEmprise>): SeuilEmprise => ({ ...SEUIL_EMPRISE_DEFAUT, ...r })

describe('resolveSeuilEmprise', () => {
  it('absence, null, valeur d’un autre type ⇒ défaut « dès qu’elle déborde », sans exception', () => {
    expect(SEUIL_EMPRISE_DEFAUT).toEqual({ seuil_pct: 0, toujours: [], jamais: [] })
    for (const brut of [undefined, null, 'x', 3, [], true]) expect(resolveSeuilEmprise(brut)).toEqual(SEUIL_EMPRISE_DEFAUT)
    expect(resolveSeuilEmprise({})).toEqual(SEUIL_EMPRISE_DEFAUT)
  })

  it('seuil_pct hors 0 à 100, non entier ou d’un autre type ⇒ défaut de la clé entière (D6-3)', () => {
    const toujours = [{ type: 'com', code: '80001' }]
    for (const seuil of [-1, 101, 12.5, '50', null, NaN, Infinity]) {
      expect(resolveSeuilEmprise({ seuil_pct: seuil, toujours })).toEqual(SEUIL_EMPRISE_DEFAUT)
    }
    expect(resolveSeuilEmprise({ seuil_pct: 100 }).seuil_pct).toBe(100)
    expect(resolveSeuilEmprise({ seuil_pct: 0 }).seuil_pct).toBe(0)
  })

  it('exceptions : entrées mal formées écartées, codes rognés, doublons dédoublonnés, l’emprise refusée', () => {
    const r = resolveSeuilEmprise({
      seuil_pct: 10,
      toujours: [
        { type: 'com', code: ' 80001 ' },
        { type: 'com', code: '80001' },
        { type: 'COM', code: '1' },
        { type: 'emprise', code: 'INSTANCE' },
        { type: 'znieff', code: '' },
        { type: 'mailles' },
        'com:1',
        null,
        { type: 'rnn', code: 'FR3600123' },
      ],
      jamais: 'x',
    })
    expect(r).toEqual({ seuil_pct: 10, toujours: [{ type: 'com', code: '80001' }, { type: 'rnn', code: 'FR3600123' }], jamais: [] })
  })

  it('un membre inconnu (un futur par_famille) est ignoré à la lecture', () => {
    expect(resolveSeuilEmprise({ seuil_pct: 20, par_famille: { grille: 50 } })).toEqual(reglage({ seuil_pct: 20 }))
  })

  it('les listes sont bornées', () => {
    const beaucoup = Array.from({ length: SEUIL_EMPRISE_MAX_EXCEPTIONS + 10 }, (_, i) => ({ type: 'com', code: String(i) }))
    expect(resolveSeuilEmprise({ seuil_pct: 0, toujours: beaucoup }).toujours).toHaveLength(SEUIL_EMPRISE_MAX_EXCEPTIONS)
  })
})

describe('zoneAffichee (D6-2)', () => {
  const zone = (part: number | null, code = '80001', type = 'com') => ({ part, type, code })

  it('part inconnue ⇒ montrée', () => {
    expect(zoneAffichee(zone(null), SEUIL_EMPRISE_DEFAUT)).toBe(true)
    expect(zoneAffichee({ part: undefined, type: 'com', code: '1' }, reglage({ seuil_pct: 90 }))).toBe(true)
  })

  it('seuil 0 = dès qu’elle déborde : part 0 cachée, part 0,0001 montrée', () => {
    expect(zoneAffichee(zone(0), SEUIL_EMPRISE_DEFAUT)).toBe(false)
    expect(zoneAffichee(zone(0.0001), SEUIL_EMPRISE_DEFAUT)).toBe(true)
    expect(zoneAffichee(zone(1), SEUIL_EMPRISE_DEFAUT)).toBe(true)
  })

  it('seuil 50 : 0,49 cachée, 0,5 montrée ; seuil 100 : une zone contenue montrée', () => {
    expect(zoneAffichee(zone(0.49), reglage({ seuil_pct: 50 }))).toBe(false)
    expect(zoneAffichee(zone(0.5), reglage({ seuil_pct: 50 }))).toBe(true)
    expect(zoneAffichee(zone(1), reglage({ seuil_pct: 100 }))).toBe(true)
    expect(zoneAffichee(zone(0.999), reglage({ seuil_pct: 100 }))).toBe(false)
  })

  it('toujours montre une zone à part 0 ; jamais cache une zone contenue ; les deux ⇒ cachée', () => {
    const toujours = [{ type: 'com', code: '80001' }]
    expect(zoneAffichee(zone(0), reglage({ toujours }))).toBe(true)
    expect(zoneAffichee(zone(1), reglage({ jamais: toujours }))).toBe(false)
    expect(zoneAffichee(zone(1), reglage({ toujours, jamais: toujours }))).toBe(false)
    expect(zoneAffichee(zone(null), reglage({ jamais: toujours }))).toBe(false)
  })

  it('une exception d’un autre type n’agit pas', () => {
    const r = reglage({ toujours: [{ type: 'znieff', code: '80001' }], jamais: [{ type: 'epci', code: '80001' }] })
    expect(zoneAffichee(zone(0), r)).toBe(false)
    expect(zoneAffichee(zone(1), r)).toBe(true)
  })
})

describe('exceptionsDuType et exceptionsEnConflit', () => {
  it('rend les codes d’un type, triés', () => {
    const r = reglage({
      toujours: [{ type: 'com', code: 'b' }, { type: 'znieff', code: 'z' }, { type: 'com', code: 'a' }],
      jamais: [{ type: 'com', code: 'c' }],
    })
    expect(exceptionsDuType(r, 'com')).toEqual({ toujours: ['a', 'b'], jamais: ['c'] })
    expect(exceptionsDuType(r, 'pnr')).toEqual({ toujours: [], jamais: [] })
  })

  it('nomme les zones posées dans les deux listes', () => {
    const z = { type: 'com', code: '80001' }
    expect(exceptionsEnConflit({ toujours: [z, { type: 'com', code: '2' }], jamais: [z] })).toEqual(['com:80001'])
    expect(exceptionsEnConflit({ toujours: [z] })).toEqual([])
    expect(exceptionsEnConflit(null)).toEqual([])
  })
})

describe('empreinteSeuilEmprise (D6-7)', () => {
  it('deux réglages équivalents ⇒ même empreinte ; deux différents ⇒ empreintes différentes', () => {
    const a = resolveSeuilEmprise({ seuil_pct: 10, toujours: [{ type: 'com', code: '2' }, { type: 'com', code: '1' }] })
    const b = resolveSeuilEmprise({ seuil_pct: 10, toujours: [{ type: 'com', code: '1' }, { type: 'com', code: ' 2' }, { type: 'com', code: '1' }] })
    expect(empreinteSeuilEmprise(a)).toBe(empreinteSeuilEmprise(b))
    const vues = new Set([
      empreinteSeuilEmprise(SEUIL_EMPRISE_DEFAUT),
      empreinteSeuilEmprise(reglage({ seuil_pct: 1 })),
      empreinteSeuilEmprise(reglage({ toujours: [{ type: 'com', code: '1' }] })),
      empreinteSeuilEmprise(reglage({ jamais: [{ type: 'com', code: '1' }] })),
      empreinteSeuilEmprise(reglage({ toujours: [{ type: 'epci', code: '1' }] })),
    ])
    expect(vues.size).toBe(5)
  })

  it('courte et sûre dans une URL', () => {
    const e = empreinteSeuilEmprise(reglage({ seuil_pct: 37, jamais: [{ type: 'com', code: 'é/&?' }] }))
    expect(e).toMatch(/^[a-z0-9]{1,16}$/)
  })
})

describe('sanitizeStoredSeuilEmprise (méta-patron 6)', () => {
  it('préserve l’absence de chaque champ, écarte ce que le schéma refuserait', () => {
    expect(sanitizeStoredSeuilEmprise(undefined)).toEqual({})
    expect(sanitizeStoredSeuilEmprise({ seuil_pct: 20 })).toEqual({ seuil_pct: 20 })
    expect(sanitizeStoredSeuilEmprise({ seuil_pct: 200, toujours: [{ type: 'com', code: '1' }, 'x'] }))
      .toEqual({ toujours: [{ type: 'com', code: '1' }] })
    expect(sanitizeStoredSeuilEmprise({ jamais: [], par_famille: {} })).toEqual({ jamais: [] })
  })
})
