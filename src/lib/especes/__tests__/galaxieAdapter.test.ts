// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-8 (AC2/AC3/AC4/AC8) — golden du data-adapter PUR `taxoTreeToNetwork` de la galaxie.
 * Preuve : ids de nœuds GLOBALEMENT uniques malgré `Inconnu`/homonymes multi-niveaux ; graphe BIEN
 * FORMÉ (toute arête référence un `node.id` existant — aucune arête orpheline) ; bornage `maxLevel`
 * respecté ; `richness` agrégée correcte par nœud ; mapping `level → rang` ; `isUnknown` ; root nul
 * → graphe vide (jamais un crash).
 */
import { describe, it, expect } from 'vitest'
import { taxoTreeToNetwork } from '../galaxieAdapter'
import type { TaxonDatum } from '../buildTaxoTree'

/** Feuille famille (level 5) porteuse d'une richesse `cd_ref_sp`. */
function fam(name: string, value: number): TaxonDatum {
  return { name, level: 5, value }
}

/**
 * Fixture : Vivant → Animalia (règne) → Chordata (phylum) → { Aves, Mammalia } (classes) →
 * ordres → familles. Un bucket `Inconnu` à DEUX niveaux (phylum sous un 2ᵉ règne + famille) pour
 * exercer l'unicité d'id.
 */
function makeTree(): TaxonDatum {
  return {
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
            children: [
              {
                name: 'Aves',
                level: 3,
                children: [
                  { name: 'Passeriformes', level: 4, children: [fam('Turdidae', 5), fam('Corvidae', 3)] },
                ],
              },
              {
                name: 'Mammalia',
                level: 3,
                children: [
                  { name: 'Carnivora', level: 4, children: [fam('Inconnu', 2)] }, // homonyme famille
                ],
              },
            ],
          },
        ],
      },
      {
        name: 'Fungi',
        level: 1,
        children: [
          { name: 'Inconnu', level: 2, children: [ // homonyme phylum
            { name: 'Inconnu', level: 3, children: [
              { name: 'Inconnu', level: 4, children: [fam('Inconnu', 7)] },
            ] },
          ] },
        ],
      },
    ],
  }
}

describe('taxoTreeToNetwork — forme & bornage', () => {
  it('root nul → graphe vide (aucun crash)', () => {
    expect(taxoTreeToNetwork(null)).toEqual({ nodes: [], links: [] })
  })

  it('borne par défaut à maxLevel=3 (classe) : aucun nœud ordre/famille (level 4/5)', () => {
    const { nodes } = taxoTreeToNetwork(makeTree())
    expect(nodes.every((n) => n.level <= 3)).toBe(true)
    // Les classes SONT présentes (level 3), les ordres/familles NON.
    expect(nodes.some((n) => n.lbNom === 'Aves' && n.level === 3)).toBe(true)
    expect(nodes.some((n) => n.lbNom === 'Passeriformes')).toBe(false)
    expect(nodes.some((n) => n.lbNom === 'Turdidae')).toBe(false)
  })

  it('maxLevel réglable : maxLevel=1 → Vivant + les 2 règnes seulement', () => {
    const { nodes } = taxoTreeToNetwork(makeTree(), { maxLevel: 1 })
    expect(nodes.map((n) => n.lbNom).sort()).toEqual(['Animalia', 'Fungi', 'Vivant'])
  })

  it('includeRoot=false → Vivant absent, règnes deviennent racines (aucun lien vers Vivant)', () => {
    const { nodes, links } = taxoTreeToNetwork(makeTree(), { includeRoot: false, maxLevel: 1 })
    expect(nodes.some((n) => n.lbNom === 'Vivant')).toBe(false)
    // Sans hub, les 2 règnes n'ont aucun parent → zéro lien à maxLevel=1.
    expect(links).toHaveLength(0)
  })

  it('includeRoot=true (défaut) → Vivant est un hub relié à chaque règne', () => {
    const { nodes, links } = taxoTreeToNetwork(makeTree(), { maxLevel: 1 })
    const vivant = nodes.find((n) => n.lbNom === 'Vivant')!
    expect(vivant).toBeDefined()
    const regneIds = nodes.filter((n) => n.level === 1).map((n) => n.id)
    // Chaque règne est la cible d'une arête issue du hub Vivant.
    for (const rid of regneIds) {
      expect(links).toContainEqual({ source: vivant.id, target: rid })
    }
  })
})

describe('taxoTreeToNetwork — ids uniques & graphe bien formé', () => {
  it('ids GLOBALEMENT uniques malgré Inconnu/homonymes multi-niveaux', () => {
    const { nodes } = taxoTreeToNetwork(makeTree())
    const ids = nodes.map((n) => n.id)
    expect(new Set(ids).size).toBe(ids.length)
    // Plusieurs nœuds « Inconnu » coexistent (phylum sous Fungi + leurs descendants) → ids distincts.
    const inconnus = nodes.filter((n) => n.lbNom === 'Inconnu')
    expect(inconnus.length).toBeGreaterThan(1)
    expect(new Set(inconnus.map((n) => n.id)).size).toBe(inconnus.length)
  })

  it('AUCUNE arête orpheline : tout link.source/target référence un node.id existant', () => {
    const { nodes, links } = taxoTreeToNetwork(makeTree())
    const idSet = new Set(nodes.map((n) => n.id))
    for (const l of links) {
      expect(idSet.has(l.source)).toBe(true)
      expect(idSet.has(l.target)).toBe(true)
    }
    // Un arbre connexe borné : N nœuds (hub inclus) → N-1 arêtes.
    expect(links).toHaveLength(nodes.length - 1)
  })

  it('lbNom = tête de l’id (id.split("|")[0])', () => {
    const { nodes } = taxoTreeToNetwork(makeTree())
    for (const n of nodes) expect(n.id.split('|')[0]).toBe(n.lbNom)
  })
})

describe('taxoTreeToNetwork — métadonnées de contrat', () => {
  it('mapping level → rang (1..5 → regne/phylum/classe ; Vivant → null)', () => {
    const { nodes } = taxoTreeToNetwork(makeTree())
    expect(nodes.find((n) => n.lbNom === 'Vivant')!.rang).toBeNull()
    expect(nodes.find((n) => n.lbNom === 'Animalia')!.rang).toBe('regne')
    expect(nodes.find((n) => n.lbNom === 'Chordata')!.rang).toBe('phylum')
    expect(nodes.find((n) => n.lbNom === 'Aves')!.rang).toBe('classe')
  })

  it('isUnknown = true UNIQUEMENT sur les buckets « Inconnu »', () => {
    const { nodes } = taxoTreeToNetwork(makeTree())
    expect(nodes.filter((n) => n.isUnknown).every((n) => n.lbNom === 'Inconnu')).toBe(true)
    expect(nodes.find((n) => n.lbNom === 'Aves')!.isUnknown).toBe(false)
  })
})

describe('taxoTreeToNetwork — richesse agrégée (cd_ref_sp)', () => {
  it('la richesse d’un nœud interne = somme des feuilles descendantes (au-delà du bornage)', () => {
    const { nodes } = taxoTreeToNetwork(makeTree())
    // Aves = Turdidae(5) + Corvidae(3) = 8 (les familles sont HORS dessin mais leur richesse remonte).
    expect(nodes.find((n) => n.lbNom === 'Aves')!.richness).toBe(8)
    // Mammalia = Inconnu(2) = 2.
    expect(nodes.find((n) => n.lbNom === 'Mammalia')!.richness).toBe(2)
    // Chordata (phylum) = Aves(8) + Mammalia(2) = 10.
    expect(nodes.find((n) => n.lbNom === 'Chordata')!.richness).toBe(10)
    // Animalia (règne) = 10 ; Fungi (règne) = 7 ; Vivant (hub) = 17 (total).
    expect(nodes.find((n) => n.lbNom === 'Animalia')!.richness).toBe(10)
    expect(nodes.find((n) => n.lbNom === 'Fungi')!.richness).toBe(7)
    expect(nodes.find((n) => n.lbNom === 'Vivant')!.richness).toBe(17)
  })
})
