// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'aperçu de l'écran admin (story `backlog-territoires-6`, AC9) : compte exact des zones montrées
 * et cachées depuis les données agrégées de la route, sous un brouillon.
 */
import { describe, it, expect } from 'vitest'
import { apercuType, type DonneesZonesType, type ZoneApercu } from '../seuilEmpriseApercu'
import { SEUIL_EMPRISE_DEFAUT, type SeuilEmprise } from '../seuilEmpriseCore'

const z = (code: string, part: number | null, nbObs = 10): ZoneApercu => ({ code, libelle: `Zone ${code}`, part, nbObs })
const reglage = (r: Partial<SeuilEmprise>): SeuilEmprise => ({ ...SEUIL_EMPRISE_DEFAUT, ...r })

/** 100 contenues, 3 de bord (0,05 ; 0,3 ; 0,6), 40 nulles dont 2 listées, 1 inconnue. */
function donnees(exceptions: ZoneApercu[] = []): DonneesZonesType {
  return {
    comptes: {
      contenue: 100,
      bord: 3,
      nulle: 40,
      inconnue: 1,
    },
    bord: [z('b05', 0.05, 30), z('b30', 0.3, 20), z('b60', 0.6, 10)],
    nulles: [z('n1', 0, 500), z('n2', 0, 100)],
    exceptions,
  }
}

describe('apercuType', () => {
  it('défaut « dès qu’elle déborde » : les nulles seules sont cachées', () => {
    const a = apercuType('com', donnees(), SEUIL_EMPRISE_DEFAUT)
    expect(a).toMatchObject({ total: 144, cachees: 40, montrees: 104, cacheesNonListees: 38 })
    expect(a.cacheesListees.map((x) => x.code)).toEqual(['n1', 'n2'])
  })

  it('seuil 50 : les zones de bord sous 50 % rejoignent les cachées, triées par observations', () => {
    const a = apercuType('com', donnees(), reglage({ seuil_pct: 50 }))
    expect(a).toMatchObject({ cachees: 42, montrees: 102 })
    expect(a.cacheesListees.map((x) => x.code)).toEqual(['n1', 'n2', 'b05', 'b30'])
  })

  it('toujours montrer une nulle listée et une zone de bord : deux de moins', () => {
    const r = reglage({ seuil_pct: 50, toujours: [{ type: 'com', code: 'n1' }, { type: 'com', code: 'b05' }] })
    const a = apercuType('com', donnees([z('n1', 0, 500), z('b05', 0.05, 30)]), r)
    expect(a).toMatchObject({ cachees: 40, montrees: 104 })
    expect(a.cacheesListees.map((x) => x.code)).toEqual(['n2', 'b30'])
  })

  it('ne jamais montrer une contenue et une inconnue : deux de plus, listées', () => {
    const r = reglage({ jamais: [{ type: 'com', code: 'c1' }, { type: 'com', code: 'i1' }] })
    const a = apercuType('com', donnees([z('c1', 1, 1000), z('i1', null, 5)]), r)
    expect(a).toMatchObject({ cachees: 42, montrees: 102 })
    expect(a.cacheesListees.map((x) => x.code).slice(0, 1)).toEqual(['c1'])
  })

  it('ne jamais montrer une zone déjà cachée ne la compte pas deux fois', () => {
    const r = reglage({ jamais: [{ type: 'com', code: 'n1' }] })
    expect(apercuType('com', donnees([z('n1', 0, 500)]), r).cachees).toBe(40)
  })

  it('une exception d’un autre type n’agit pas ; une exception introuvable est nommée', () => {
    const r = reglage({ toujours: [{ type: 'epci', code: 'n1' }, { type: 'com', code: 'disparue' }], jamais: [{ type: 'com', code: 'x' }] })
    const a = apercuType('com', donnees(), r)
    expect(a.cachees).toBe(40)
    expect(a.introuvables).toEqual({ toujours: ['disparue'], jamais: ['x'] })
  })

  it('le cas d’une base nationale : presque tout est caché, rien n’est montré quand tout est nul', () => {
    const d: DonneesZonesType = {
      comptes: { contenue: 0, bord: 0, nulle: 31000, inconnue: 0 },
      bord: [],
      nulles: [z('n1', 0, 900)],
      exceptions: [],
    }
    expect(apercuType('com', d, SEUIL_EMPRISE_DEFAUT)).toMatchObject({ total: 31000, montrees: 0, cachees: 31000, cacheesNonListees: 30999 })
  })
})
