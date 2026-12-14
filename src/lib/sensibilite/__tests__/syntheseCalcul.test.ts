// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Synthèse du calcul à blanc (story `backlog-sensibilite-0`, AC2) : fusion des tranches,
 * répartition, et comparaison avec la quarantaine du 2026-10-06.
 */
import { describe, it, expect } from 'vitest'
import {
  comparerQuarantaine,
  decouperTranches,
  fusionner,
  repartir,
  type Agregat,
} from '../../../../scripts/sensibilite/moteur/syntheseCalcul'

const ag = (cd_ref: number | null, niveau: string | null, origine: Agregat['origine'], n: number, strict = niveau): Agregat => ({
  cd_ref,
  niveau_strict: strict,
  niveau_prudent: niveau,
  niveau,
  origine,
  n,
})

describe('découpage en tranches', () => {
  it('couvre l’intervalle sans trou ni recouvrement', () => {
    expect(decouperTranches(10, 34, 10)).toEqual([
      [10, 19],
      [20, 29],
      [30, 34],
    ])
  })
  it('un seul identifiant, une tranche', () => {
    expect(decouperTranches(7, 7, 100)).toEqual([[7, 7]])
  })
  it('refuse une taille nulle', () => {
    expect(() => decouperTranches(1, 2, 0)).toThrow()
  })
})

describe('fusion des tranches', () => {
  it('additionne les mêmes clés, garde les autres', () => {
    const f = fusionner([
      [ag(1, '2', 'referentiel', 3), ag(2, '0', 'non_sensible', 5)],
      [ag(1, '2', 'referentiel', 4), ag(1, '2', 'referentiel_prudent', 1, '0')],
    ])
    expect(f).toHaveLength(3)
    expect(f.find((a) => a.cd_ref === 1 && a.origine === 'referentiel')?.n).toBe(7)
    expect(f.reduce((s, a) => s + a.n, 0)).toBe(13)
  })
})

describe('répartition', () => {
  it('par niveau et par origine, `defaut` sous « aucun »', () => {
    const r = repartir([ag(1, '2', 'referentiel', 3), ag(2, '0', 'non_sensible', 5), ag(null, null, 'defaut', 2)])
    expect(r.total).toBe(10)
    expect(r.parNiveau).toEqual({ '0': 5, '2': 3, aucun: 2 })
    expect(r.parOrigine).toEqual({ referentiel: 3, non_sensible: 5, defaut: 2 })
  })
})

describe('comparaison avec la quarantaine', () => {
  const agregats = [
    ag(1, '2', 'referentiel_prudent', 10, '0'), // en quarantaine, sensible : reste
    ag(1, '0', 'non_sensible', 4), //               en quarantaine, libre : sort
    ag(2, '2', 'referentiel', 6), //                hors quarantaine, sensible : entre
    ag(3, '0', 'non_sensible', 100), //             hors quarantaine, libre
    ag(null, null, 'defaut', 1), //                  non évalué
  ]
  const quarantaine = new Map([[1, 'sans_niveau_taxon_sensible']])

  it('compte ce qui reste, sort et entre', () => {
    const c = comparerQuarantaine(agregats, quarantaine)
    expect(c.restent).toBe(10)
    expect(c.sortent).toBe(4)
    expect(c.entrent).toBe(6)
    expect(c.libresHorsQuarantaine).toBe(100)
    expect(c.defaut).toBe(1)
    expect(c.restent + c.sortent + c.entrent + c.libresHorsQuarantaine + c.defaut).toBe(121)
  })

  it('liste les taxons qui entrent et qui sortent', () => {
    const c = comparerQuarantaine(agregats, quarantaine)
    expect(c.taxonsEntrants).toEqual([{ cd_ref: 2, n: 6 }])
    expect(c.taxonsSortants).toEqual([{ cd_ref: 1, n: 4, motif: 'sans_niveau_taxon_sensible' }])
  })
})
