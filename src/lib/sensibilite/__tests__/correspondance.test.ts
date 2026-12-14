// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Correspondance SINP vers grain de diffusion (story `backlog-sensibilite-2`, AC1).
 *
 * Ce que ces tests tiennent : la table est fermée (six codes, ni plus ni moins), un code absent
 * ou hors table ne donne jamais `precis`, et rien ne traite le code comme un nombre (`1b`
 * l'interdit).
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import {
  CORRESPONDANCE_SINP,
  GRAINS,
  MODE_PAR_GRAIN,
  grainPour,
  rangDuGrain,
} from '../correspondance'
import { empreinteCorrespondance, lignesCanoniques } from '../correspondanceEmpreinte'

describe('table de correspondance', () => {
  it('porte exactement les six codes SINP relevés en base', () => {
    expect([...CORRESPONDANCE_SINP.keys()].sort()).toEqual(['0', '1', '1b', '2', '3', '4'])
  })

  it('traduit chaque code vers son grain et son mode (cadrage §3 et §8)', () => {
    expect(Object.fromEntries(CORRESPONDANCE_SINP)).toEqual({
      '0': { grain: 'precis', mode: 'precis' },
      '1': { grain: 'commune', mode: 'dilution' },
      '1b': { grain: 'maille5', mode: 'dilution' },
      '2': { grain: 'maille10', mode: 'dilution' },
      '3': { grain: 'departement', mode: 'contenance' },
      '4': { grain: 'non_diffuse', mode: 'exclusion' },
    })
  })

  it('donne à chaque grain le mode qui lui revient, sans exception', () => {
    for (const { grain, mode } of CORRESPONDANCE_SINP.values()) {
      expect(MODE_PAR_GRAIN[grain]).toBe(mode)
    }
  })

  it('range les grains du plus fin au plus large', () => {
    expect(GRAINS).toEqual(['precis', 'commune', 'maille5', 'maille10', 'departement', 'non_diffuse'])
    expect(rangDuGrain('precis')).toBeLessThan(rangDuGrain('maille5'))
    expect(rangDuGrain('maille5')).toBeLessThan(rangDuGrain('maille10'))
    expect(rangDuGrain('departement')).toBeLessThan(rangDuGrain('non_diffuse'))
  })
})

describe('grainPour', () => {
  it('lit un code de la table', () => {
    expect(grainPour('1b')).toEqual({ grain: 'maille5', motif: 'table' })
    expect(grainPour('0')).toEqual({ grain: 'precis', motif: 'table' })
    expect(grainPour('4')).toEqual({ grain: 'non_diffuse', motif: 'table' })
  })

  it('rend non_diffuse avec le motif « defaut » pour un code absent', () => {
    expect(grainPour(null)).toEqual({ grain: 'non_diffuse', motif: 'defaut' })
    expect(grainPour(undefined)).toEqual({ grain: 'non_diffuse', motif: 'defaut' })
  })

  it.each([
    ['5'],
    ['1B'],
    [' 1b'],
    ['1b '],
    ['01'],
    ['0.0'],
    [''],
    ['2c'],
    ['__proto__'],
    ['toString'],
    ['constructor'],
  ])('rend non_diffuse avec le motif « inconnu » pour le code mal formé %j', (code) => {
    expect(grainPour(code)).toEqual({ grain: 'non_diffuse', motif: 'inconnu' })
  })

  it('refuse un nombre glissé à la place du texte (un id_nomenclature, par exemple)', () => {
    expect(grainPour(0 as unknown as string)).toEqual({ grain: 'non_diffuse', motif: 'inconnu' })
    expect(grainPour(2 as unknown as string)).toEqual({ grain: 'non_diffuse', motif: 'inconnu' })
  })

  it('ne rend jamais precis hors du code 0', () => {
    const codes = ['1', '1b', '2', '3', '4', '5', '', 'precis', '00', null]
    for (const code of codes) expect(grainPour(code).grain).not.toBe('precis')
  })
})

describe('le code reste du texte', () => {
  it('aucun parseInt ni Number() dans le module de correspondance', () => {
    const source = fs.readFileSync(path.resolve(__dirname, '../correspondance.ts'), 'utf8')
    expect(source).not.toMatch(/\bparseInt\s*\(/)
    expect(source).not.toMatch(/\bparseFloat\s*\(/)
    expect(source).not.toMatch(/\bNumber\s*\(/)
  })
})

describe('empreinte de la table', () => {
  it('sérialise une ligne par code, triée, séparateur tabulation', () => {
    expect(lignesCanoniques()).toEqual([
      '0\tprecis\tprecis',
      '1\tcommune\tdilution',
      '1b\tmaille5\tdilution',
      '2\tmaille10\tdilution',
      '3\tdepartement\tcontenance',
      '4\tnon_diffuse\texclusion',
    ])
  })

  it('rend un sha256 hexadécimal stable', () => {
    expect(empreinteCorrespondance()).toMatch(/^[0-9a-f]{64}$/)
    expect(empreinteCorrespondance()).toBe(empreinteCorrespondance())
  })
})
