// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { buildTaxoTree, computeAggregates, type TaxonDatum } from '../buildTaxoTree'
import type { TaxoSpecies } from '@/components/dashboards/representations/types'
import {
  flattenTaxoTree,
  ancestorKeysOf,
  ancestorKeysOfSpecies,
  defaultExpandedKeys,
  nodeKeyFor,
  compareSiblings,
} from '../flattenTaxoTree'

/**
 * Story 23-2 (AC1/AC12) — golden byte-stable de `flattenTaxoTree` (pipeline PUR). Prouve :
 *  - mise à plat DFS + `aria-level`/`posinset`/`setsize` cohérents ;
 *  - dépliage piloté par `Set<nodeKey>` (replié-sur-règnes par défaut) ;
 *  - tri fratrie alpha (défaut) ↔ richesse décroissante ;
 *  - fixture MORDANTE `cd_ref_sp` : espèce + sous-espèce sous la même famille → `value===1` ;
 *  - arrêt structurel à la Famille (les feuilles buildTaxoTree SONT les familles).
 */
/**
 * ⚠️ **Défaut `''` et NON `null`** — tâche 0 d'AC0 (`backlog-arbre-inconnu-libelle-honnete`, D3).
 * En base les rangs manquants sont des CHAÎNES VIDES, pas des `NULL` (la VM catalogue ne passe
 * pas de `NULLIF` ; ~160 cd_ref mesurés). Une fixture à `null` exerçait donc une donnée qui
 * n'existe pas, et laissait passer verte la régression que la story ferme : le remplacement de
 * `||` par `??`, qui n'attrape pas `''` et ferait perdre au nœud son marquage — donc le rendrait
 * cliquable, re-rootable et sérialisable dans un lien de partage, en silence.
 */
function sp(overrides: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: '', phylum: '', classe: '', ordre: '', famille: '', ...overrides }
}

// Fixture : 2 règnes. Animalia (Aves > Passeriformes > {Turdidae, Corvidae}) + Plantae.
// cd_ref 1 & 2 = espèce + sous-espèce repliées sur cd_ref_sp 1 (Turdidae) → value===1.
const speciesData = new Map<string, TaxoSpecies>([
  ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
  ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
  ['3', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 3 })],
  ['10', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Rosales', famille: 'Rosaceae', cdRefSp: 10 })],
])
const observedCdRefs = new Set(['1', '2', '3', '10'])

function buildFixture(): TaxonDatum {
  const root = buildTaxoTree(speciesData, observedCdRefs)!
  computeAggregates(root)
  return root
}

describe('flattenTaxoTree — golden byte-stable', () => {
  it('replié sur les règnes par défaut (expandedKeys vide) — 2 lignes triées alpha', () => {
    const root = buildFixture()
    const rows = flattenTaxoTree(root, new Set())
    expect(rows).toEqual([
      {
        coord: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' },
        nodeKey: 'regne:Animalia', rang: 'regne', lbNom: 'Animalia',
        level: 1, depth: 1, posInSet: 1, setSize: 2, hasChildren: true, isExpanded: false, isUnknown: false, value: 2,
      },
      {
        coord: { kind: 'supra', rang: 'regne', lbNom: 'Plantae' },
        nodeKey: 'regne:Plantae', rang: 'regne', lbNom: 'Plantae',
        level: 1, depth: 1, posInSet: 2, setSize: 2, hasChildren: true, isExpanded: false, isUnknown: false, value: 1,
      },
    ])
  })

  it('⛔ `depth` DIVERGE de `level` dès que la chaîne est trouée — et c’est `depth` qui dessine', () => {
    // Story `backlog-rangs-taxo-compaction-trou-mobile`. Sous `Chordata`, la CLASSE `Aves` et
    // l'ORDRE `Squamata` sont FRÈRES : même `depth`, `level` différents. Un rendu qui
    // reconstruit la hiérarchie depuis `level` fait du second un enfant du premier et le
    // retire du DOM — mesuré sur `TaxoTreeTable` le 2026-09-22.
    const data = new Map<string, TaxoSpecies>([
      ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: '', ordre: 'Squamata', famille: 'Anguidae', cdRefSp: 1 })],
      ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 2 })],
    ])
    const root = buildTaxoTree(data, new Set(['1', '2']))!
    const rows = flattenTaxoTree(root, new Set(['regne:Animalia', 'phylum:Chordata']))
    expect(rows.map((r) => [r.nodeKey, r.level, r.depth])).toEqual([
      ['regne:Animalia', 1, 1],
      ['phylum:Chordata', 2, 2],
      ['classe:Aves', 3, 3],
      ['ordre:Squamata', 4, 3],
    ])
  })

  it('sur une lignée COMPLÈTE, `depth` et `level` coïncident partout (non-régression)', () => {
    const root = buildFixture()
    const rows = flattenTaxoTree(
      root,
      new Set(['regne:Animalia', 'phylum:Chordata', 'classe:Aves', 'ordre:Passeriformes'])
    )
    expect(rows.every((r) => r.depth === r.level)).toBe(true)
  })

  it('déplie Animalia d’un cran → phylum Chordata inséré, Plantae inchangé', () => {
    const root = buildFixture()
    const rows = flattenTaxoTree(root, new Set(['regne:Animalia']))
    expect(rows.map((r) => [r.nodeKey, r.level, r.posInSet, r.setSize, r.isExpanded])).toEqual([
      ['regne:Animalia', 1, 1, 2, true],
      ['phylum:Chordata', 2, 1, 1, false],
      ['regne:Plantae', 1, 2, 2, false],
    ])
  })

  it('fixture MORDANTE cd_ref_sp : famille Turdidae value===1 (espèce+sous-espèce), Corvidae===1', () => {
    const root = buildFixture()
    const expanded = new Set([
      'regne:Animalia', 'phylum:Chordata', 'classe:Aves', 'ordre:Passeriformes',
    ])
    const rows = flattenTaxoTree(root, expanded)
    const turdidae = rows.find((r) => r.nodeKey === 'famille:Turdidae')!
    const corvidae = rows.find((r) => r.nodeKey === 'famille:Corvidae')!
    // 2 cd_ref (espèce + sous-espèce) partagent cd_ref_sp 1 → UNE espèce comptée (INV-F).
    expect(turdidae.value).toBe(1)
    expect(turdidae.hasChildren).toBe(false) // arrêt à la Famille (feuille)
    expect(corvidae.value).toBe(1)
    // Passeriformes = 1 + 1 = 2 espèces (additif : un cd_ref_sp vit dans une seule famille).
    expect(rows.find((r) => r.nodeKey === 'ordre:Passeriformes')!.value).toBe(2)
  })

  it('tri richesse : dans une fratrie, value décroissante puis nom (tie-break)', () => {
    // Sous Passeriformes : Turdidae(1) et Corvidae(1) → égalité → alpha (Corvidae avant Turdidae).
    const root = buildFixture()
    const expanded = new Set([
      'regne:Animalia', 'phylum:Chordata', 'classe:Aves', 'ordre:Passeriformes',
    ])
    const alpha = flattenTaxoTree(root, expanded, 'alpha')
      .filter((r) => r.level === 5).map((r) => r.lbNom)
    const rich = flattenTaxoTree(root, expanded, 'richesse')
      .filter((r) => r.level === 5).map((r) => r.lbNom)
    expect(alpha).toEqual(['Corvidae', 'Turdidae'])
    expect(rich).toEqual(['Corvidae', 'Turdidae']) // égalité de value → tie-break alpha
  })

  it('tri richesse au niveau règne : Animalia(2) avant Plantae(1)', () => {
    const root = buildFixture()
    const rich = flattenTaxoTree(root, new Set(), 'richesse').map((r) => r.lbNom)
    expect(rich).toEqual(['Animalia', 'Plantae'])
  })

  it('root null → liste vide', () => {
    expect(flattenTaxoTree(null, new Set())).toEqual([])
  })
})

describe('ancestorKeysOf — auto-dépliage des ancêtres (AC5 IN)', () => {
  it('cible famille → ancêtres règne→ordre (cible exclue)', () => {
    const root = buildFixture()
    const keys = ancestorKeysOf(root, { kind: 'supra', rang: 'famille', lbNom: 'Turdidae' })
    expect(keys).toEqual([
      'regne:Animalia', 'phylum:Chordata', 'classe:Aves', 'ordre:Passeriformes',
    ])
  })

  it('cible règne → aucun ancêtre', () => {
    const root = buildFixture()
    expect(ancestorKeysOf(root, { kind: 'supra', rang: 'regne', lbNom: 'Animalia' })).toEqual([])
  })

  it('cible introuvable / null → []', () => {
    const root = buildFixture()
    expect(ancestorKeysOf(root, { kind: 'supra', rang: 'famille', lbNom: 'Inexistante' })).toEqual([])
    expect(ancestorKeysOf(root, null)).toEqual([])
    expect(ancestorKeysOf(null, { kind: 'supra', rang: 'regne', lbNom: 'Animalia' })).toEqual([])
  })
})

describe('ancestorKeysOfSpecies — révéler la famille d’une ESPÈCE sélectionnée', () => {
  it('cd_ref d’espèce → règne→ordre (famille EXCLUE : c’est la ligne à révéler, une feuille)', () => {
    expect(ancestorKeysOfSpecies(speciesData, 3)).toEqual([
      'regne:Animalia', 'phylum:Chordata', 'classe:Aves', 'ordre:Passeriformes',
    ])
  })

  it('⭐ une SOUS-ESPÈCE repliée rend le chemin de SA propre lignée (clé = cd_ref, pas cd_ref_sp)', () => {
    // cd_ref 2 est repliée sur cd_ref_sp 1 pour le COMPTAGE (ADR-20-04) ; le dépliage, lui, se
    // lit sur la ligne de catalogue du cd_ref sélectionné — c'est celui que la zone 5 pose dans
    // `activeNode`. Chercher `cd_ref_sp` ici ne trouverait rien pour une SSES absente du catalogue.
    expect(ancestorKeysOfSpecies(speciesData, 2)).toEqual([
      'regne:Animalia', 'phylum:Chordata', 'classe:Aves', 'ordre:Passeriformes',
    ])
  })

  it('⭐⭐ rang vide → chaîne RACCOURCIE, byte-identique à celle qu’émet buildTaxoTree', () => {
    // Le piège n'a pas changé, seule la règle a changé : dériver le chemin d'une AUTRE règle
    // que celle de l'arbre produit des `nodeKey` qui n'existent dans aucun nœud ⇒ dépliage
    // silencieusement inopérant, zéro erreur. Les deux consomment `ligneeRangsRenseignes`.
    //
    // ⚠️ Story `backlog-rangs-taxo-compaction-trou-mobile` : la clé du phylum a DISPARU de la
    // liste, elle n'a pas été remplacée par celle d'un bucket. Et c'est bien la CLASSE qui
    // suit le règne — le rang n'est plus déductible de la position.
    const data = new Map<string, TaxoSpecies>([
      ['42', sp({ regne: 'Animalia', phylum: '', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 42 })],
    ])
    const root = buildTaxoTree(data, new Set(['42']))!
    const keys = ancestorKeysOfSpecies(data, 42)
    expect(keys).toEqual(['regne:Animalia', 'classe:Aves', 'ordre:Passeriformes'])
    // Non vacu : les clés dérivées désignent de VRAIS nœuds — le flatten les déplie réellement.
    const rows = flattenTaxoTree(root, new Set(keys))
    expect(rows.map((r) => r.nodeKey)).toContain('famille:Turdidae')
  })

  it('cd_ref null / absent du catalogue → []', () => {
    expect(ancestorKeysOfSpecies(speciesData, null)).toEqual([])
    expect(ancestorKeysOfSpecies(speciesData, 999)).toEqual([])
  })
})

describe('defaultExpandedKeys — ouverture au repos (aucune sélection)', () => {
  it('DEUX règnes → aucun dépliage : le visiteur choisit sa branche', () => {
    expect(defaultExpandedKeys(buildFixture())).toEqual([])
  })

  it('⭐ UN SEUL règne → il s’ouvre : une racine unique ne pose aucune question', () => {
    const data = new Map<string, TaxoSpecies>([
      ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
    ])
    const root = buildTaxoTree(data, new Set(['1']))!
    expect(defaultExpandedKeys(root)).toEqual(['regne:Animalia'])
  })

  it('arbre absent → [] (jamais un throw : la table monte aussi catalogue vide)', () => {
    expect(defaultExpandedKeys(null)).toEqual([])
  })
})

describe('helpers purs', () => {
  it('nodeKeyFor = "${rang}:${lbNom}" (monnaie du socle)', () => {
    expect(nodeKeyFor('classe', 'Aves')).toBe('classe:Aves')
  })

  it('compareSiblings alpha ordonne par nom ; richesse par value desc', () => {
    const a: TaxonDatum = { name: 'B', value: 5 }
    const b: TaxonDatum = { name: 'A', value: 1 }
    // alpha : par nom → A avant B (indépendant de value).
    expect([a, b].sort(compareSiblings('alpha')).map((n) => n.name)).toEqual(['A', 'B'])
    // richesse : value décroissante → B(5) avant A(1).
    expect([a, b].sort(compareSiblings('richesse')).map((n) => n.name)).toEqual(['B', 'A'])
  })
})

describe('tri alpha sur le libellé AFFICHÉ (série backlog-noms-fr, suite « tris »)', () => {
  // Latin : Aves < Mammalia ; la ligne montre « Oiseaux » et « Mammifères ».
  const donnees = new Map<string, TaxoSpecies>([
    ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
    ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Canidae', cdRefSp: 2 })],
  ])
  const racine = () => {
    const r = buildTaxoTree(donnees, new Set(['1', '2']))!
    computeAggregates(r)
    return r
  }
  const deplie = new Set(['regne:Animalia', 'phylum:Chordata'])

  it('les classes sortent dans l’ordre du français : Mammifères avant Oiseaux', () => {
    const classes = flattenTaxoTree(racine(), deplie, 'alpha').filter((r) => r.rang === 'classe').map((r) => r.lbNom)
    expect(classes).toEqual(['Mammalia', 'Aves'])
  })

  it('richesse à égalité : le départage suit aussi le français', () => {
    const classes = flattenTaxoTree(racine(), deplie, 'richesse').filter((r) => r.rang === 'classe').map((r) => r.lbNom)
    expect(classes).toEqual(['Mammalia', 'Aves'])
  })

  it('aria-posinset suit l’ordre affiché', () => {
    const lignes = flattenTaxoTree(racine(), deplie, 'alpha').filter((r) => r.rang === 'classe')
    expect(lignes.map((r) => [r.lbNom, r.posInSet])).toEqual([['Mammalia', 1], ['Aves', 2]])
  })
})
