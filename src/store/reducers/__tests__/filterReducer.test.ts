// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  toggleMultiValue,
  toggleScalarValue,
  reduceFilterEvent,
  insertStatIntoOrder,
  reduceMulti,
  reduceSingle,
  reduceByMode,
  MULTI_FILTERS,
} from '../filterReducer'
import { FILTER_REGISTRY } from '@/lib/filterConfig'
import type { FilterState } from '@/types'

// --- Primitive toggleMultiValue (cœur du toggle intelligent extrait) ---

describe('toggleMultiValue — toggle intelligent multi-sélection', () => {
  it('value null → null (reset explicite)', () => {
    expect(toggleMultiValue(3, null)).toBeNull()
    expect(toggleMultiValue([3, 6], null)).toBeNull()
  })

  it('aucune valeur courante → scalaire', () => {
    expect(toggleMultiValue(null, 3)).toBe(3)
  })

  it('scalaire identique → null (toggle off)', () => {
    expect(toggleMultiValue(3, 3)).toBeNull()
  })

  it('scalaire différent → promotion en tableau', () => {
    expect(toggleMultiValue(3, 6)).toEqual([3, 6])
  })

  it('ajoute à un tableau existant', () => {
    expect(toggleMultiValue([3, 6], 9)).toEqual([3, 6, 9])
  })

  it('retire d\'un tableau → retombe au scalaire si 1 restant', () => {
    expect(toggleMultiValue([3, 6], 3)).toBe(6)
  })

  it('retire l\'unique valeur d\'un tableau → null', () => {
    expect(toggleMultiValue([3], 3)).toBeNull()
  })

  it('ne mute pas le tableau d\'entrée (pureté)', () => {
    const input = [3, 6]
    toggleMultiValue(input, 9)
    expect(input).toEqual([3, 6])
  })
})

describe('toggleScalarValue — toggle scalaire simple', () => {
  it('même valeur → null', () => {
    expect(toggleScalarValue('Oiseaux', 'Oiseaux')).toBeNull()
  })
  it('valeur différente → remplace', () => {
    expect(toggleScalarValue('Oiseaux', 'Mammifères')).toBe('Mammifères')
  })
  it('value null → null', () => {
    expect(toggleScalarValue('Oiseaux', null)).toBeNull()
  })
})

// --- Dispatch `mode` par axe (story 17-1, A5) ---

describe('reduceMulti — chemin mode:"multi" (= toggleMultiValue, byte-identique)', () => {
  // Mêmes cas que toggleMultiValue : reduceMulti est un NOM sur le chemin multi existant.
  const cases: Array<[string | number | (string | number)[] | null, string | number | null]> = [
    [null, 3],
    [3, 3],
    [3, 6],
    [[3, 6], 9],
    [[3, 6], 3],
    [[3], 3],
    [3, null],
    [[3, 6], null],
  ]
  it('équivaut à toggleMultiValue sur tous les cas de référence', () => {
    for (const [current, value] of cases) {
      expect(reduceMulti(current as never, value as never)).toEqual(
        toggleMultiValue(current as never, value as never),
      )
    }
  })

  it('ne mute pas le tableau d\'entrée (pureté)', () => {
    const input = [3, 6]
    reduceMulti(input, 9)
    expect(input).toEqual([3, 6])
  })
})

describe('reduceSingle — chemin mode:"single" (set exclusif, forme array)', () => {
  it('pose une valeur → tableau d\'1 élément (JAMAIS un scalaire nu, AC-9.4)', () => {
    expect(reduceSingle(null, 'Sylvietta')).toEqual(['Sylvietta'])
    expect(reduceSingle('Autre', 'Sylvietta')).toEqual(['Sylvietta'])
  })

  it('remplacement de branche : une autre valeur écrase (set exclusif)', () => {
    expect(reduceSingle(['Oiseaux'], 'Insectes')).toEqual(['Insectes'])
  })

  it('re-clic de la valeur active → retour au défaut (null), forme array ou scalaire', () => {
    expect(reduceSingle(['Sylvietta'], 'Sylvietta')).toBeNull()
    expect(reduceSingle('Sylvietta', 'Sylvietta')).toBeNull()
  })

  it('value null → défaut (null)', () => {
    expect(reduceSingle(['Sylvietta'], null)).toBeNull()
  })

  it('invariant anti-vide : value ∉ domain → défaut (null), jamais un singleton hors-domaine', () => {
    expect(reduceSingle(null, 'Fantome', ['Sylvietta', 'Oiseaux'])).toBeNull()
    expect(reduceSingle(null, 'Oiseaux', ['Sylvietta', 'Oiseaux'])).toEqual(['Oiseaux'])
  })

  it('ne mute pas le tableau d\'entrée (pureté)', () => {
    const input = ['Oiseaux']
    reduceSingle(input, 'Insectes')
    expect(input).toEqual(['Oiseaux'])
  })
})

describe('reduceByMode — dispatch pur (story 17-1)', () => {
  it('undefined ≡ "multi" (défaut implicite rétrocompat, AC-9.5b)', () => {
    const cases: Array<[number | number[] | null, number | null]> = [
      [null, 3], [3, 3], [3, 6], [[3, 6], 9], [[3, 6], 3], [[3], 3],
    ]
    for (const [current, value] of cases) {
      expect(reduceByMode(undefined, current, value)).toEqual(reduceByMode('multi', current, value))
    }
  })

  it('"multi" route vers reduceMulti (byte-identique toggleMultiValue)', () => {
    expect(reduceByMode('multi', [3, 6], 9)).toEqual(toggleMultiValue([3, 6], 9))
    expect(reduceByMode('multi', 3, 3)).toEqual(toggleMultiValue(3, 3))
  })

  it('"single" route vers reduceSingle (set exclusif forme array)', () => {
    expect(reduceByMode('single', ['Oiseaux'], 'Insectes')).toEqual(reduceSingle(['Oiseaux'], 'Insectes'))
    expect(reduceByMode('single', null, 'Sylvietta')).toEqual(['Sylvietta'])
  })

  it('"single" propage l\'invariant anti-vide via domain', () => {
    expect(reduceByMode('single', null, 'Fantome', ['Oiseaux'])).toBeNull()
  })
})

// --- Cohérence MULTI_FILTERS ≡ mode:"multi" (formalisation territoire, story 17-1 T4) ---

describe('cohérence MULTI_FILTERS ≡ mode (territoire formalisé sans ré-écriture runtime)', () => {
  it('tout FilterDef avec stateKey : (mode ?? "multi") === "multi" ⟺ MULTI_FILTERS.includes(stateKey)', () => {
    for (const def of FILTER_REGISTRY) {
      if (!def.stateKey) continue
      const isMulti = (def.mode ?? 'multi') === 'multi'
      expect(isMulti).toBe(MULTI_FILTERS.includes(def.stateKey))
    }
  })

  it('aucun axe registry territoire ne déclare mode:"single" en 17-1 (premier single = 17-5)', () => {
    expect(FILTER_REGISTRY.filter((d) => d.mode === 'single')).toEqual([])
  })
})

// --- reduceFilterEvent (réducteur territoire pur — parité avec applyFilterEvent) ---

const EMPTY: FilterState = {
  selectedGroupe: null, selectedGroup2: null, selectedMois: null,
  selectedRegne: null, selectedPhylum: null, selectedClasse: null,
  selectedOrdre: null, selectedFamille: null, selectedAnnee: null,
  selectedRedListCategory: null, selectedStatutReglementaire: null,
  selectedLrPortee: null, selectedLrRegion: null, selectedTriEspeces: null, selectedObservationEspeces: null,
  selectedRaccourcisEspeces: null,
  selectedEspece: null, selectedDate: null, anneeDebut: null, anneeFin: null,
  excludeIncompleteYear: true, activeFilters: [],
}

describe('reduceFilterEvent — réducteur pur (corps extrait de applyFilterEvent)', () => {
  it('multi-filtre : pose une valeur + recompute activeFilters', () => {
    const out = reduceFilterEvent({ filters: EMPTY }, { filterKey: 'selectedMois', value: 3, source: 't' })
    expect(out.filters.selectedMois).toBe(3)
    expect(out.filters.activeFilters).toContain('selectedMois')
  })

  it('multi-filtre : second clic distinct → tableau', () => {
    const s1 = reduceFilterEvent({ filters: EMPTY }, { filterKey: 'selectedMois', value: 3, source: 't' })
    const s2 = reduceFilterEvent(s1, { filterKey: 'selectedMois', value: 6, source: 't' })
    expect(s2.filters.selectedMois).toEqual([3, 6])
  })

  it('scalaire : toggle off → null + retiré des activeFilters', () => {
    const s1 = reduceFilterEvent({ filters: EMPTY }, { filterKey: 'selectedGroupe', value: 'Oiseaux', source: 't' })
    const s2 = reduceFilterEvent(s1, { filterKey: 'selectedGroupe', value: 'Oiseaux', source: 't' })
    expect(s2.filters.selectedGroupe).toBeNull()
    expect(s2.filters.activeFilters).not.toContain('selectedGroupe')
  })

  it('excludeIncompleteYear (clé exclue) jamais dans activeFilters', () => {
    const out = reduceFilterEvent({ filters: EMPTY }, { filterKey: 'selectedGroupe', value: 'Oiseaux', source: 't' })
    expect(out.filters.activeFilters).not.toContain('excludeIncompleteYear')
    expect(out.filters.activeFilters).not.toContain('activeFilters')
  })

  it('idempotence toggle : deux clics identiques ramènent au filtre vide', () => {
    const s1 = reduceFilterEvent({ filters: EMPTY }, { filterKey: 'selectedMois', value: 3, source: 't' })
    const s2 = reduceFilterEvent(s1, { filterKey: 'selectedMois', value: 3, source: 't' })
    expect(s2.filters.selectedMois).toBeNull()
  })

  it('ne mute pas le state d\'entrée (pureté)', () => {
    const snapshot = JSON.parse(JSON.stringify(EMPTY))
    reduceFilterEvent({ filters: EMPTY }, { filterKey: 'selectedMois', value: 3, source: 't' })
    expect(EMPTY).toEqual(snapshot)
  })
})

// --- insertStatIntoOrder (face-à-face half/full extrait) ---

describe('insertStatIntoOrder — face-à-face half/full (primitive partagée)', () => {
  // Registre de test minimal : a/b/c = half, X/Y = full.
  const widthOf = (k: string): 'half' | 'full' | undefined =>
    ['a', 'b', 'c', 'd'].includes(k) ? 'half' : ['X', 'Y'].includes(k) ? 'full' : undefined

  it('full → append en fin', () => {
    expect(insertStatIntoOrder(['a'], 'X', widthOf)).toEqual(['a', 'X'])
  })

  it('half avec count pair → append', () => {
    expect(insertStatIntoOrder([], 'a', widthOf)).toEqual(['a'])
    expect(insertStatIntoOrder(['a', 'b'], 'c', widthOf)).toEqual(['a', 'b', 'c'])
  })

  it('half avec orphelin (count impair) → insère juste après le dernier half', () => {
    // ['a'(half), 'X'(full)] + 'b'(half) → 'b' s'insère après 'a' (face-à-face)
    expect(insertStatIntoOrder(['a', 'X'], 'b', widthOf)).toEqual(['a', 'b', 'X'])
  })

  it('clé inconnue (width undefined) → append', () => {
    expect(insertStatIntoOrder(['a'], 'inconnu', widthOf)).toEqual(['a', 'inconnu'])
  })

  it('ne mute pas l\'ordre d\'entrée (pureté)', () => {
    const order = ['a', 'X']
    insertStatIntoOrder(order, 'b', widthOf)
    expect(order).toEqual(['a', 'X'])
  })
})
