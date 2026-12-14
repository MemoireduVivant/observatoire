// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * backlog-filtre-taxo-unifie-territoire : registre et défauts du champ « Groupe taxonomique ».
 *
 * ⚠️ Branche non couvrable en E2E (serveur Playwright sans DB ⇒ toujours la branche défaut,
 * donc champ absent). La preuve est ici, par les FONCTIONS, jamais par lecture du littéral.
 */
import { describe, expect, it } from 'vitest'
import {
  FILTER_REGISTRY,
  getDefaultFilterItems,
  mergeFilterItemsWithRegistry,
  resolveTerritoireFilterSections,
  type FilterDef,
} from '../filterConfig'

/** Les 11 clés d'avant la story, dans leur ordre : la barre d'une instance vierge. */
const CLES_HISTORIQUES = [
  'espece', 'regne', 'phylum', 'classe', 'ordre', 'famille', 'group2_inpn',
  'liste_rouge', 'statuts_regl', 'mois', 'annees',
]

describe('AC1 : entrée taxon_unifie du registre', () => {
  it('existe, libellée « Groupe taxonomique », catégorie taxo, désactivée par défaut', () => {
    const def = FILTER_REGISTRY.find((f) => f.key === 'taxon_unifie')
    expect(def).toBeDefined()
    expect(def!.label).toBe('Groupe taxonomique')
    expect(def!.category).toBe('taxo')
    expect(def!.defaultEnabled).toBe(false)
  })

  it("ne porte ni vmColumn ni stateKey : c'est une saisie qui écrit dans six clés existantes", () => {
    const def = FILTER_REGISTRY.find((f) => f.key === 'taxon_unifie')!
    expect(def.vmColumn).toBeUndefined()
    expect(def.stateKey).toBeUndefined()
    expect(def.valeursLatines).toBeUndefined()
  })
})

describe('AC2 : instance vierge : la barre est celle d’avant la story', () => {
  it.each([
    ['clé absente', undefined],
    ['clé nulle', null],
    ['tableau vide', []],
  ])('%s ⇒ les 11 filtres historiques, sans le champ unifié', (_nom, saved) => {
    const { defaut, avance } = resolveTerritoireFilterSections(saved as never)
    expect(defaut).toEqual(CLES_HISTORIQUES)
    expect(avance).toEqual([])
    expect(defaut).not.toContain('taxon_unifie')
  })
})

describe('AC3 / G3 : instance déjà réglée : le membre neuf arrive décoché', () => {
  it('mergeFilterItemsWithRegistry ajoute taxon_unifie à enabled: false', () => {
    const configSansLeMembre = CLES_HISTORIQUES.map((key, order) => ({ key, label: key, enabled: true, order }))
    const fusion = mergeFilterItemsWithRegistry(configSansLeMembre, FILTER_REGISTRY)
    const item = fusion.find((i) => i.key === 'taxon_unifie')
    expect(item).toEqual({ key: 'taxon_unifie', label: 'Groupe taxonomique', enabled: false, order: 11 })
  })

  it('le résolveur territoire ne le rend donc pas tant que l’admin ne l’a pas coché', () => {
    const configSansLeMembre = CLES_HISTORIQUES.map((key, order) => ({ key, label: key, enabled: true, order }))
    const { defaut, avance } = resolveTerritoireFilterSections(configSansLeMembre)
    expect([...defaut, ...avance]).not.toContain('taxon_unifie')
  })

  it('coché par l’admin, il est rendu à sa position et dans sa section', () => {
    const config = [
      ...CLES_HISTORIQUES.map((key, order) => ({ key, label: key, enabled: true, order })),
      { key: 'taxon_unifie', label: 'x', enabled: true, order: 0, section: 'avance' as const },
    ]
    const { defaut, avance } = resolveTerritoireFilterSections(config)
    expect(defaut).toEqual(CLES_HISTORIQUES)
    expect(avance).toEqual(['taxon_unifie'])
  })
})

describe('G1 : defaultEnabled honoré par le constructeur de défauts', () => {
  it('une entrée à defaultEnabled: false ressort décochée, les 11 historiques cochées', () => {
    const items = getDefaultFilterItems()
    expect(items.find((i) => i.key === 'taxon_unifie')?.enabled).toBe(false)
    for (const key of CLES_HISTORIQUES) {
      expect(items.find((i) => i.key === key)?.enabled, key).toBe(true)
    }
  })

  it("idiome `!== false` : un registre où le champ est ABSENT reste tout coché (jamais `=== true`)", () => {
    const registre: FilterDef[] = [
      { key: 'a', label: 'A', category: 'taxo' },
      { key: 'b', label: 'B', category: 'taxo', defaultEnabled: true },
      { key: 'c', label: 'C', category: 'taxo', defaultEnabled: false },
    ]
    const { defaut } = resolveTerritoireFilterSections(undefined, registre)
    expect(defaut).toEqual(['a', 'b'])
  })

  it('seul taxon_unifie est éteint par défaut : aucun filtre historique ne perd sa place par accident', () => {
    const eteints = FILTER_REGISTRY.filter((f) => f.defaultEnabled === false).map((f) => f.key)
    expect(eteints).toEqual(['taxon_unifie'])
  })
})
