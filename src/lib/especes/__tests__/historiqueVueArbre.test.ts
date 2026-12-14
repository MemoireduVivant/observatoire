// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-vue-derivee-du-filtre-2` (C5, H1) : ce qu'une entrée d'historique de la
 * page `/especes` porte, et comment on la lit. Module pur : lecture défensive (une entrée écrite
 * par une autre page, une autre version, ou effacée par Next ne doit JAMAIS être « devinée »),
 * fusion qui préserve les clés internes de Next (`__NA` : sans elle, Précédent recharge la page),
 * égalité structurelle (sans elle, chaque rendu empilerait une entrée morte).
 */
import { describe, it, expect } from 'vitest'
import {
  avecVueHistorique,
  CLE_HISTORIQUE,
  DELAI_INSCRIPTION_MS,
  estVueVide,
  ligneeDepuisFiltres,
  lireVueHistorique,
  memeVue,
  type VueArbreHistorique,
} from '../historiqueVueArbre'

const LIGNEE_VIDE = {
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
}

const VUE: VueArbreHistorique = {
  v: 1,
  lignee: { ...LIGNEE_VIDE, selectedClasse: 'Aves' },
  activeNode: { rang: 'classe', cdRef: 185961, nom: 'Aves', nbObs: 12, nbEspeces: 3 },
  racineZoom: { kind: 'supra', rang: 'classe', lbNom: 'Aves' },
}

describe('lireVueHistorique', () => {
  it('lit une entrée bien formée', () => {
    expect(lireVueHistorique({ __NA: true, [CLE_HISTORIQUE]: VUE })).toEqual(VUE)
  })

  it('lit une lignée multi-valuée (listes déroulantes)', () => {
    const vue = { ...VUE, lignee: { ...LIGNEE_VIDE, selectedClasse: ['Aves', 'Insecta'] } }
    expect(lireVueHistorique({ [CLE_HISTORIQUE]: vue })).toEqual(vue)
  })

  it('lit un état vide (vue globale, aucun filtre)', () => {
    const vide: VueArbreHistorique = { v: 1, lignee: LIGNEE_VIDE, activeNode: null, racineZoom: null }
    expect(lireVueHistorique({ [CLE_HISTORIQUE]: vide })).toEqual(vide)
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['une chaîne', 'x'],
    ['un état sans la clé', { __NA: true }],
    ['une autre version', { [CLE_HISTORIQUE]: { ...VUE, v: 2 } }],
    ['une lignée incomplète', { [CLE_HISTORIQUE]: { ...VUE, lignee: { selectedClasse: 'Aves' } } }],
    ['une lignée de type faux', { [CLE_HISTORIQUE]: { ...VUE, lignee: { ...LIGNEE_VIDE, selectedClasse: 3 } } }],
    ['une racine mal formée', { [CLE_HISTORIQUE]: { ...VUE, racineZoom: { rang: 'classe' } } }],
    ['une racine de rang inconnu', { [CLE_HISTORIQUE]: { ...VUE, racineZoom: { kind: 'supra', rang: 'genre', lbNom: 'X' } } }],
    ['un nœud actif mal formé', { [CLE_HISTORIQUE]: { ...VUE, activeNode: { rang: 'classe' } } }],
    ['un nœud actif espèce sans fiche', { [CLE_HISTORIQUE]: { ...VUE, activeNode: { rang: 'espece', cdRef: 1, nom: 'x' } } }],
  ])('rejette %s', (_cas, state) => {
    expect(lireVueHistorique(state)).toBeNull()
  })
})

describe('avecVueHistorique : fusion qui préserve Next.js', () => {
  it('garde `__NA` et toutes les clés inconnues, pose la sienne', () => {
    const tree = ['', {}]
    const fusion = avecVueHistorique({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: tree, autre: 1 }, VUE)
    expect(fusion.__NA).toBe(true)
    expect(fusion.__PRIVATE_NEXTJS_INTERNALS_TREE).toBe(tree)
    expect(fusion.autre).toBe(1)
    expect(fusion[CLE_HISTORIQUE]).toEqual(VUE)
  })

  it('remplace une vue précédente sans toucher au reste', () => {
    const avant = avecVueHistorique({ __NA: true }, VUE)
    const vide: VueArbreHistorique = { v: 1, lignee: LIGNEE_VIDE, activeNode: null, racineZoom: null }
    const apres = avecVueHistorique(avant, vide)
    expect(apres.__NA).toBe(true)
    expect(apres[CLE_HISTORIQUE]).toEqual(vide)
  })

  it('un état nul ou non objet donne un objet neuf (jamais un throw)', () => {
    expect(avecVueHistorique(null, VUE)).toEqual({ [CLE_HISTORIQUE]: VUE })
    expect(avecVueHistorique('x', VUE)).toEqual({ [CLE_HISTORIQUE]: VUE })
  })
})

describe('memeVue : égalité structurelle', () => {
  it('égale à elle-même et à une copie profonde', () => {
    expect(memeVue(VUE, structuredClone(VUE))).toBe(true)
  })

  it('tableaux comparés élément par élément, ordre compris', () => {
    const a = { ...VUE, lignee: { ...LIGNEE_VIDE, selectedClasse: ['Aves', 'Insecta'] } }
    expect(memeVue(a, structuredClone(a))).toBe(true)
    expect(memeVue(a, { ...a, lignee: { ...a.lignee, selectedClasse: ['Insecta', 'Aves'] } })).toBe(false)
    expect(memeVue(a, { ...a, lignee: { ...a.lignee, selectedClasse: 'Aves' } })).toBe(false)
  })

  it.each([
    ['la lignée', { ...VUE, lignee: { ...LIGNEE_VIDE, selectedOrdre: 'Passeriformes' } }],
    ['la racine', { ...VUE, racineZoom: null }],
    ['le nœud actif', { ...VUE, activeNode: null }],
  ])('distingue %s', (_cas, autre) => {
    expect(memeVue(VUE, autre as VueArbreHistorique)).toBe(false)
  })

  it('`null` n’égale qu’un `null`', () => {
    expect(memeVue(null, null)).toBe(true)
    expect(memeVue(VUE, null)).toBe(false)
  })
})

describe('ligneeDepuisFiltres', () => {
  it('ne retient QUE les cinq clés de lignée', () => {
    const l = ligneeDepuisFiltres({ ...LIGNEE_VIDE, selectedClasse: 'Aves', selectedGroup2: 'Oiseaux' } as never)
    expect(l).toEqual({ ...LIGNEE_VIDE, selectedClasse: 'Aves' })
  })
})

it('le délai d’inscription est celui d’un double clic', () => {
  expect(DELAI_INSCRIPTION_MS).toBe(500)
})

describe('estVueVide : la vue que rend la corbeille', () => {
  const VIDE: VueArbreHistorique = { v: 1, lignee: { ...LIGNEE_VIDE }, activeNode: null, racineZoom: null }
  it('lignée vide (tableau vide compris), aucun actif, aucune racine ⇒ vide', () => {
    expect(estVueVide(VIDE)).toBe(true)
    expect(estVueVide({ ...VIDE, lignee: { ...LIGNEE_VIDE, selectedClasse: [] } })).toBe(true)
  })
  it('une clé de lignée, un actif ou une racine ⇒ non vide', () => {
    expect(estVueVide(VUE)).toBe(false)
    expect(estVueVide({ ...VIDE, lignee: { ...LIGNEE_VIDE, selectedOrdre: ['Passeriformes'] } })).toBe(false)
    expect(estVueVide({ ...VIDE, racineZoom: VUE.racineZoom })).toBe(false)
    expect(estVueVide({ ...VIDE, activeNode: VUE.activeNode })).toBe(false)
  })
})
