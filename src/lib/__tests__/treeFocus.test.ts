// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  computeBoxFromPoints,
  computeFocusSet,
  deriveFocusKey,
  findFocusPath,
  focusNodeDepth,
  focusNodeKey,
  nodeUid,
  type FocusTreeNode,
} from '../treeFocus'

// Arbre fixture : Vivant → {Animalia → Chordata → Aves, Plantae → Tracheophyta}
const tree: FocusTreeNode = {
  name: 'Vivant',
  level: 0,
  children: [
    {
      name: 'Animalia',
      level: 1,
      children: [
        {
          name: 'Chordata',
          level: 2,
          children: [{ name: 'Aves', level: 3, children: [{ name: 'Passeriformes', level: 4 }] }],
        },
        { name: 'Arthropoda', level: 2, children: [{ name: 'Insecta', level: 3 }] },
      ],
    },
    { name: 'Plantae', level: 1, children: [{ name: 'Tracheophyta', level: 2 }] },
  ],
}

describe('treeFocus — focusNodeKey', () => {
  it('compose `${level}:${name}` et tolère un level absent', () => {
    expect(focusNodeKey(3, 'Aves')).toBe('3:Aves')
    expect(focusNodeKey(undefined, 'Inconnu')).toBe(':Inconnu')
  })
})

describe('treeFocus — nodeUid', () => {
  it('joint le chemin de noms par `.` (réplique le uid Nivo)', () => {
    expect(nodeUid(['Vivant'])).toBe('Vivant')
    expect(nodeUid(['Vivant', 'Animalia', 'Chordata'])).toBe('Vivant.Animalia.Chordata')
  })
})

describe('treeFocus — findFocusPath', () => {
  it('retourne le chemin root→focus (Vivant inclus en tête)', () => {
    const path = findFocusPath(tree, '3:Aves')
    expect(path?.map((n) => n.name)).toEqual(['Vivant', 'Animalia', 'Chordata', 'Aves'])
  })
  it('null si focusKey introuvable ou null', () => {
    expect(findFocusPath(tree, '5:Inexistant')).toBeNull()
    expect(findFocusPath(tree, null)).toBeNull()
    expect(findFocusPath(null, '1:Animalia')).toBeNull()
  })
})

describe('treeFocus — computeFocusSet (ancêtres ∪ focus ∪ descendants)', () => {
  it('focus sur un nœud interne : lignée + descendance (uids path-uniques)', () => {
    const set = computeFocusSet(tree, '2:Chordata')
    // Lignée : Vivant, Animalia, Chordata
    expect(set.has('Vivant')).toBe(true)
    expect(set.has('Vivant.Animalia')).toBe(true)
    expect(set.has('Vivant.Animalia.Chordata')).toBe(true)
    // Descendance : Aves, Passeriformes
    expect(set.has('Vivant.Animalia.Chordata.Aves')).toBe(true)
    expect(set.has('Vivant.Animalia.Chordata.Aves.Passeriformes')).toBe(true)
    // Hors lignée : Arthropoda/Insecta + Plantae grisés
    expect(set.has('Vivant.Animalia.Arthropoda')).toBe(false)
    expect(set.has('Vivant.Animalia.Arthropoda.Insecta')).toBe(false)
    expect(set.has('Vivant.Plantae')).toBe(false)
  })

  it('focus sur une feuille : lignée seule (pas de descendance)', () => {
    const set = computeFocusSet(tree, '4:Passeriformes')
    expect([...set].sort()).toEqual(
      [
        'Vivant',
        'Vivant.Animalia',
        'Vivant.Animalia.Chordata',
        'Vivant.Animalia.Chordata.Aves',
        'Vivant.Animalia.Chordata.Aves.Passeriformes',
      ].sort()
    )
  })

  it('focus null ou introuvable → Set vide (= tout coloré)', () => {
    expect(computeFocusSet(tree, null).size).toBe(0)
    expect(computeFocusSet(tree, '9:Nope').size).toBe(0)
  })

  it('focus = root Vivant → colore tout (reset focus)', () => {
    const set = computeFocusSet(tree, '0:Vivant')
    // Vivant en focus = lignée vide + toute la descendance = tout l'arbre coloré
    expect(set.has('Vivant')).toBe(true)
    expect(set.has('Vivant.Animalia')).toBe(true)
    expect(set.has('Vivant.Plantae')).toBe(true)
    expect(set.has('Vivant.Animalia.Arthropoda.Insecta')).toBe(true)
  })

  // Régression — collision homonyme « Inconnu ». Bug observé : focaliser un ordre dont
  // une famille descendante s'appelle « Inconnu » colorait toutes les familles « Inconnu »
  // sœurs (hors parcours). L'identité path-unique (`nodeUid`) doit l'empêcher.
  it('homonyme « Inconnu » : seul l’Inconnu DU parcours est inclus, pas ceux des lignées sœurs', () => {
    const homonyme: FocusTreeNode = {
      name: 'Vivant',
      level: 0,
      children: [
        {
          name: 'Malacostraca',
          level: 3,
          children: [
            { name: 'Isopoda', level: 4, children: [{ name: 'Inconnu', level: 5 }] },
            { name: 'Decapoda', level: 4, children: [{ name: 'Inconnu', level: 5 }] },
          ],
        },
      ],
    }
    const set = computeFocusSet(homonyme, '4:Isopoda')
    // L'Inconnu sous Isopoda (parcours) est inclus…
    expect(set.has('Vivant.Malacostraca.Isopoda.Inconnu')).toBe(true)
    // …mais PAS l'Inconnu sous Decapoda (hors parcours) ni l'ordre Decapoda.
    expect(set.has('Vivant.Malacostraca.Decapoda.Inconnu')).toBe(false)
    expect(set.has('Vivant.Malacostraca.Decapoda')).toBe(false)
  })
})

describe('treeFocus — focusNodeDepth', () => {
  it('profondeur absolue (root = 0)', () => {
    expect(focusNodeDepth(tree, '0:Vivant')).toBe(0)
    expect(focusNodeDepth(tree, '1:Animalia')).toBe(1)
    expect(focusNodeDepth(tree, '3:Aves')).toBe(3)
    expect(focusNodeDepth(tree, '9:Nope')).toBeNull()
  })
})

describe('treeFocus — deriveFocusKey (source unique = filtre taxo actif)', () => {
  it('prend le rang le plus profond renseigné', () => {
    expect(deriveFocusKey({ selectedRegne: 'Animalia', selectedClasse: 'Aves' })).toBe('3:Aves')
    expect(deriveFocusKey({ selectedRegne: 'Animalia' })).toBe('1:Animalia')
    expect(deriveFocusKey({ selectedFamille: 'Turdidae' })).toBe('5:Turdidae')
  })
  it('valeur multi-sélection → premier élément', () => {
    expect(deriveFocusKey({ selectedOrdre: ['Passeriformes', 'Falconiformes'] })).toBe('4:Passeriformes')
  })
  it('aucun filtre taxo → null (état de base)', () => {
    expect(deriveFocusKey({})).toBeNull()
    expect(deriveFocusKey(null)).toBeNull()
    expect(deriveFocusKey({ selectedRegne: null, selectedFamille: [] })).toBeNull()
  })
})

describe('treeFocus — computeBoxFromPoints', () => {
  it('boîte englobante d’un nuage de points', () => {
    const box = computeBoxFromPoints([
      { x: 10, y: 20 },
      { x: 50, y: 5 },
      { x: 30, y: 80 },
    ])
    expect(box).toEqual({ x: 10, y: 5, w: 40, h: 75 })
  })
  it('un seul point → boîte de taille 0', () => {
    expect(computeBoxFromPoints([{ x: 7, y: 9 }])).toEqual({ x: 7, y: 9, w: 0, h: 0 })
  })
  it('vide → null', () => {
    expect(computeBoxFromPoints([])).toBeNull()
  })
})
