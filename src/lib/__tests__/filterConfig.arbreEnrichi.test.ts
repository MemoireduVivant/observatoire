// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * backlog-filtres-especes-2-cle-admin-enrichie (F10) : `filters_config_arbre` porte TOUS les
 * filtres de l'accueil Espèce, pas seulement les six rangs taxo.
 *
 * Le piège que la story nomme : une entrée neuve qui s'allumerait sur une instance qui n'a
 * jamais réglé ses filtres. Le serveur E2E tourne sans base, donc TOUJOURS sur la branche
 * défaut : seul un test unitaire voit ce mode de panne.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  ARBRE_FILTER_KEYS,
  ARBRE_FILTER_REGISTRY,
  ARBRE_GROUPES,
  ARBRE_TAXO_KEYS,
  estCleTaxoArbre,
  getDefaultArbreFilterItems,
  getFilterByKey,
  grouperEntreesArbre,
  mergeFilterItemsWithRegistry,
  resolveArbreFilterKeys,
} from '../filterConfig'
import { DEFAULT_ADMIN_CONFIG } from '../adminConfig'

const RACINE = path.join(__dirname, '..', '..', '..')
const TAXO = ['regne', 'phylum', 'classe', 'ordre', 'famille', 'group2_inpn']
const NOUVELLES = [
  'taxon_unifie',
  'lr_regionale', 'lr_nationale', 'lr_europeenne', 'lr_mondiale', 'statuts_regl',
  'annees', 'mois',
  'lieu',
  'tri',
  'raccourci_patrimoniales', 'raccourci_eee', 'raccourci_non_revues', 'raccourci_nouvelles', 'raccourci_en_ce_moment',
]

/** Défauts arbre, avec les clés données passées à `enabled: true`. */
function avecActivees(...cles: string[]) {
  return getDefaultArbreFilterItems().map((it) => (cles.includes(it.key) ? { ...it, enabled: true } : it))
}

describe('AC1 : les entrées du registre arbre', () => {
  it('six rangs taxo, puis les quinze entrées neuves, dans l’ordre des groupes', () => {
    expect(ARBRE_FILTER_REGISTRY.map((f) => f.key)).toEqual([...TAXO, ...NOUVELLES])
    expect([...ARBRE_FILTER_KEYS]).toEqual([...TAXO, ...NOUVELLES])
  })

  it('chaque entrée neuve déclare `defaultEnabled: false`', () => {
    for (const k of NOUVELLES) {
      expect(ARBRE_FILTER_REGISTRY.find((f) => f.key === k)?.defaultEnabled, k).toBe(false)
    }
  })

  it('aucune clé en double dans le registre', () => {
    const cles = ARBRE_FILTER_REGISTRY.map((f) => f.key)
    expect(new Set(cles).size).toBe(cles.length)
  })

  it('les filtres déjà nommés côté territoire gardent leur libellé (une seule source de wording)', () => {
    for (const k of ['taxon_unifie', 'statuts_regl', 'annees', 'mois', ...TAXO]) {
      expect(ARBRE_FILTER_REGISTRY.find((f) => f.key === k)?.label, k).toBe(getFilterByKey(k)?.label)
    }
  })
})

describe('AC2 : `defaultEnabled` est lu par l’unique résolveur', () => {
  it('instance sans ligne en base (défaut de `getAdminConfig`) ⇒ exactement les six rangs taxo', () => {
    expect(resolveArbreFilterKeys(DEFAULT_ADMIN_CONFIG.filters_config_arbre)).toEqual(TAXO)
    expect(resolveArbreFilterKeys(undefined)).toEqual(TAXO)
    expect(resolveArbreFilterKeys([])).toEqual(TAXO)
  })

  it('aucune entrée `defaultEnabled: false` ne s’allume sur une instance vierge', () => {
    const eteintes = ARBRE_FILTER_REGISTRY.filter((f) => f.defaultEnabled === false).map((f) => f.key)
    // Le test mordrait à vide si plus aucune entrée n'était éteinte par défaut.
    expect(eteintes).toEqual(NOUVELLES)
    const resolu = resolveArbreFilterKeys(undefined) as string[]
    for (const k of eteintes) expect(resolu, k).not.toContain(k)
  })

  it('tenant DÉJÀ réglé sur les six rangs : les entrées neuves arrivent décochées', () => {
    const regle = TAXO.map((key, order) => ({ key, label: key, enabled: true, order }))
    expect(resolveArbreFilterKeys(regle)).toEqual(TAXO)
    const fusion = mergeFilterItemsWithRegistry(regle, ARBRE_FILTER_REGISTRY)
    for (const k of NOUVELLES) expect(fusion.find((i) => i.key === k)?.enabled, k).toBe(false)
  })

  it.each(NOUVELLES)('%s activée par l’admin ⇒ présente dans le résolu', (k) => {
    expect(resolveArbreFilterKeys(avecActivees(k))).toContain(k)
  })

  it('l’ordre stocké est respecté, y compris à travers les groupes', () => {
    const config = getDefaultArbreFilterItems().map((it) => {
      if (it.key === 'lieu') return { ...it, enabled: true, order: -2 }
      if (it.key === 'tri') return { ...it, enabled: true, order: -1 }
      return it
    })
    expect(resolveArbreFilterKeys(config)).toEqual(['lieu', 'tri', ...TAXO])
  })
})

describe('AC3 : champ unifié ou rangs séparés, sans mode exclusif', () => {
  it('les six rangs taxo restent allumés par défaut (champ absent, jamais `false`)', () => {
    for (const k of TAXO) {
      expect(ARBRE_FILTER_REGISTRY.find((f) => f.key === k)?.defaultEnabled, k).not.toBe(false)
    }
  })

  it('cocher `taxon_unifie` et décocher les rangs ⇒ le champ unifié seul', () => {
    const config = avecActivees('taxon_unifie').map((it) => (TAXO.includes(it.key) ? { ...it, enabled: false } : it))
    expect(resolveArbreFilterKeys(config)).toEqual(['taxon_unifie'])
  })

  it('les deux à la fois restent possibles (aucun gate)', () => {
    expect(resolveArbreFilterKeys(avecActivees('taxon_unifie'))).toEqual([...TAXO, 'taxon_unifie'])
  })
})

describe('Rangs taxo : ce que les menus de `/especes` savent rendre', () => {
  it('`ARBRE_TAXO_KEYS` = les six rangs, et `estCleTaxoArbre` ne reconnaît qu’eux', () => {
    expect([...ARBRE_TAXO_KEYS]).toEqual(TAXO)
    for (const k of TAXO) expect(estCleTaxoArbre(k), k).toBe(true)
    for (const k of NOUVELLES) expect(estCleTaxoArbre(k), k).toBe(false)
  })
})

describe('AC4 : groupes de l’écran admin', () => {
  it('six groupes, dans cet ordre', () => {
    expect(ARBRE_GROUPES.map((g) => g.label)).toEqual(['Quoi', 'Statut', 'Quand', 'Où', 'Liste', 'Raccourcis'])
  })

  it('chaque entrée appartient à un groupe, et le registre est rangé groupe par groupe', () => {
    const rang = (id: string) => ARBRE_GROUPES.findIndex((g) => g.id === id)
    const rangs = ARBRE_FILTER_REGISTRY.map((f) => rang(f.groupe))
    expect(rangs.every((r) => r >= 0)).toBe(true)
    expect(rangs).toEqual([...rangs].sort((a, b) => a - b))
  })

  it('les entrées sont rangées où la story les place', () => {
    const groupeDe = (k: string) => ARBRE_FILTER_REGISTRY.find((f) => f.key === k)?.groupe
    expect([...TAXO, 'taxon_unifie'].map(groupeDe)).toEqual(Array(7).fill('quoi'))
    expect(['lr_regionale', 'lr_nationale', 'lr_europeenne', 'lr_mondiale', 'statuts_regl'].map(groupeDe)).toEqual(Array(5).fill('statut'))
    expect(['annees', 'mois'].map(groupeDe)).toEqual(['quand', 'quand'])
    expect(groupeDe('lieu')).toBe('ou')
    expect(groupeDe('tri')).toBe('liste')
    expect(NOUVELLES.filter((k) => k.startsWith('raccourci_')).map(groupeDe)).toEqual(Array(5).fill('raccourcis'))
  })

  it('`grouperEntreesArbre` : groupes non vides, dans l’ordre, membres triés par `order`', () => {
    const items = getDefaultArbreFilterItems().map((it) => (it.key === 'famille' ? { ...it, order: -1 } : it))
    const groupes = grouperEntreesArbre(items)
    expect(groupes.map((g) => g.id)).toEqual(['quoi', 'statut', 'quand', 'ou', 'liste', 'raccourcis'])
    expect(groupes[0].items.map((i) => i.key)).toEqual(['famille', 'regne', 'phylum', 'classe', 'ordre', 'group2_inpn', 'taxon_unifie'])
    expect(groupes.flatMap((g) => g.items)).toHaveLength(items.length)
  })

  it('une clé hors registre n’est jamais perdue : groupe « Autres », en dernier', () => {
    const items = [...getDefaultArbreFilterItems(), { key: 'cle_obsolete', label: 'Ancienne', enabled: true, order: 99 }]
    const groupes = grouperEntreesArbre(items)
    expect(groupes.at(-1)?.id).toBe('autres')
    expect(groupes.at(-1)?.items.map((i) => i.key)).toEqual(['cle_obsolete'])
  })

  it('un groupe vide n’est pas rendu', () => {
    const items = getDefaultArbreFilterItems().filter((i) => i.key !== 'tri')
    expect(grouperEntreesArbre(items).map((g) => g.id)).not.toContain('liste')
  })
})

describe('AC5 : la doc de la clé et le registre listent les mêmes clés', () => {
  const doc = fs.readFileSync(path.join(RACINE, 'docs/admin-config/filters-config-arbre.md'), 'utf8')

  it('table « Les entrées » de la doc = clés du registre, même ordre', () => {
    const debut = doc.indexOf('## Les entrées')
    expect(debut).toBeGreaterThan(-1)
    const fin = doc.indexOf('\n## ', debut + 1)
    const section = doc.slice(debut, fin === -1 ? undefined : fin)
    const cles = [...section.matchAll(/^\| `([a-z0-9_]+)` \|/gm)].map((m) => m[1])
    expect(cles).toEqual(ARBRE_FILTER_REGISTRY.map((f) => f.key))
  })

  it('la clé est indexée dans l’anatomie des clés', () => {
    const lien = /\(filters-config-arbre\.md\)/
    expect(fs.readFileSync(path.join(RACINE, 'docs/admin-config/README.md'), 'utf8')).toMatch(lien)
  })
})
