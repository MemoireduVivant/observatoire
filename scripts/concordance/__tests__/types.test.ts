// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Concordance, lot 0 : les trois décisions de type (D-C0-1), les quatre états (D-C0-2) et la
 * `Declaration` à expiration obligatoire (D-C0-8). Tests PURS : ni base, ni réseau.
 */
import { describe, it, expect } from 'vitest'
import {
  absente,
  comparer,
  indetermine,
  nonApplicable,
  scalaire,
  serie,
  validerPaire,
  valeur,
  type Declaration,
  type Paire,
} from '../types'

const AUJOURDHUI = '2026-09-29'

describe('AC2 : absence n’est pas zéro', () => {
  it('« absent » contre « zéro » rend ROUGE, jamais VERT', () => {
    const v = comparer(scalaire(absente('fiche en 404')), scalaire(valeur(0)), [], AUJOURDHUI)
    expect(v.etat).toBe('ROUGE')
  })

  it('« zéro » contre « absent » rend ROUGE aussi (la règle est symétrique)', () => {
    const v = comparer(scalaire(valeur(0)), scalaire(absente('colonne nulle')), [], AUJOURDHUI)
    expect(v.etat).toBe('ROUGE')
  })

  it('zéro contre zéro rend VERT : le zéro est une valeur légitime', () => {
    expect(comparer(scalaire(valeur(0)), scalaire(valeur(0)), [], AUJOURDHUI).etat).toBe('VERT')
  })

  it('une valeur ne se fabrique pas d’un non-nombre, une absence ne se fabrique pas sans raison', () => {
    expect(() => valeur(Number.NaN)).toThrow()
    expect(() => valeur(Number.POSITIVE_INFINITY)).toThrow()
    expect(() => absente('   ')).toThrow()
  })
})

describe('AC3 : une série se compare point par point, et le rapport nomme le premier point divergent', () => {
  const pts = (vals: number[]) => vals.map((n, i) => ({ cle: `an ${2014 + i}`, v: valeur(n) }))

  it('deux séries identiques sauf sur un point rendent ROUGE et citent ce point', () => {
    const a = serie(pts([10, 20, 30, 40]))
    const b = serie(pts([10, 20, 31, 40]))
    const v = comparer(a, b, [], AUJOURDHUI)
    expect(v.etat).toBe('ROUGE')
    if (v.etat !== 'ROUGE') throw new Error('attendu ROUGE')
    expect(v.premier).toMatchObject({ numero: 3, cle: 'an 2016' })
    expect(v.premier?.a).toEqual(valeur(30))
    expect(v.premier?.b).toEqual(valeur(31))
    expect(v.divergents).toBe(1)
    expect(v.raison).toContain('an 2016')
  })

  it('⛔ deux séries de MÊME TOTAL mais de pentes différentes rendent ROUGE (le total ment)', () => {
    const a = serie(pts([100, 50]))
    const b = serie(pts([50, 100]))
    expect(comparer(a, b, [], AUJOURDHUI).etat).toBe('ROUGE')
  })

  it('un point présent d’un seul côté est une absence, donc ROUGE', () => {
    const a = serie([{ cle: '80001', v: valeur(12) }])
    const b = serie([
      { cle: '80001', v: valeur(12) },
      { cle: '80002', v: valeur(3) },
    ])
    const v = comparer(a, b, [], AUJOURDHUI)
    expect(v.etat).toBe('ROUGE')
    if (v.etat === 'ROUGE') {
      expect(v.premier?.cle).toBe('80002')
      expect(v.premier?.a.presente).toBe(false)
    }
  })

  it('une série refuse deux points de même clé (sinon le second écraserait le premier en silence)', () => {
    expect(() => serie([{ cle: 'x', v: valeur(1) }, { cle: 'x', v: valeur(2) }])).toThrow(/x/)
  })

  it('un scalaire comparé à une série n’est pas un rouge : c’est une paire mal écrite, donc INDÉTERMINÉ', () => {
    const v = comparer(scalaire(valeur(1)), serie(pts([1])), [], AUJOURDHUI)
    expect(v.etat).toBe('INDETERMINE')
  })
})

describe('AC6 : une Declaration expire, et son écart est revérifié', () => {
  const a = serie([{ cle: 'Turdus merula', v: valeur(100) }])
  const b = serie([{ cle: 'Turdus merula', v: valeur(114) }])
  const decl = (d: Partial<Declaration>): Declaration => ({
    cle: 'Turdus merula',
    ecart: 14,
    motif: '14 observations hors périmètre de règnes, D6 du lot comptage',
    expireLe: '2026-12-31',
    ...d,
  })

  it('un écart déclaré, retrouvé à l’identique et non expiré, rend VERT en le disant', () => {
    const v = comparer(a, b, [decl({})], AUJOURDHUI)
    expect(v.etat).toBe('VERT')
    if (v.etat === 'VERT') expect(v.note).toMatch(/déclar/)
  })

  it('⛔ un écart déclaré de 14 qui en trouve 9 000 est ROUGE', () => {
    const b9000 = serie([{ cle: 'Turdus merula', v: valeur(9100) }])
    const v = comparer(a, b9000, [decl({})], AUJOURDHUI)
    expect(v.etat).toBe('ROUGE')
    if (v.etat === 'ROUGE') expect(v.raison).toMatch(/9\s?000/)
  })

  it('⛔ un écart déclaré qui ne se retrouve pas (le défaut a disparu) est ROUGE', () => {
    const v = comparer(a, a, [decl({})], AUJOURDHUI)
    expect(v.etat).toBe('ROUGE')
    if (v.etat === 'ROUGE') expect(v.raison).toMatch(/ne se retrouve pas/)
  })

  it('⛔ une déclaration expirée ne couvre plus rien : ROUGE', () => {
    const v = comparer(a, b, [decl({ expireLe: '2026-09-28' })], AUJOURDHUI)
    expect(v.etat).toBe('ROUGE')
    if (v.etat === 'ROUGE') expect(v.raison).toMatch(/expir/)
  })

  it('la date d’expiration est obligatoire et doit être une vraie date', () => {
    const base: Paire = pairePropre()
    expect(() => validerPaire({ ...base, declarations: [decl({ expireLe: '' as never })] })).toThrow(/expir/)
    expect(() => validerPaire({ ...base, declarations: [decl({ expireLe: '2026-02-30' as never })] })).toThrow(/expir/)
    const sansDate = { cle: 'x', ecart: 1, motif: 'm' } as unknown as Declaration
    expect(() => validerPaire({ ...base, declarations: [sansDate] })).toThrow(/expir/)
  })
})

describe('AC10 : quatre états, et NON APPLICABLE comme INDÉTERMINÉ portent toujours leur raison', () => {
  it('une raison vide est refusée à la construction', () => {
    expect(() => nonApplicable('')).toThrow()
    expect(() => nonApplicable('   ')).toThrow()
    expect(() => indetermine('')).toThrow()
  })

  it('les deux états qui ne crient pas restent distincts (fusionnés, ils tuent l’information)', () => {
    expect(nonApplicable('VM absente').etat).toBe('NON_APPLICABLE')
    expect(indetermine('verrou non obtenu').etat).toBe('INDETERMINE')
  })
})

describe('Lecture à travers un cache : un rouge qui peut n’être que l’âge du cache ne crie pas', () => {
  const a = serie([{ cle: 'Ardea cinerea', v: valeur(87711), lectureCachee: true }])
  const b = serie([{ cle: 'Ardea cinerea', v: valeur(65789) }])

  it('fraîcheur NON attestée, seule divergence lue à travers le cache : INDÉTERMINÉ, écart cité', () => {
    const v = comparer(a, b, [], AUJOURDHUI, { fraicheurAttestee: false })
    expect(v.etat).toBe('INDETERMINE')
    if (v.etat === 'INDETERMINE') expect(v.raison).toContain('Ardea cinerea')
  })

  it('fraîcheur attestée : le même écart est ROUGE', () => {
    expect(comparer(a, b, [], AUJOURDHUI, { fraicheurAttestee: true }).etat).toBe('ROUGE')
  })

  it('deux côtés lus dans le MÊME instantané de cache ne sont pas un artefact d’âge : ROUGE', () => {
    const b2 = serie([{ cle: 'Ardea cinerea', v: valeur(65789), lectureCachee: true }])
    expect(comparer(a, b2, [], AUJOURDHUI, { fraicheurAttestee: false }).etat).toBe('ROUGE')
  })

  it('une divergence DIRECTE reste ROUGE même si une autre passe par le cache', () => {
    const a2 = serie([
      { cle: 'Ardea cinerea', v: valeur(87711), lectureCachee: true },
      { cle: 'classe Aves', v: valeur(504) },
    ])
    const b2 = serie([
      { cle: 'Ardea cinerea', v: valeur(65789) },
      { cle: 'classe Aves', v: valeur(667) },
    ])
    const v = comparer(a2, b2, [], AUJOURDHUI, { fraicheurAttestee: false })
    expect(v.etat).toBe('ROUGE')
    if (v.etat === 'ROUGE') expect(v.premier?.cle).toBe('classe Aves')
  })
})

describe('AC4 et AC5 : ce qu’une paire doit déclarer, et la paire SQL contre SQL refusée', () => {
  it('une paire propre passe la validation', () => {
    expect(() => validerPaire(pairePropre())).not.toThrow()
  })

  it('⛔ deux côtés SQL : refusée au démarrage, avec un message qui nomme la règle', () => {
    const p = pairePropre()
    const sql = { nature: 'sql' as const, surfaces: p.cotes.B.surfaces }
    const fautive = { ...p, cotes: { A: sql, B: sql } } as unknown as Paire
    expect(() => validerPaire(fautive)).toThrow(/code livré/)
  })

  it('la question est une phrase en français terminée par un point d’interrogation', () => {
    expect(() => validerPaire({ ...pairePropre(), question: '' })).toThrow(/question/)
    expect(() => validerPaire({ ...pairePropre(), question: 'nb_obs catalogue vs fiche' })).toThrow(/question/)
  })

  it('le budget de lignes est un entier strictement positif', () => {
    expect(() => validerPaire({ ...pairePropre(), budgetLignes: 0 })).toThrow(/budget/)
    expect(() => validerPaire({ ...pairePropre(), budgetLignes: 1.5 })).toThrow(/budget/)
  })

  it('le critère de l’étage cher est obligatoire (D-C0-5)', () => {
    expect(() => validerPaire({ ...pairePropre(), etageCher: ' ' })).toThrow(/étage cher/)
  })

  it('une lecture cachée déclare son âge maximal et sa méthode d’invalidation (AC19 bis)', () => {
    const p = pairePropre()
    const sansInvalidation = {
      ...p,
      cotes: {
        A: {
          nature: 'route' as const,
          surfaces: [{ nom: 'card', lecture: { mode: 'cachee' as const, ageMax: '24 h', invalidation: '', cle: 'k' } }],
        },
        B: p.cotes.B,
      },
    }
    expect(() => validerPaire(sansInvalidation)).toThrow(/invalidation/)
  })
})

function pairePropre(): Paire {
  return {
    id: 'PX',
    question: 'Combien d’observations pour cette espèce ?',
    etageCher: 'Il faudrait inventer la géométrie de collecte pour la fixturer, et l’inventer est le bug.',
    budgetLignes: 100,
    prerequis: { relations: [] },
    cotes: {
      A: { nature: 'route', surfaces: [{ nom: 'card', lecture: { mode: 'directe', pourquoi: 'aucun cache serveur' } }] },
      B: { nature: 'sql', surfaces: [{ nom: 'VM', lecture: { mode: 'directe', pourquoi: 'SQL direct' } }] },
    },
    mesurer: async () => ({ A: scalaire(valeur(1)), B: scalaire(valeur(1)) }),
  }
}
