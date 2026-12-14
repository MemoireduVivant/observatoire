// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'accord entre sources de la relecture (story `backlog-noms-fr-1`, T5) : partie pure du script
 * `scripts/noms-fr/enrichir-gbif.ts`. Un nom d'iNaturalist seul est « à vérifier » : souvent une
 * traduction de l'anglais.
 */
import { describe, it, expect } from 'vitest'
import { calculerAccord, cleNom } from '../../../../scripts/noms-fr/enrichir-gbif'

describe('cleNom', () => {
  it('casse, accents, tirets et pluriel ignorés', () => {
    expect(cleNom('Taupin')).toBe(cleNom('taupins'))
    expect(cleNom('Guêpes-coucous')).toBe(cleNom('guepe coucou'))
  })
})

describe('calculerAccord', () => {
  it('iNaturalist et TaxRef d’accord : confiance forte, nom d’iNaturalist', () => {
    expect(calculerAccord('Taupin', 'Taupins', [{ nom: 'Taupins', source: 'TAXREF' }])).toEqual({ proposition: 'Taupins', accord: 2, confiance: 'forte' })
  })

  it('iNaturalist seul : à vérifier (possible traduction de l’anglais)', () => {
    expect(calculerAccord('', 'Perlides vertes', [])).toEqual({ proposition: 'Perlides vertes', accord: 1, confiance: 'a-verifier' })
  })

  it('TaxRef compte une fois, qu’il vienne du brouillon ou de GBIF', () => {
    expect(calculerAccord('Grèbe', '', [{ nom: 'Grèbes', source: 'TAXREF' }]).accord).toBe(1)
  })

  it('le nom le plus partagé l’emporte sur iNaturalist isolé', () => {
    const a = calculerAccord('Guêpe-coucou', 'Guêpes dorées', [
      { nom: 'Guêpes coucou', source: 'Catalogue of Life' },
      { nom: 'Guêpe-coucou', source: 'TAXREF' },
    ])
    expect(a).toMatchObject({ accord: 2, confiance: 'forte' })
    expect(cleNom(a.proposition)).toBe(cleNom('Guêpe-coucou'))
  })

  it('aucune source : rien', () => {
    expect(calculerAccord('', '', [])).toEqual({ proposition: '', accord: 0, confiance: 'aucune' })
  })
})
