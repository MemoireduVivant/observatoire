// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  FILTER_REGISTRY,
  getDefaultFilterItems,
  getFilterByKey,
  mergeFilterItemsWithRegistry,
  ARBRE_FILTER_REGISTRY,
  FICHE_FILTER_REGISTRY,
  getDefaultArbreFilterItems,
  getDefaultFicheFilterItems,
  resolveArbreFilterKeys,
  resolveFicheFilterAxes,
  resolveTerritoireFilterSections,
  reindexFilterItemsBySection,
  availableAxes,
  getAxisMode,
  isFicheFilterInContext,
  ficheFilterAxesInContext,
  FICHE_FILTER_KEYS,
} from '../filterConfig'
import type { FicheContext } from '@/lib/fiches/types'
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'
import type { AdminConfig } from '@/lib/adminConfig'

type SavedFilterItem = AdminConfig['filters_config'][number]

describe('FILTER_REGISTRY', () => {
  it('contient exactement 12 filtres (dont `taxon_unifie`, backlog-filtre-taxo-unifie-territoire)', () => {
    expect(FILTER_REGISTRY).toHaveLength(12)
  })

  it('contient les clés attendues', () => {
    const keys = FILTER_REGISTRY.map(f => f.key)
    expect(keys).toContain('espece')
    expect(keys).toContain('regne')
    expect(keys).toContain('phylum')
    expect(keys).toContain('classe')
    expect(keys).toContain('ordre')
    expect(keys).toContain('famille')
    expect(keys).toContain('group2_inpn')
    expect(keys).toContain('liste_rouge')
    expect(keys).toContain('statuts_regl')
    expect(keys).toContain('mois')
    expect(keys).toContain('annees')
    expect(keys).toContain('taxon_unifie')
  })

  it('chaque entrée possède une catégorie valide', () => {
    const validCategories = new Set(['taxo', 'statut', 'temporel'])
    FILTER_REGISTRY.forEach((f) => {
      expect(validCategories.has(f.category)).toBe(true)
    })
  })

  it("regne est catégorisé 'taxo' avec vmColumn et stateKey renseignés", () => {
    const regne = FILTER_REGISTRY.find(f => f.key === 'regne')!
    expect(regne.category).toBe('taxo')
    expect(regne.vmColumn).toBe('regne')
    expect(regne.stateKey).toBe('selectedRegne')
  })

  it("group2_inpn est catégorisé 'taxo' avec vmColumn et stateKey renseignés", () => {
    const g2 = FILTER_REGISTRY.find(f => f.key === 'group2_inpn')!
    expect(g2.category).toBe('taxo')
    expect(g2.vmColumn).toBe('group2_inpn')
    expect(g2.stateKey).toBe('selectedGroup2')
  })

  it("liste_rouge et statuts_regl sont catégorisés 'statut' avec stateKey", () => {
    const lr = FILTER_REGISTRY.find(f => f.key === 'liste_rouge')!
    const sr = FILTER_REGISTRY.find(f => f.key === 'statuts_regl')!
    expect(lr.category).toBe('statut')
    expect(sr.category).toBe('statut')
    expect(lr.stateKey).toBe('selectedRedListCategory')
    expect(sr.stateKey).toBe('selectedStatutReglementaire')
  })

  it("annees est catégorisé 'temporel' sans vmColumn ni stateKey (range géré à la main)", () => {
    const annees = FILTER_REGISTRY.find(f => f.key === 'annees')!
    expect(annees.category).toBe('temporel')
    expect(annees.vmColumn).toBeUndefined()
    expect(annees.stateKey).toBeUndefined()
  })

  it.each([
    ['phylum',  'selectedPhylum'],
    ['classe',  'selectedClasse'],
    ['ordre',   'selectedOrdre'],
    ['famille', 'selectedFamille'],
  ])("%s est catégorisé 'taxo' avec vmColumn et stateKey renseignés", (key, stateKey) => {
    const f = FILTER_REGISTRY.find(x => x.key === key)!
    expect(f.category).toBe('taxo')
    expect(f.vmColumn).toBe(key)
    expect(f.stateKey).toBe(stateKey)
  })

  it("mois est catégorisé 'temporel' avec stateKey 'selectedMois' (pas de vmColumn)", () => {
    const mois = FILTER_REGISTRY.find(f => f.key === 'mois')!
    expect(mois.category).toBe('temporel')
    expect(mois.stateKey).toBe('selectedMois')
    expect(mois.vmColumn).toBeUndefined()
  })
})

describe('getDefaultFilterItems', () => {
  it('retourne 12 items', () => {
    const items = getDefaultFilterItems()
    expect(items).toHaveLength(12)
  })

  it('tous les items sont activés par défaut, sauf ceux qui déclarent `defaultEnabled: false`', () => {
    const items = getDefaultFilterItems()
    items.forEach(item => {
      expect(item.enabled, item.key).toBe(item.key !== 'taxon_unifie')
    })
  })

  it('les items sont ordonnés de 0 à 11', () => {
    const items = getDefaultFilterItems()
    items.forEach((item, i) => {
      expect(item.order).toBe(i)
    })
  })

  it("le premier item est 'espece'", () => {
    const items = getDefaultFilterItems()
    expect(items[0].key).toBe('espece')
  })

  it("le dernier item est 'taxon_unifie'", () => {
    const items = getDefaultFilterItems()
    expect(items[items.length - 1].key).toBe('taxon_unifie')
  })

  it('ne contient que les champs persistés (pas category/vmColumn/stateKey)', () => {
    const items = getDefaultFilterItems()
    items.forEach((item) => {
      expect(Object.keys(item).sort()).toEqual(['enabled', 'key', 'label', 'order'])
    })
  })
})

describe('getFilterByKey', () => {
  it('retourne le FilterDef complet pour une clé connue', () => {
    const def = getFilterByKey('regne')
    expect(def).toBeDefined()
    expect(def?.label).toBe('Règne taxonomique')
    expect(def?.category).toBe('taxo')
  })

  it('retourne undefined pour une clé inconnue', () => {
    expect(getFilterByKey('inexistant')).toBeUndefined()
  })
})

describe('mergeFilterItemsWithRegistry', () => {
  it('ajoute les nouvelles entrées du registry désactivées à la fin', () => {
    const saved = [
      { key: 'regne',        label: 'Règne taxonomique',           enabled: true,  order: 0 },
      { key: 'liste_rouge',  label: 'Statuts Liste Rouge',         enabled: false, order: 1 },
      { key: 'statuts_regl', label: 'Statuts réglementaires',      enabled: true,  order: 2 },
      { key: 'annees',       label: "Plage d'années",              enabled: true,  order: 3 },
    ]
    const merged = mergeFilterItemsWithRegistry(saved)
    expect(merged).toHaveLength(12)

    const g2 = merged.find((m) => m.key === 'group2_inpn')!
    expect(g2).toBeDefined()
    expect(g2.enabled).toBe(false)
    // Les 8 nouvelles entrées (espece, phylum, classe, ordre, famille, group2_inpn, mois,
    // taxon_unifie) sont ajoutées à la suite des 4 existantes (ordres 4..11)
    expect(g2.order).toBeGreaterThanOrEqual(4)

    const newKeys = ['espece', 'phylum', 'classe', 'ordre', 'famille', 'mois', 'taxon_unifie']
    newKeys.forEach((key) => {
      const entry = merged.find((m) => m.key === key)!
      expect(entry).toBeDefined()
      expect(entry.enabled).toBe(false)
    })
  })

  it("conserve l'ordre et l'état enabled des entrées existantes", () => {
    const saved = [
      { key: 'annees',       label: "Plage d'années",    enabled: false, order: 0 },
      { key: 'regne',        label: 'Règne',             enabled: true,  order: 1 },
      { key: 'liste_rouge',  label: 'LR',                enabled: false, order: 2 },
      { key: 'statuts_regl', label: 'Statuts',           enabled: true,  order: 3 },
    ]
    const merged = mergeFilterItemsWithRegistry(saved)
    expect(merged[0].key).toBe('annees')
    expect(merged[0].enabled).toBe(false)
    expect(merged[1].key).toBe('regne')
    expect(merged[1].enabled).toBe(true)
  })

  it('resynchronise les labels depuis le registry (source de vérité)', () => {
    const saved = [
      { key: 'regne', label: 'Ancien label', enabled: true, order: 0 },
    ]
    const merged = mergeFilterItemsWithRegistry(saved)
    const regne = merged.find((m) => m.key === 'regne')!
    expect(regne.label).toBe('Règne taxonomique')
  })

  it('retourne 12 entrées quand on part d\'un tableau vide', () => {
    const merged = mergeFilterItemsWithRegistry([])
    expect(merged).toHaveLength(12)
    merged.forEach((m) => expect(m.enabled).toBe(false))
  })

  it('ignore les clés du persisté absentes du registry (sans les supprimer)', () => {
    const saved = [
      { key: 'regne',        label: 'R',   enabled: true, order: 0 },
      { key: 'cle_obsolete', label: 'Old', enabled: true, order: 1 },
    ]
    const merged = mergeFilterItemsWithRegistry(saved)
    expect(merged.find((m) => m.key === 'cle_obsolete')).toBeDefined()
  })

  it('paramétré par un registre alternatif (arbre) : ajoute les manquants désactivés', () => {
    const saved = [{ key: 'regne', label: 'Règne', enabled: true, order: 0 }]
    const merged = mergeFilterItemsWithRegistry(saved, ARBRE_FILTER_REGISTRY)
    // backlog-filtres-especes-2 : six rangs + quinze entrées de l'accueil Espèce.
    expect(merged).toHaveLength(21)
    expect(merged.find((m) => m.key === 'classe')!.enabled).toBe(false)
  })
})

// ─── Story 12-2b — registres + résolveurs surfaces espèces ────────────────────

describe('ARBRE_FILTER_REGISTRY', () => {
  // backlog-filtres-especes-2 : le registre porte aussi les quinze entrées neuves de l'accueil
  // Espèce (preuves dans `filterConfig.arbreEnrichi.test.ts`). Les six rangs restent en tête.
  it('commence par les 6 filtres taxo, au libellé de FILTER_REGISTRY', () => {
    expect(ARBRE_FILTER_REGISTRY.slice(0, 6).map((f) => f.key)).toEqual([
      'regne', 'phylum', 'classe', 'ordre', 'famille', 'group2_inpn',
    ])
    ARBRE_FILTER_REGISTRY.slice(0, 6).forEach((f) => {
      expect(f.label).toBe(getFilterByKey(f.key)!.label)
    })
  })
})

describe('FICHE_FILTER_REGISTRY', () => {
  // Story 17-5 (T4) : registre FICHE étendu de 3 → 6 axes. `taxo` = premier `mode:'single'`
  // CÂBLÉ en prod ; `liste_rouge`/`statuts_regl` = `multi`. Assertions mises à jour (justifié
  // par l'extension du registre, source unique de `getAxisMode`).
  // Story 18-9 : +1 axe `groupe` (multi, taxon-only) → 7 axes.
  it('contient les 7 axes (3 Phase 1 + 3 grain-ligne 17-5 + groupe 18-9)', () => {
    expect(FICHE_FILTER_REGISTRY.map((f) => f.key)).toEqual([
      'lieu', 'mois', 'annee', 'taxo', 'liste_rouge', 'statuts_regl', 'groupe',
    ])
  })
  it('taxo est le seul axe single ; les autres sont multi', () => {
    const single = FICHE_FILTER_REGISTRY.filter((f) => f.mode === 'single').map((f) => f.key)
    expect(single).toEqual(['taxo'])
    FICHE_FILTER_REGISTRY.filter((f) => f.key !== 'taxo').forEach((f) => {
      expect(f.mode).toBe('multi')
    })
  })
})

describe('getDefaultArbreFilterItems / getDefaultFicheFilterItems', () => {
  it('arbre : 6 rangs activés puis 15 entrées éteintes, ordonnés 0..20', () => {
    const items = getDefaultArbreFilterItems()
    expect(items).toHaveLength(21)
    items.forEach((it, i) => {
      expect(it.enabled).toBe(i < 6)
      expect(it.order).toBe(i)
    })
  })
  it('fiche : 7 items activés (3 Phase 1 + 3 grain-ligne 17-5 + groupe 18-9), ordonnés', () => {
    const items = getDefaultFicheFilterItems()
    expect(items.map((i) => i.key)).toEqual(['lieu', 'mois', 'annee', 'taxo', 'liste_rouge', 'statuts_regl', 'groupe'])
    items.forEach((it, i) => {
      expect(it.enabled).toBe(true)
      expect(it.order).toBe(i)
    })
  })
})

describe('resolveArbreFilterKeys', () => {
  it('INV-E : undefined → les 6 clés dans l\'ordre du registre', () => {
    expect(resolveArbreFilterKeys(undefined)).toEqual([
      'regne', 'phylum', 'classe', 'ordre', 'famille', 'group2_inpn',
    ])
  })
  it('INV-E : tableau vide → les 6 clés dans l\'ordre du registre', () => {
    expect(resolveArbreFilterKeys([])).toEqual([
      'regne', 'phylum', 'classe', 'ordre', 'famille', 'group2_inpn',
    ])
  })
  it('toggle off classe → classe absente, ordre des autres préservé', () => {
    const config = getDefaultArbreFilterItems().map((it) =>
      it.key === 'classe' ? { ...it, enabled: false } : it,
    )
    expect(resolveArbreFilterKeys(config)).toEqual([
      'regne', 'phylum', 'ordre', 'famille', 'group2_inpn',
    ])
  })
  it('reorder (group2 avant regne) → ordre du config respecté', () => {
    const config = [
      { key: 'group2_inpn', label: 'Groupe INPN', enabled: true, order: 0 },
      { key: 'regne',       label: 'Règne',       enabled: true, order: 1 },
      { key: 'phylum',      label: 'Phylum',      enabled: true, order: 2 },
      { key: 'classe',      label: 'Classe',      enabled: true, order: 3 },
      { key: 'ordre',       label: 'Ordre',       enabled: true, order: 4 },
      { key: 'famille',     label: 'Famille',     enabled: true, order: 5 },
    ]
    expect(resolveArbreFilterKeys(config)[0]).toBe('group2_inpn')
    expect(resolveArbreFilterKeys(config)[1]).toBe('regne')
  })
})

describe('resolveFicheFilterAxes', () => {
  it('INV-E : undefined → les 7 axes dans l\'ordre du registre (étendu 17-5 + groupe 18-9)', () => {
    expect(resolveFicheFilterAxes(undefined)).toEqual([
      'lieu', 'mois', 'annee', 'taxo', 'liste_rouge', 'statuts_regl', 'groupe',
    ])
  })
  it('toggle off mois → mois absent (axe masqué de la barre)', () => {
    const config = getDefaultFicheFilterItems().map((it) =>
      it.key === 'mois' ? { ...it, enabled: false } : it,
    )
    expect(resolveFicheFilterAxes(config)).toEqual(['lieu', 'annee', 'taxo', 'liste_rouge', 'statuts_regl', 'groupe'])
  })
  it('reorder (annee avant lieu) → ordre du config respecté', () => {
    const config = [
      { key: 'annee', label: 'Année', enabled: true, order: 0 },
      { key: 'mois',  label: 'Mois',  enabled: true, order: 1 },
      { key: 'lieu',  label: 'Lieu',  enabled: true, order: 2 },
    ]
    expect(resolveFicheFilterAxes(config)).toEqual(['annee', 'mois', 'lieu'])
  })
  it('config malformé avec clé dupliquée → axe rendu une seule fois (pas de key React dupliquée)', () => {
    const config = [
      { key: 'mois', label: 'Mois', enabled: true, order: 0 },
      { key: 'mois', label: 'Mois', enabled: true, order: 1 },
      { key: 'lieu', label: 'Lieu', enabled: true, order: 2 },
    ]
    expect(resolveFicheFilterAxes(config)).toEqual(['mois', 'lieu'])
  })
})

// ─── Story 17-5 — getAxisMode (axe taxo single câblé) ─────────────────────────

describe('getAxisMode (story 17-1/17-5)', () => {
  it("taxo → 'single' (premier axe single câblé en prod)", () => {
    expect(getAxisMode('taxo')).toBe('single')
  })
  it.each(['lieu', 'mois', 'annee', 'liste_rouge', 'statuts_regl', 'groupe'])("%s → 'multi'", (key) => {
    expect(getAxisMode(key)).toBe('multi')
  })
  it("clé inconnue → 'multi' (défaut rétrocompat)", () => {
    expect(getAxisMode('inexistant')).toBe('multi')
  })
})

// ─── Story 17-5 (T1) — availableAxes (présentation UI-only, A4 / AC-9.1) ──────

describe('availableAxes (UI-only, A4)', () => {
  // Matière minimale : lignes portant code_zone / mois_obs / an_obs (accesseurs Phase 1).
  const mk = (code_zone: string, mois_obs: number, an_obs: number) => ({ code_zone, mois_obs, an_obs })

  it('AC-9.1 : exclut un axe mono-valué, garde ceux ≥2 valeurs distinctes', () => {
    const rows = [mk('A', 1, 2020), mk('A', 2, 2020), mk('A', 3, 2021)]
    // lieu mono ('A'), mois ≥2 (1,2,3), annee ≥2 (2020,2021)
    expect(availableAxes(rows, ['lieu', 'mois', 'annee'])).toEqual(['mois', 'annee'])
  })

  it('AC-9.1 : sortie ⊆ axes fournis ET ordre préservé', () => {
    const rows = [mk('A', 1, 2020), mk('B', 2, 2021)]
    expect(availableAxes(rows, ['annee', 'mois', 'lieu'])).toEqual(['annee', 'mois', 'lieu'])
    expect(availableAxes(rows, ['lieu', 'mois'])).toEqual(['lieu', 'mois'])
  })

  it('AC-9.1 : rows vide ⇒ []', () => {
    expect(availableAxes([], ['lieu', 'mois', 'annee'])).toEqual([])
  })

  it('ignore les valeurs null/undefined/"" (filter(non-null))', () => {
    const rows = [
      { code_zone: 'A', mois_obs: 1, an_obs: 2020, sub: null },
      { code_zone: 'A', mois_obs: 1, an_obs: 2020, sub: 'X' },
      { code_zone: 'A', mois_obs: 1, an_obs: 2020, sub: '' },
    ]
    // un seul sous-groupe non-vide ('X') → axe taxo mono-valué → exclu
    expect(availableAxes(rows, ['taxo'], { taxo: (r) => r.sub })).toEqual([])
    const rows2 = [...rows, { code_zone: 'A', mois_obs: 1, an_obs: 2020, sub: 'Y' }]
    expect(availableAxes(rows2, ['taxo'], { taxo: (r) => r.sub })).toEqual(['taxo'])
  })

  it('axe sans accesseur résolu ⇒ exclu (fiche espèce mono-cd_ref : axes dégénérés masqués)', () => {
    const rows = [mk('A', 1, 2020), mk('B', 2, 2021)]
    expect(availableAxes(rows, ['lieu', 'taxo'])).toEqual(['lieu'])
  })

  it('test de FRONTIÈRE A4 : monté sur matière territoire (axes ≥2) → retourne TOUS les axes (ne se déclenche jamais)', () => {
    // Sur le territoire, lieu/mois/annee ont toujours ≥2 valeurs → le helper est inerte.
    const territoireRows = [mk('80001', 3, 2019), mk('80021', 6, 2020), mk('80100', 9, 2021)]
    expect(availableAxes(territoireRows, ['lieu', 'mois', 'annee'])).toEqual(['lieu', 'mois', 'annee'])
  })
})

// ─── Validité contextuelle des axes filtre (story 18-2, AC2/AC3) ──────────────
describe('isFicheFilterInContext — séparation déclarative espèce/taxon', () => {
  // Table paramétrique : lieu/mois/annee = both ; taxo/liste_rouge/statuts_regl = taxon-only.
  const CASES: Array<[string, FicheContext, boolean]> = [
    ['lieu', 'espece', true],
    ['lieu', 'taxon', true],
    ['mois', 'espece', true],
    ['mois', 'taxon', true],
    ['annee', 'espece', true],
    ['annee', 'taxon', true],
    ['taxo', 'espece', false],
    ['taxo', 'taxon', true],
    ['liste_rouge', 'espece', false],
    ['liste_rouge', 'taxon', true],
    ['statuts_regl', 'espece', false],
    ['statuts_regl', 'taxon', true],
  ]
  it.each(CASES)('%s en contexte %s ⇒ %s', (key, context, expected) => {
    expect(isFicheFilterInContext(key, context)).toBe(expected)
  })

  it('clé inconnue ⇒ true (rétrocompat dure : pas de contrainte sans déclaration)', () => {
    expect(isFicheFilterInContext('clefBidon', 'espece')).toBe(true)
    expect(isFicheFilterInContext('clefBidon', 'taxon')).toBe(true)
  })
})

describe('ficheFilterAxesInContext — intersection ordre admin × capability', () => {
  it("espèce ⇒ ne garde que lieu/mois/annee (taxo/LR/réglo retirés), ordre préservé", () => {
    expect(ficheFilterAxesInContext([...FICHE_FILTER_KEYS], 'espece')).toEqual([
      'lieu', 'mois', 'annee',
    ])
  })

  it('taxon ⇒ conserve TOUS les axes (non-régression), ordre préservé', () => {
    expect(ficheFilterAxesInContext([...FICHE_FILTER_KEYS], 'taxon')).toEqual([...FICHE_FILTER_KEYS])
  })

  it("respecte l'ordre fourni (config admin) sans le réordonner", () => {
    expect(ficheFilterAxesInContext(['annee', 'liste_rouge', 'lieu'], 'espece')).toEqual([
      'annee', 'lieu',
    ])
  })
})

// Invariant anti-oubli (miroir du test `availableContexts` des visus) : chaque axe FICHE
// porte un `contexts` non vide ⊆ {espece,taxon}.
describe('FICHE_FILTER_REGISTRY — invariant contexts (anti-oubli 18-2)', () => {
  it('chaque axe porte un contexts non vide ⊆ {espece,taxon}', () => {
    for (const def of FICHE_FILTER_REGISTRY) {
      expect(Array.isArray(def.contexts), `${def.key} sans contexts`).toBe(true)
      expect(def.contexts!.length, `${def.key} contexts vide`).toBeGreaterThan(0)
      for (const c of def.contexts!) {
        expect(['espece', 'taxon']).toContain(c)
      }
    }
  })
})

// ─── resolveTerritoireFilterSections (backlog-filtres-territoire-sections-avancees, AC3) ──
describe('resolveTerritoireFilterSections', () => {
  // Registre-jouet à 4 clés pour isoler la logique de partition du contenu réel de
  // FILTER_REGISTRY (12 entrées, bruit inutile ici).
  const TOY_REGISTRY = [
    { key: 'a', label: 'A', category: 'taxo' as const },
    { key: 'b', label: 'B', category: 'taxo' as const },
    { key: 'c', label: 'C', category: 'statut' as const },
    { key: 'd', label: 'D', category: 'temporel' as const },
  ]

  function item(overrides: Partial<SavedFilterItem> & { key: string }): SavedFilterItem {
    return { label: overrides.key, enabled: true, order: 0, ...overrides }
  }

  it('toutes les lignes sans section ⇒ 100% en defaut (non-régression du parc existant)', () => {
    const saved: SavedFilterItem[] = [
      item({ key: 'a', order: 0 }),
      item({ key: 'b', order: 1 }),
      item({ key: 'c', order: 2 }),
      item({ key: 'd', order: 3 }),
    ]
    expect(resolveTerritoireFilterSections(saved, TOY_REGISTRY)).toEqual({
      defaut: ['a', 'b', 'c', 'd'],
      avance: [],
    })
  })

  it('partition mixte, ordre respecté au sein de chaque section (tri order, tie-break key)', () => {
    const saved: SavedFilterItem[] = [
      item({ key: 'a', order: 1, section: 'default' }),
      item({ key: 'b', order: 0, section: 'avance' }),
      item({ key: 'c', order: 0, section: 'default' }),
      item({ key: 'd', order: 0, section: 'avance' }), // tie-break sur key vs 'b'
    ]
    expect(resolveTerritoireFilterSections(saved, TOY_REGISTRY)).toEqual({
      defaut: ['c', 'a'],
      avance: ['b', 'd'],
    })
  })

  it('enabled:false ⇒ absent des deux sections, quelle que soit sa section', () => {
    const saved: SavedFilterItem[] = [
      item({ key: 'a', order: 0, section: 'default', enabled: false }),
      item({ key: 'b', order: 0, section: 'avance', enabled: false }),
      item({ key: 'c', order: 0, section: 'default' }),
    ]
    expect(resolveTerritoireFilterSections(saved, TOY_REGISTRY)).toEqual({
      defaut: ['c'],
      avance: [],
    })
  })

  it('clé du registre absente du persisté (nouveau filtre livré) ⇒ enabled:false ⇒ absente des deux sections', () => {
    const saved: SavedFilterItem[] = [
      item({ key: 'a', order: 0, section: 'default' }),
      item({ key: 'b', order: 1, section: 'default' }),
      item({ key: 'c', order: 2, section: 'default' }),
      // 'd' absent du persisté : mergeFilterItemsWithRegistry l'ajoute enabled:false (F2)
    ]
    expect(resolveTerritoireFilterSections(saved, TOY_REGISTRY)).toEqual({
      defaut: ['a', 'b', 'c'],
      avance: [],
    })
  })

  it('clé stockée orpheline (filtre retiré du registre) ⇒ ignorée, jamais rendue', () => {
    const saved: SavedFilterItem[] = [
      item({ key: 'a', order: 0, section: 'default' }),
      item({ key: 'zombie', order: 1, section: 'avance' }),
    ]
    expect(resolveTerritoireFilterSections(saved, TOY_REGISTRY)).toEqual({
      defaut: ['a'],
      avance: [],
    })
  })

  it('avance vide après résolution ⇒ avance: []', () => {
    const saved: SavedFilterItem[] = [item({ key: 'a', order: 0, section: 'default' })]
    const result = resolveTerritoireFilterSections(saved, TOY_REGISTRY)
    expect(result.avance).toEqual([])
  })

  it('config absente/vide ⇒ défaut (tout activé, en defaut, ordre du registre)', () => {
    expect(resolveTerritoireFilterSections(undefined, TOY_REGISTRY)).toEqual({
      defaut: ['a', 'b', 'c', 'd'],
      avance: [],
    })
    expect(resolveTerritoireFilterSections([], TOY_REGISTRY)).toEqual({
      defaut: ['a', 'b', 'c', 'd'],
      avance: [],
    })
  })

  describe('round-trip Zod (filtersConfigSchema)', () => {
    it('préserve le champ section à travers le parse', () => {
      const input = [
        { key: 'a', label: 'A', enabled: true, order: 0, section: 'avance' },
        { key: 'b', label: 'B', enabled: true, order: 1 },
      ]
      const parsed = ADMIN_SCHEMAS.filters_config.parse(input)
      expect(parsed).toEqual(input)
    })

    it('rejette en 400 (parse throw) une valeur section hors enum, sans coercition silencieuse', () => {
      const input = [
        { key: 'a', label: 'A', enabled: true, order: 0, section: 'bidon' },
      ]
      expect(() => ADMIN_SCHEMAS.filters_config.parse(input)).toThrow()
    })
  })
})

// ─── reindexFilterItemsBySection (fix bug F1 — order global écrasé au save) ───────────
describe('reindexFilterItemsBySection', () => {
  function item(overrides: Partial<SavedFilterItem> & { key: string }): SavedFilterItem {
    return { label: overrides.key, enabled: true, order: 0, ...overrides }
  }

  it('réindexe 0..n-1 séparément dans chaque section, en préservant l\'ordre relatif fourni', () => {
    const input: SavedFilterItem[] = [
      item({ key: 'a', section: 'default', order: 5 }),
      item({ key: 'b', section: 'avance', order: 9 }),
      item({ key: 'c', section: 'default', order: 1 }),
      item({ key: 'd', section: 'avance', order: 0 }),
    ]
    const result = reindexFilterItemsBySection(input)
    expect(result.find(i => i.key === 'a')!.order).toBe(0)
    expect(result.find(i => i.key === 'c')!.order).toBe(1)
    expect(result.find(i => i.key === 'b')!.order).toBe(0)
    expect(result.find(i => i.key === 'd')!.order).toBe(1)
  })

  it('un drag inter-sections suivi de ce fix produit un order cohérent dans les deux sections (non-régression F1)', () => {
    // Simule : 3 items en 'default', un 4e déplacé de 'default' vers 'avance' par le drag,
    // atterrissant en position 0 de 'avance' (comportement décrit en décision 2).
    const input: SavedFilterItem[] = [
      item({ key: 'a', section: 'default', order: 0 }),
      item({ key: 'b', section: 'default', order: 1 }),
      item({ key: 'c', section: 'avance', order: 5 }), // ordre pré-existant non nettoyé
      item({ key: 'd', section: 'avance', order: 0 }),
    ]
    const result = reindexFilterItemsBySection(input)
    expect(result).toEqual([
      { ...item({ key: 'a', section: 'default', order: 0 }) },
      { ...item({ key: 'b', section: 'default', order: 1 }) },
      { ...item({ key: 'c', section: 'avance', order: 0 }) },
      { ...item({ key: 'd', section: 'avance', order: 1 }) },
    ])
  })

  it("section absente (ou différente de 'avance') ⇒ traité comme 'default'", () => {
    const input: SavedFilterItem[] = [
      item({ key: 'a', order: 0 }), // pas de `section`
      item({ key: 'b', section: 'avance', order: 0 }),
    ]
    const result = reindexFilterItemsBySection(input)
    expect(result.find(i => i.key === 'a')!.order).toBe(0)
    expect(result.find(i => i.key === 'a')!.section).toBeUndefined()
    expect(result.find(i => i.key === 'b')!.order).toBe(0)
  })
})

// ─── Verrous de revue adverse (2026-09-01) ───────────────────────────────────────────
// Chacun de ces cas rougissait AVANT le correctif et rendait un échec MUET : aucun crash,
// aucun test rouge « naturel », seulement un filtre qui s'évapore ou un écran qui ment.
describe('resolveTerritoireFilterSections — fail-open sur le statu quo (revue adverse)', () => {
  const TOY_REGISTRY = [
    { key: 'a', label: 'A', category: 'taxo' as const },
    { key: 'b', label: 'B', category: 'taxo' as const },
    { key: 'c', label: 'C', category: 'statut' as const },
  ]
  function item(overrides: Partial<SavedFilterItem> & { key: string }): SavedFilterItem {
    return { label: overrides.key, enabled: true, order: 0, ...overrides }
  }

  it("valeur `section` INCONNUE ⇒ repli sur 'default', jamais disparition des deux sections", () => {
    // Le chemin de LECTURE (`getAdminConfig`) est un passthrough JSONB brut : aucun Zod ne
    // le garde. Une valeur écrite hors API (psql, seed, dump d'une version future) arrive
    // telle quelle ici. Un prédicat symétrique la faisait tomber dans AUCUNE section.
    const saved = [
      item({ key: 'a', order: 0, section: 'Avance' as unknown as 'avance' }),
      item({ key: 'b', order: 1, section: 'expert' as unknown as 'avance' }),
      item({ key: 'c', order: 2, section: 'avance' }),
    ]
    const { defaut, avance } = resolveTerritoireFilterSections(saved, TOY_REGISTRY)
    expect(defaut).toEqual(['a', 'b'])
    expect(avance).toEqual(['c'])
  })

  it('`section: null` ⇒ default (et non évaporation)', () => {
    const saved = [item({ key: 'a', order: 0, section: null as unknown as undefined })]
    expect(resolveTerritoireFilterSections(saved, TOY_REGISTRY).defaut).toEqual(['a'])
  })

  it('clé DUPLIQUÉE ⇒ rendue une seule fois, et jamais dans les deux sections à la fois', () => {
    // Zod n'impose pas l'unicité des `key` : deux lignes de même clé produisaient deux
    // contrôles React de même `key` et, depuis cette story, pouvaient porter deux `section`
    // différentes ⇒ même filtre affiché en défaut ET en avancé.
    const saved = [
      item({ key: 'a', order: 0, section: 'default' }),
      item({ key: 'a', order: 1, section: 'avance' }),
    ]
    const { defaut, avance } = resolveTerritoireFilterSections(saved, TOY_REGISTRY)
    expect(defaut).toEqual(['a'])
    expect(avance).toEqual([])
  })

  it('tie-break DÉTERMINISTE sur des clés réelles à underscore (jamais `localeCompare`)', () => {
    // `localeCompare` dépend de l'ICU local : son verdict sur `group2_inpn` vs `groupe`
    // peut différer entre le poste de dev et le runtime du tenant.
    const registre = [
      { key: 'group2_inpn', label: 'G', category: 'taxo' as const },
      { key: 'groupe', label: 'H', category: 'taxo' as const },
    ]
    const saved = [
      item({ key: 'groupe', order: 0 }),
      item({ key: 'group2_inpn', order: 0 }),
    ]
    // '_' (0x5F) < 'e' (0x65) en code unité ⇒ ordre stable, indépendant de la locale.
    expect(resolveTerritoireFilterSections(saved, registre).defaut).toEqual(['group2_inpn', 'groupe'])
  })
})

describe('reindexFilterItemsBySection — assainissement anti-blocage du save (revue adverse)', () => {
  function item(overrides: Partial<SavedFilterItem> & { key: string }): SavedFilterItem {
    return { label: overrides.key, enabled: true, order: 0, ...overrides }
  }

  it('ÉCARTE une `section` hors enum au lieu de la re-poster (sinon 4xx permanent sur la carte)', () => {
    // Sans ça, `handleSaveTerritoire` re-soumettait la valeur illégale, Zod la rejetait, et
    // PLUS AUCUN réglage de la carte « Filtres » ne passait — ni activation, ni ordre, ni
    // section — pour une valeur que l'admin n'a jamais saisie.
    const out = reindexFilterItemsBySection([
      item({ key: 'a', order: 5, section: 'Avance' as unknown as 'avance' }),
    ])
    expect(out[0].section).toBeUndefined()
    expect(() => ADMIN_SCHEMAS.filters_config.parse(out)).not.toThrow()
  })

  it("PRÉSERVE l'absence de `section` (jamais de matérialisation du défaut)", () => {
    const out = reindexFilterItemsBySection([item({ key: 'a', order: 3 })])
    expect('section' in out[0]).toBe(false)
  })

  it("PRÉSERVE les deux valeurs légales telles quelles", () => {
    const out = reindexFilterItemsBySection([
      item({ key: 'a', order: 9, section: 'default' }),
      item({ key: 'b', order: 9, section: 'avance' }),
    ])
    expect(out.find(i => i.key === 'a')!.section).toBe('default')
    expect(out.find(i => i.key === 'b')!.section).toBe('avance')
  })
})
