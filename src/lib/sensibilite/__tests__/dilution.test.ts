// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import type { SyntheseInsee } from '@/types'
import {
  GRAINS_DILUTION,
  SQL_COLONNES_DILUTION_VM,
  SQL_COLONNES_DILUTION_VM_V5,
  decoderGrains,
  estColonneAbsente,
  etiquetteDiffusionLigne,
  grainDiffusionExport,
  grainLePlusFin,
  moisNonLocalises,
  moisNonLocalisesPheno,
  nbDiluees,
  nbSignalees,
  retirerSignalees,
  sommeDiluees,
} from '../dilution'

const ligne = (p: Partial<SyntheseInsee> & { nb: number; dil?: number; sig?: number; grain?: string | null; masque?: number }): SyntheseInsee => ({
  'Insee (Synthese!Insee)': 'Z',
  'An Obs': p['An Obs'] ?? 2024,
  'Mois Obs': p['Mois Obs'] ?? 5,
  'Cd Ref': p['Cd Ref'] ?? '1',
  'Nb Obs': p.nb,
  ...(p.dil === undefined ? {} : { 'Nb Obs Diluees': p.dil }),
  ...(p.sig === undefined ? {} : { 'Nb Obs Signalees': p.sig }),
  ...(p.grain === undefined ? {} : { 'Grain Dilue': p.grain }),
  ...(p.masque === undefined ? {} : { 'Grains Signales': p.masque }),
})

describe('lecture des champs', () => {
  it('champ absent (feed CSV, VM d’avant la couche) : 0, jamais NaN', () => {
    const o = ligne({ nb: 4 })
    expect(nbDiluees(o)).toBe(0)
    expect(nbSignalees(o)).toBe(0)
  })
  it('bornes : signalées ≤ diluées ≤ Nb Obs, même sur une valeur incohérente', () => {
    expect(nbDiluees(ligne({ nb: 2, dil: 9 }))).toBe(2)
    expect(nbSignalees(ligne({ nb: 5, dil: 2, sig: 4 }))).toBe(2)
    expect(nbDiluees(ligne({ nb: 3, dil: -1 }))).toBe(0)
  })
})

describe('grainLePlusFin', () => {
  it('ordre commune < maille5 < maille10, jamais l’ordre alphabétique', () => {
    expect(grainLePlusFin(['maille10', 'maille5'])).toBe('maille5')
    expect(grainLePlusFin(['maille10', 'commune', 'maille5'])).toBe('commune')
  })
  it('valeur inconnue ou departement ignorée ; rien : null', () => {
    expect(grainLePlusFin(['departement', null, undefined, 'x'])).toBeNull()
    expect(grainLePlusFin([])).toBeNull()
  })
})

describe('retirerSignalees (« observées ici seulement »)', () => {
  it('le grain le plus fin d’une ligne mixte ne survit pas au retrait : la liste d’export dit `mixte`, jamais un grain plus fin que ce qui reste', () => {
    // 3 diluées dont 1 signalée au grain commune ; les 2 contenues sont à la maille 10 km.
    const [r] = retirerSignalees([ligne({ nb: 3, dil: 3, sig: 1, grain: 'commune' })])
    expect(r['Grain Dilue']).toBeNull()
    expect(nbDiluees(r)).toBe(2)
    expect(grainDiffusionExport([r])).toBe('mixte')
  })
  it('la mesure devient Nb Obs − signalées ; une ligne à 0 disparaît ; une ligne sans signalée est rendue telle quelle', () => {
    const a = ligne({ nb: 5, dil: 3, sig: 2, grain: 'maille10' })
    const b = ligne({ nb: 2, dil: 2, sig: 2, grain: 'maille10', 'Cd Ref': '2' })
    const c = ligne({ nb: 1, 'Cd Ref': '3' })
    const r = retirerSignalees([a, b, c])
    expect(r).toHaveLength(2)
    expect(r[0]['Nb Obs']).toBe(3)
    expect(r[0]['Nb Obs Diluees']).toBe(1)
    expect(r[0]['Nb Obs Signalees']).toBe(0)
    expect(r[1]).toBe(c)
    // Les lignes du store ne sont jamais modifiées.
    expect(a['Nb Obs']).toBe(5)
  })
  it('les diluées contenues restent : elles sont faites ici', () => {
    const r = retirerSignalees([ligne({ nb: 4, dil: 4, sig: 0, grain: 'commune' })])
    expect(r[0]['Nb Obs']).toBe(4)
    expect(sommeDiluees(r)).toBe(4)
  })
})

describe('decoderGrains (masque commune = 1, maille5 = 2, maille10 = 4)', () => {
  it.each([
    [0, []],
    [1, ['commune']],
    [2, ['maille5']],
    [3, ['commune', 'maille5']],
    [4, ['maille10']],
    [5, ['commune', 'maille10']],
    [6, ['maille5', 'maille10']],
    [7, ['commune', 'maille5', 'maille10']],
  ])('%i : %j, dans l’ordre de GRAINS_DILUTION', (m, attendu) => {
    expect(decoderGrains(m)).toEqual(attendu)
  })
  it('bits hors des trois, négatif, non entier ou absent : ignorés', () => {
    expect(decoderGrains(8)).toEqual([])
    expect(decoderGrains(12)).toEqual(['maille10'])
    expect(decoderGrains(-1)).toEqual([])
    expect(decoderGrains(2.5)).toEqual([])
    expect(decoderGrains(undefined)).toEqual([])
    expect(decoderGrains('6')).toEqual([])
  })
})

// Story backlog-diffusion-etiquette-compte : l'étiquette chiffre les signalées de tout taxon qui en
// a, taxon mixte compris (D5, D8). Le critère négatif 10 tient par `toutesSignalees` et le nombre.
describe('etiquetteDiffusionLigne', () => {
  it('aucune signalée : pas d’étiquette (précises seules, contenues seules, aucune ligne)', () => {
    expect(etiquetteDiffusionLigne([ligne({ nb: 3, dil: 0, sig: 0, grain: null, masque: 0 })])).toBeNull()
    expect(etiquetteDiffusionLigne([ligne({ nb: 2, dil: 2, sig: 0, grain: 'commune', masque: 0 })])).toBeNull()
    expect(etiquetteDiffusionLigne([])).toBeNull()
  })
  it('feed sans les champs (CSV, VM d’avant la couche) : pas d’étiquette', () => {
    expect(etiquetteDiffusionLigne([ligne({ nb: 2 })])).toBeNull()
  })
  it('toutes signalées : le nombre, le total, les grains exacts du masque', () => {
    expect(etiquetteDiffusionLigne([ligne({ nb: 4, dil: 4, sig: 4, grain: 'maille10', masque: 4 })])).toEqual({
      nbSignalees: 4, nbObs: 4, grains: ['maille10'], grainsExacts: true, toutesSignalees: true,
    })
  })
  it('taxon mixte : étiquette chiffrée, jamais « toutes signalées » (critère négatif 10 relu, D8)', () => {
    // Pipistrelle commune de FR8000057 : 840 signalées, 123 contenues, 1 674 observations.
    const e = etiquetteDiffusionLigne([
      ligne({ nb: 1000, dil: 600, sig: 500, grain: 'maille5', masque: 2 }),
      ligne({ nb: 674, dil: 363, sig: 340, grain: 'maille5', masque: 2 }),
    ])
    expect(e).toEqual({ nbSignalees: 840, nbObs: 1674, grains: ['maille5'], grainsExacts: true, toutesSignalees: false })
  })
  it('le masque se lit en OU entre les lignes du taxon : maille 5 ici, maille 10 là', () => {
    const e = etiquetteDiffusionLigne([
      ligne({ nb: 3, dil: 3, sig: 3, grain: 'maille5', masque: 2 }),
      ligne({ nb: 1, dil: 1, sig: 1, grain: 'maille10', masque: 4, 'Mois Obs': 6 }),
    ])
    expect(e?.grains).toEqual(['maille5', 'maille10'])
  })
  it('le masque ne cite que les signalées : une contenue plus fine sur la ligne n’entre pas', () => {
    // Commune contenue (grain_dilue `commune`) et maille 10 signalée : « maille 10 km ».
    expect(etiquetteDiffusionLigne([ligne({ nb: 3, dil: 2, sig: 1, grain: 'commune', masque: 4 })])?.grains).toEqual(['maille10'])
  })
  it('une ligne sans signalée ne verse rien au masque', () => {
    const e = etiquetteDiffusionLigne([
      ligne({ nb: 2, dil: 2, sig: 2, grain: 'maille10', masque: 4 }),
      ligne({ nb: 1, dil: 1, sig: 0, grain: 'commune', masque: 1, 'Mois Obs': 6 }),
    ])
    expect(e?.grains).toEqual(['maille10'])
  })
  describe('repli D4, VM sans grains_signales : jamais un compte faux', () => {
    it('maille 10 seule : « maille 10 km » (le plus large qu’une zone reçoive)', () => {
      expect(etiquetteDiffusionLigne([ligne({ nb: 2, dil: 2, sig: 2, grain: 'maille10' })])).toEqual({
        nbSignalees: 2, nbObs: 2, grains: ['maille10'], grainsExacts: false, toutesSignalees: true,
      })
    })
    it('une maille 5 vue : la fourchette maille 5 ou 10', () => {
      expect(etiquetteDiffusionLigne([ligne({ nb: 2, dil: 2, sig: 1, grain: 'maille5' })])?.grains).toEqual(['maille5', 'maille10'])
    })
    it('une commune vue : commune voisine ou une maille', () => {
      expect(etiquetteDiffusionLigne([ligne({ nb: 2, dil: 2, sig: 1, grain: 'commune' })])?.grains).toEqual(['commune', 'maille5', 'maille10'])
    })
    it('grain absent malgré des signalées (incohérence) : la fourchette entière', () => {
      expect(etiquetteDiffusionLigne([ligne({ nb: 2, dil: 2, sig: 2, grain: null })])?.grains).toEqual(['commune', 'maille5', 'maille10'])
    })
  })
  it('masque à 0 avec des signalées (incohérence de VM) : repli sur Grain Dilue, grains non exacts', () => {
    const e = etiquetteDiffusionLigne([ligne({ nb: 2, dil: 2, sig: 2, grain: 'maille5', masque: 0 })])
    expect(e?.grains).toEqual(['maille5', 'maille10'])
    expect(e?.grainsExacts).toBe(false)
  })
  it('les signalées sont bornées par les diluées et Nb Obs, comme partout', () => {
    expect(etiquetteDiffusionLigne([ligne({ nb: 2, dil: 1, sig: 5, grain: 'maille10', masque: 4 })])).toMatchObject({ nbSignalees: 1, nbObs: 2, toutesSignalees: false })
  })
})

describe('grainDiffusionExport (critère négatif 2 : jamais vide)', () => {
  it('precis, grain, mixte', () => {
    expect(grainDiffusionExport([ligne({ nb: 3 })])).toBe('precis')
    expect(grainDiffusionExport([ligne({ nb: 3, dil: 3, sig: 0, grain: 'commune' })])).toBe('commune')
    expect(grainDiffusionExport([ligne({ nb: 3, dil: 1, sig: 1, grain: 'maille10' })])).toBe('mixte')
  })
  it('toute diluée sans grain (incohérence) : mixte, jamais un grain inventé ni precis', () => {
    expect(grainDiffusionExport([ligne({ nb: 2, dil: 2, grain: null })])).toBe('mixte')
  })
  it('aucune ligne : precis (rien de dilué), jamais vide', () => {
    expect(grainDiffusionExport([])).toBe('precis')
  })
})

describe('moisNonLocalises (critère négatif 9)', () => {
  it('un mois entièrement non précis est tramé ; un mois mixte reste plein', () => {
    const rows = [
      ligne({ nb: 2, dil: 2, sig: 1, grain: 'maille10', 'Mois Obs': 1 }),
      ligne({ nb: 3, dil: 1, sig: 0, grain: 'commune', 'Mois Obs': 2 }),
      ligne({ nb: 1, dil: 1, sig: 1, grain: 'maille5', 'Mois Obs': 2, 'Cd Ref': '9' }),
      ligne({ nb: 4, 'Mois Obs': 3 }),
    ]
    expect([...moisNonLocalises(rows)]).toEqual([1])
  })
  it('feed sans les champs : aucun mois tramé', () => {
    expect(moisNonLocalises([ligne({ nb: 4, 'Mois Obs': 3 })]).size).toBe(0)
  })
  it('même règle sur le feed phénologique', () => {
    const p = (m: number, nb: number, dil?: number) => ({
      'Insee (Pheno!Mois!Insee)': 'Z', 'Mois Obs': m, 'CD REF (pheno!mois!insee)': '1', 'Nb Donnees': nb,
      ...(dil === undefined ? {} : { 'Nb Donnees Diluees': dil }),
    })
    expect([...moisNonLocalisesPheno([p(1, 2, 2), p(2, 2, 1), p(3, 2)])]).toEqual([1])
  })
})

describe('fragment SQL', () => {
  it('le grain le plus fin suit GRAINS_DILUTION par array_position, jamais MIN(grain_dilue)', () => {
    expect(SQL_COLONNES_DILUTION_VM).toContain(`ARRAY[${GRAINS_DILUTION.map((g) => `'${g}'`).join(', ')}]::text[]`)
    expect(SQL_COLONNES_DILUTION_VM).toMatch(/MIN\(array_position\(/)
    expect(SQL_COLONNES_DILUTION_VM).not.toMatch(/MIN\(grain_dilue\)/)
  })
  it('palier V5 : les colonnes de la story 7 et le OU des masques, relu sans perte sur le GROUP BY', () => {
    expect(SQL_COLONNES_DILUTION_VM_V5.startsWith(SQL_COLONNES_DILUTION_VM)).toBe(true)
    expect(SQL_COLONNES_DILUTION_VM_V5).toMatch(/bit_or\(grains_signales\)::int AS grains_signales$/)
    expect(SQL_COLONNES_DILUTION_VM).not.toMatch(/grains_signales/)
  })
  it('42703 : colonne absente ; tout autre code non', () => {
    expect(estColonneAbsente({ code: '42703' })).toBe(true)
    expect(estColonneAbsente({ code: '42P01' })).toBe(false)
    expect(estColonneAbsente(null)).toBe(false)
  })
})
