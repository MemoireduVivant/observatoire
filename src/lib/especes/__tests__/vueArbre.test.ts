// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-vue-derivee-du-filtre-1` (T1, D1) : la racine de la vue de l'arbre est
 * une FONCTION PURE du filtre et de la racine de zoom. Table de cas de la décision D1 :
 *  - pas de filtre ⇒ `null` (vue globale, M4) ;
 *  - la cible est la racine de zoom ou un de ses descendants ⇒ la racine de zoom (M1) ;
 *  - la cible est hors du sous-arbre ⇒ `null` (filtre posé ailleurs : dropdowns, card espèce…) ;
 *  - racine introuvable dans l'arbre (refresh de VM) ⇒ `null`, jamais une vue vide.
 */
import { describe, it, expect } from 'vitest'
import { buildTaxoTree } from '../buildTaxoTree'
import type { SupraCoord, TaxoSpecies } from '@/components/dashboards/representations/types'
import { cibleDepuisFiltre, ciblesDepuisFiltre, racineEffective, memeNoeud } from '../vueArbre'

function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: '', phylum: '', classe: '', ordre: '', famille: '', ...o }
}

const SPECIES: Array<[string, TaxoSpecies]> = [
  ['10', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 10 })],
  ['20', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Accipitriformes', famille: 'Accipitridae', cdRefSp: 20 })],
  ['30', sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Hymenoptera', famille: 'Apidae', cdRefSp: 30 })],
  ['40', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Fabales', famille: 'Fabaceae', cdRefSp: 40 })],
]

const ROOT = buildTaxoTree(new Map(SPECIES), new Set(SPECIES.map(([k]) => k)))

const c = (rang: SupraCoord['rang'], lbNom: string): SupraCoord => ({ kind: 'supra', rang, lbNom })
const AVES = c('classe', 'Aves')
const CHORDATA = c('phylum', 'Chordata')
const PASSERI = c('ordre', 'Passeriformes')
const INSECTA = c('classe', 'Insecta')

describe('cibleDepuisFiltre : le taxon filtré le plus profond', () => {
  it('aucun filtre ⇒ null', () => {
    expect(cibleDepuisFiltre(null)).toBeNull()
    expect(cibleDepuisFiltre({})).toBeNull()
    expect(cibleDepuisFiltre({ selectedRegne: null, selectedClasse: [] })).toBeNull()
  })

  it('prend le rang le plus profond renseigné (jumeau de `deriveFocusKey`)', () => {
    expect(cibleDepuisFiltre({ selectedRegne: 'Animalia', selectedClasse: 'Aves' })).toEqual(AVES)
    expect(cibleDepuisFiltre({ selectedOrdre: 'Passeriformes' })).toEqual(PASSERI)
    expect(cibleDepuisFiltre({ selectedFamille: 'Apidae', selectedPhylum: 'Chordata' })).toEqual(
      c('famille', 'Apidae')
    )
  })

  it('multi-sélection : premier élément (même règle que `deriveFocusKey`)', () => {
    expect(cibleDepuisFiltre({ selectedClasse: ['Aves', 'Insecta'] })).toEqual(AVES)
  })
})

describe('racineEffective : règles D1', () => {
  it('sans racine de zoom ⇒ null, quel que soit le filtre', () => {
    expect(racineEffective(ROOT, null, AVES)).toBeNull()
  })

  it('sans filtre ⇒ null (M4 : vider le filtre ramène à la vue globale)', () => {
    expect(racineEffective(ROOT, AVES, null)).toBeNull()
  })

  it('cible = racine de zoom ⇒ la racine (double clic)', () => {
    expect(racineEffective(ROOT, AVES, AVES)).toEqual(AVES)
  })

  it('cible descendante ⇒ la racine inchangée (M1 : un simple clic ne bouge pas la vue)', () => {
    expect(racineEffective(ROOT, AVES, PASSERI)).toEqual(AVES)
    expect(racineEffective(ROOT, AVES, c('famille', 'Turdidae'))).toEqual(AVES)
  })

  it('cible hors du sous-arbre ⇒ null (filtre posé ailleurs)', () => {
    expect(racineEffective(ROOT, AVES, INSECTA)).toBeNull()
    // Un ANCÊTRE de la racine n'est pas dans son sous-arbre non plus.
    expect(racineEffective(ROOT, AVES, CHORDATA)).toBeNull()
  })

  it('racine introuvable dans l’arbre (refresh de VM) ⇒ null, jamais une vue vide', () => {
    expect(racineEffective(ROOT, c('classe', 'Mammalia'), c('classe', 'Mammalia'))).toBeNull()
  })

  it('cible introuvable ⇒ null', () => {
    expect(racineEffective(ROOT, AVES, c('ordre', 'Inexistant'))).toBeNull()
  })

  it('arbre absent (catalogue en chargement) ⇒ null', () => {
    expect(racineEffective(null, AVES, AVES)).toBeNull()
  })

  it('l’identité est `rang` + `lbNom` : un homonyme d’un autre rang n’est pas la racine', () => {
    expect(racineEffective(ROOT, c('ordre', 'Aves'), AVES)).toBeNull()
  })
})

describe('revue du 2026-09-29 : multi-sélection et racine sans enfant', () => {
  it('ciblesDepuisFiltre rend TOUTES les valeurs du rang le plus profond', () => {
    expect(ciblesDepuisFiltre({ selectedClasse: ['Aves', 'Insecta'] })).toEqual([AVES, INSECTA])
    expect(ciblesDepuisFiltre({ selectedRegne: 'Animalia', selectedOrdre: 'Passeriformes' })).toEqual([PASSERI])
    expect(ciblesDepuisFiltre({ selectedClasse: [] })).toEqual([])
  })

  it('listes déroulantes : zoomé sur Aves, Insecta AJOUTÉ ⇒ vue globale, quel que soit l’ordre', () => {
    expect(racineEffective(ROOT, AVES, [AVES, INSECTA])).toBeNull()
    expect(racineEffective(ROOT, AVES, [INSECTA, AVES])).toBeNull()
  })

  it('plusieurs cibles, toutes dans le sous-arbre ⇒ la racine tient', () => {
    expect(racineEffective(ROOT, AVES, [PASSERI, c('ordre', 'Accipitriformes')])).toEqual(AVES)
  })

  it('une racine sans enfant (famille) ⇒ null : jamais un dessin vide', () => {
    const turdidae = c('famille', 'Turdidae')
    expect(racineEffective(ROOT, turdidae, turdidae)).toBeNull()
  })
})

describe('memeNoeud', () => {
  it('compare rang et nom, tolère null', () => {
    expect(memeNoeud(AVES, c('classe', 'Aves'))).toBe(true)
    expect(memeNoeud(AVES, c('ordre', 'Aves'))).toBe(false)
    expect(memeNoeud(AVES, null)).toBe(false)
    expect(memeNoeud(null, null)).toBe(false)
  })
})
