// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du registre des analyses cartographiques — story
 * backlog-choroplethe-analyses-generiques (ADR-01).
 *
 * ⚠️ Aucun test ne compte les entrées du registre : il en contiendra trois un jour, et
 * ce test-là serait le seul à rougir, pour rien (§Tests → Théâtre, à ne pas écrire).
 * Ce qui est testé ici, ce sont les PROPRIÉTÉS que toute entrée doit tenir.
 */
import { describe, it, expect } from 'vitest'
import {
  CHOROPLETH_ANALYSES,
  analysesTriees,
  getAnalyse,
  type ChoroplethAnalyse,
} from '../analyses'

const FAUSSE: ChoroplethAnalyse = {
  // « demain, l'union aura grandi » — le cast EST le scénario testé (ADR-05).
  id: 'test_x' as ChoroplethAnalyse['id'],
  label: 'Analyse de test',
  legendTitle: 'Test',
  icon: () => null,
  order: 99,
  valeur: (r) => r.nb_obs + r.nb_esp,
}

describe('CHOROPLETH_ANALYSES — propriétés de toute entrée', () => {
  it('chaque entrée porte un id, un libellé, une icône, un ordre et un lecteur de ligne', () => {
    for (const a of CHOROPLETH_ANALYSES) {
      expect(a.id).toBeTruthy()
      expect(a.label.length).toBeGreaterThan(0)
      expect(a.legendTitle.length).toBeGreaterThan(0)
      expect(a.icon).toBeTruthy()
      expect(typeof a.order).toBe('number')
      expect(typeof a.valeur).toBe('function')
    }
  })

  it('les ids sont uniques (deux analyses ne peuvent pas se recouvrir dans le store)', () => {
    const ids = CHOROPLETH_ANALYSES.map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('chaque analyse lit une COLONNE DIFFÉRENTE de la ligne servie', () => {
    // ⚠️ Le vrai risque du registre : recopier une entrée sans changer son `valeur`.
    // Deux analyses qui lisent la même colonne peignent la même carte sous deux noms —
    // faute silencieuse (rien ne casse, la carte s'affiche, elle ment).
    const ligne = { code: 'z1', nb_obs: 7, nb_esp: 3 }
    const valeurs = CHOROPLETH_ANALYSES.map((a) => a.valeur(ligne))
    expect(new Set(valeurs).size).toBe(valeurs.length)
  })
})

describe('analysesTriees', () => {
  it('trie par `order`, pas par ordre de déclaration', () => {
    const desordre: ChoroplethAnalyse[] = [
      { ...FAUSSE, id: 'b' as ChoroplethAnalyse['id'], order: 2 },
      { ...FAUSSE, id: 'a' as ChoroplethAnalyse['id'], order: 1 },
    ]
    expect(analysesTriees(desordre).map((a) => a.id)).toEqual(['a', 'b'])
  })

  it('ne mute pas le registre reçu', () => {
    const source: ChoroplethAnalyse[] = [
      { ...FAUSSE, id: 'b' as ChoroplethAnalyse['id'], order: 2 },
      { ...FAUSSE, id: 'a' as ChoroplethAnalyse['id'], order: 1 },
    ]
    analysesTriees(source)
    expect(source.map((a) => a.id)).toEqual(['b', 'a'])
  })
})

describe('getAnalyse', () => {
  it('résout une analyse par son id', () => {
    expect(getAnalyse('species').label).toMatch(/espèces/i)
  })

  it('id inconnu ⇒ repli sur la première analyse, jamais undefined', () => {
    // Un id inconnu peut survivre à une analyse RETIRÉE du registre alors que le store
    // (singleton module) porte encore l'ancienne valeur. Un `undefined` ici ferait
    // planter la carte au lieu de la repeindre sur l'analyse par défaut.
    expect(getAnalyse('analyse_disparue').id).toBe(CHOROPLETH_ANALYSES[0].id)
  })

  it('registre VIDE ⇒ toujours pas undefined (la garantie tient sur le paramètre public)', () => {
    // ⚠️ `analyses` est un PARAMÈTRE public : registre injecté en test, sous-ensemble
    // filtré par la composition admin à venir. Sur `[]`, `analyses[0]` vaut `undefined`
    // — que TypeScript ne voit PAS (`noUncheckedIndexedAccess` inactif) — et la garantie
    // « jamais undefined », portée par un simple type non-nullable, était un mensonge que
    // rien ne pouvait faire rougir. Repéré en revue adverse.
    const resolu = getAnalyse('obs', [])
    expect(resolu).toBeDefined()
    expect(resolu.id).toBe(CHOROPLETH_ANALYSES[0].id)
    // Et le lecteur de valeur reste appelable : c'est lui que la carte invoque.
    expect(typeof resolu.valeur({ nb_obs: 3, nb_esp: 1 })).toBe('number')
  })
})
