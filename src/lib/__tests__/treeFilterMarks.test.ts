// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — `filteredTreeNodeKeys` (story prep-postepic10-13, T4/V4).
 * Le marquage des nœuds filtrés dans l'arbre DÉRIVE de cette fonction pure : son
 * contrat (clés `${level}:${name}`, exclusion de Group2, tolérance string/array)
 * verrouille le comportement visuel sans rendre l'arbre Nivo.
 */
import { describe, it, expect } from 'vitest'
import { filteredTreeNodeKeys } from '../treeFilterMarks'

describe('filteredTreeNodeKeys', () => {
  it('aucun filtre → ensemble vide', () => {
    expect(filteredTreeNodeKeys({}).size).toBe(0)
    expect(
      filteredTreeNodeKeys({ selectedRegne: null, selectedClasse: undefined }).size
    ).toBe(0)
  })

  it('mappe chaque rang hiérarchique à son niveau Nivo', () => {
    const keys = filteredTreeNodeKeys({
      selectedRegne: 'Animalia',
      selectedPhylum: 'Chordata',
      selectedClasse: 'Aves',
      selectedOrdre: 'Passeriformes',
      selectedFamille: 'Paridae',
    })
    expect(keys).toEqual(
      new Set([
        '1:Animalia',
        '2:Chordata',
        '3:Aves',
        '4:Passeriformes',
        '5:Paridae',
      ])
    )
  })

  it('Groupe INPN (selectedGroup2) n’a pas de niveau d’arbre → jamais marqué', () => {
    const keys = filteredTreeNodeKeys({ selectedGroup2: 'Oiseaux', selectedClasse: 'Aves' })
    expect(keys).toEqual(new Set(['3:Aves']))
  })

  it('tolère la multi-sélection (array) et ignore les tableaux vides', () => {
    const keys = filteredTreeNodeKeys({
      selectedFamille: ['Canidae', 'Mustelidae'],
      selectedOrdre: [],
    })
    expect(keys).toEqual(new Set(['5:Canidae', '5:Mustelidae']))
  })

  it('ignore les valeurs vides au sein d’un array', () => {
    expect(filteredTreeNodeKeys({ selectedClasse: ['Aves', ''] })).toEqual(
      new Set(['3:Aves'])
    )
  })
})
