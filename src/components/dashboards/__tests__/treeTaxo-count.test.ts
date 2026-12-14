// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-cd-ref-sp-comptage-especes (AC5/AC8) — le comptage d'espèces de
 * l'arbre du vivant (`buildTaxoTree`) déduplique sur `cd_ref_sp` (ADR-20-04) : une
 * sous-espèce (SSES) et son espèce parente partagent le même `cd_ref_sp` et ne
 * comptent que pour UNE. La `value` d'une feuille famille = `COUNT(DISTINCT
 * cd_ref_sp)` de la famille, pas le nombre de lignes de catalogue.
 *
 * Cas dégradé : quand `cdRefSp` est absent de la source (tenant non migré / mode
 * territoire), le builder retombe sur `cd_ref` → comptage historique préservé.
 *
 * Fonction pure, testée hors React/Nivo (buildTaxoTree exporté à cet effet).
 */
import { describe, it, expect } from 'vitest'
import { buildTaxoTree, type TaxoSpecies, type TaxonDatum } from '../TreeTaxonomique'

// ES + SSES sous la MÊME chaîne taxonomique (donc la même feuille famille).
function makeSpecies(cdRefSp?: number): TaxoSpecies {
  return {
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Aves',
    ordre: 'Falconiformes',
    famille: 'Falconidae',
    cdRefSp,
  }
}

/** Descend la chaîne mono-enfant jusqu'à la feuille famille (une seule lignée). */
function leafValue(root: TaxonDatum): number {
  let n = root
  while (n.children && n.children.length > 0) n = n.children[0]
  return n.value ?? 0
}

describe('buildTaxoTree — value feuille = COUNT(DISTINCT cd_ref_sp) (ADR-20-04)', () => {
  it('ES + sa SSES (même cd_ref_sp, même famille) → feuille famille value === 1 (pas 2)', () => {
    // cd_ref 100 = l'espèce (cd_ref_sp 100) ; cd_ref 101 = sa sous-espèce (cd_ref_sp 100).
    const speciesData = new Map<string, TaxoSpecies>([
      ['100', makeSpecies(100)],
      ['101', makeSpecies(100)],
    ])
    const observed = new Set(['100', '101'])
    const root = buildTaxoTree(speciesData, observed)
    expect(root).not.toBeNull()
    expect(leafValue(root!)).toBe(1)
  })

  it('cas dégradé (aucun cdRefSp) → repli cd_ref, feuille value === 2 (comportement historique)', () => {
    const speciesData = new Map<string, TaxoSpecies>([
      ['100', makeSpecies()],
      ['101', makeSpecies()],
    ])
    const observed = new Set(['100', '101'])
    const root = buildTaxoTree(speciesData, observed)
    expect(root).not.toBeNull()
    expect(leafValue(root!)).toBe(2)
  })
})
