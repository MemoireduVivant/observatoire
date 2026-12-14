// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La seconde source de relecture, iNaturalist (story `backlog-noms-fr-1`, T5) : partie pure du
 * script `scripts/noms-fr/enrichir-inat.ts`. Une proposition, jamais un nom deviné.
 */
import os from 'os'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { choisirProposition, lireCsv, ecrireCsv, exigerEntree, relectureParDefaut } from '../../../../scripts/noms-fr/enrichir-inat'

const t = (id: number, name: string, rank: string, fr?: string, en?: string) =>
  ({ id, name, rank, is_active: true, preferred_common_name: fr, english_common_name: en })

describe('choisirProposition', () => {
  it('nom exact au rang exact : le nom commun français', () => {
    expect(choisirProposition([t(1, 'Chrysididae', 'family', 'Guêpes dorées', 'Cuckoo Wasps')], 'Chrysididae', 'famille'))
      .toEqual({ fr: 'Guêpes dorées', en: 'Cuckoo Wasps', id: '1', note: '' })
  })

  it('un autre rang, ou rien : aucune proposition, et la note le dit', () => {
    expect(choisirProposition([t(2, 'Elasmobranchii', 'subclass', 'Requins et raies')], 'Elasmobranchii', 'classe'))
      .toMatchObject({ fr: '', note: 'iNaturalist : rang subclass' })
    expect(choisirProposition([], 'Chelonii', 'ordre')).toMatchObject({ fr: '', note: 'iNaturalist : introuvable' })
  })

  it('homonymes au même rang : aucune proposition', () => {
    expect(choisirProposition([t(3, 'Xidae', 'family', 'A'), t(4, 'Xidae', 'family', 'B')], 'Xidae', 'famille').fr).toBe('')
  })

  it('un « nom commun » identique au latin n’est pas un nom français (D-N9)', () => {
    expect(choisirProposition([t(5, 'Primates', 'order', 'Primates')], 'Primates', 'ordre').fr).toBe('')
  })

  it('un taxon inactif est écarté', () => {
    expect(choisirProposition([{ ...t(6, 'Yidae', 'family', 'Y'), is_active: false }], 'Yidae', 'famille').fr).toBe('')
  })
})

describe('lireCsv / ecrireCsv', () => {
  it('aller-retour : BOM, « ; » dans un champ, guillemets doublés', () => {
    const lignes = [['a', 'b'], ['Ibis; Spatules', 'dit "x"']]
    expect(lireCsv(ecrireCsv(lignes))).toEqual(lignes)
  })
})

describe('chemins par défaut de la chaîne de relecture', () => {
  it('se lisent dans sorties/noms-fr/, sur le nom de la base courante', () => {
    const avant = process.env.DB_NAME
    process.env.DB_NAME = 'base_essai'
    try {
      expect(relectureParDefaut().endsWith(path.join('sorties', 'noms-fr', 'relecture-base_essai.csv'))).toBe(true)
      expect(relectureParDefaut('-inat').endsWith('relecture-base_essai-inat.csv')).toBe(true)
      process.env.DB_NAME = ''
      expect(relectureParDefaut()).not.toMatch(/relecture-\.csv$/)
    } finally {
      if (avant === undefined) delete process.env.DB_NAME
      else process.env.DB_NAME = avant
    }
  })

  it('une entrée absente arrête la chaîne sur une phrase qui nomme l’étape à lancer', () => {
    expect(() => exigerEntree(path.join(os.tmpdir(), 'absent-noms-fr.csv'), 'brouillon.ts')).toThrow(/introuvable : lancez d'abord brouillon\.ts/)
  })
})
