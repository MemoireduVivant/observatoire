// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — contrat de filtre 1D du choroplèthe (story backlog-choropleth-a).
 *
 * Verrouille la whitelist (rang inconnu ⇒ `null` ⇒ 400 côté route, jamais
 * d'interpolation), les deux branches SQL (espèce entier vs supra texte, D6), la
 * réutilisation de `RANG_COL` (D5) et la table de descente (AC4).
 */
import { describe, it, expect } from 'vitest'
import { RANG_COL } from '../taxonRang'
import {
  CHOROPLETH_DIMS,
  CHOROPLETH_DIM_COL,
  CHOROPLETH_SEARCH_ORDER,
  CHOROPLETH_ALLOWED_RANKS_DEFAULT,
  isChoroplethDim,
  childDimOf,
  resolveChoroplethFilter,
  makeChoroplethFiltre,
  isChoroplethFiltre,
  resolveAllowedRanks,
} from '../choroplethTaxo'

describe('isChoroplethDim', () => {
  it('accepte les 7 dimensions whitelistées', () => {
    for (const d of CHOROPLETH_DIMS) expect(isChoroplethDim(d)).toBe(true)
  })
  it('rejette genre (D3, colonne absente des VMs) et un rang inventé', () => {
    expect(isChoroplethDim('genre')).toBe(false)
    expect(isChoroplethDim('sous_espece')).toBe(false)
    expect(isChoroplethDim('')).toBe(false)
    // Anti-injection : une valeur SQL n'est jamais une dimension.
    expect(isChoroplethDim("famille; DROP TABLE")).toBe(false)
  })
})

describe('CHOROPLETH_DIM_COL — réutilise RANG_COL (D5) sans le muter', () => {
  it('mappe groupe → group2_inpn et les supra via RANG_COL', () => {
    expect(CHOROPLETH_DIM_COL.groupe).toBe('group2_inpn')
    expect(CHOROPLETH_DIM_COL.regne).toBe(RANG_COL.regne)
    expect(CHOROPLETH_DIM_COL.phylum).toBe(RANG_COL.phylum)
    expect(CHOROPLETH_DIM_COL.classe).toBe(RANG_COL.classe)
    expect(CHOROPLETH_DIM_COL.ordre).toBe(RANG_COL.ordre)
    expect(CHOROPLETH_DIM_COL.famille).toBe(RANG_COL.famille)
  })
  it('n’a PAS pollué RANG_COL avec une clé groupe (protège isTaxonRangSupra / routage fiches)', () => {
    expect('groupe' in RANG_COL).toBe(false)
  })
})

describe('resolveChoroplethFilter — deux branches (D6)', () => {
  it('espèce → colonne cd_ref_sp (ADR-20-04) + valeur entière', () => {
    expect(resolveChoroplethFilter('espece', '60585')).toEqual({ col: 'cd_ref_sp', value: 60585 })
  })
  it('espèce avec valeur non numérique → null (route 400)', () => {
    expect(resolveChoroplethFilter('espece', 'abc')).toBeNull()
    expect(resolveChoroplethFilter('espece', '')).toBeNull()
  })
  it('espèce avec id ≤ 0 → null : un ancien lien choroValeur=0 retombe sur « aucun filtre » (backlog-noms-fr-0)', () => {
    expect(resolveChoroplethFilter('espece', '0')).toBeNull()
    expect(resolveChoroplethFilter('espece', '-1')).toBeNull()
  })
  it('supra → colonne dénormalisée + valeur texte (lb_nom) intacte', () => {
    expect(resolveChoroplethFilter('famille', 'Canidae')).toEqual({ col: 'famille', value: 'Canidae' })
    expect(resolveChoroplethFilter('groupe', 'Oiseaux')).toEqual({ col: 'group2_inpn', value: 'Oiseaux' })
  })
  it('rang hors whitelist → null (jamais d’interpolation SQL)', () => {
    expect(resolveChoroplethFilter('genre', 'Vulpes')).toBeNull()
    expect(resolveChoroplethFilter('nom_valide', 'x')).toBeNull()
  })
  it('supra avec valeur texte vide/blanche → null (route 400, jamais WHERE col = \'\')', () => {
    expect(resolveChoroplethFilter('groupe', '')).toBeNull()
    expect(resolveChoroplethFilter('famille', '   ')).toBeNull()
  })
})

describe('childDimOf — descente (AC4)', () => {
  it('suit la hiérarchie : groupe→ordre, classe→ordre, ordre→famille, famille→espece', () => {
    expect(childDimOf('groupe')).toBe('ordre')
    expect(childDimOf('regne')).toBe('phylum')
    expect(childDimOf('phylum')).toBe('classe')
    expect(childDimOf('classe')).toBe('ordre')
    expect(childDimOf('ordre')).toBe('famille')
    expect(childDimOf('famille')).toBe('espece')
  })
  it('espèce est une feuille → null ; dimension inconnue → null', () => {
    expect(childDimOf('espece')).toBeNull()
    expect(childDimOf('genre')).toBeNull()
  })
})

describe('CHOROPLETH_SEARCH_ORDER', () => {
  it('est déterministe, du plus spécifique au plus général, sans groupe (mode découverte-only)', () => {
    expect(CHOROPLETH_SEARCH_ORDER).toEqual(['espece', 'famille', 'ordre', 'classe', 'phylum', 'regne'])
  })
})

// ─── Story backlog-choropleth-b — modèle de filtre 1D unique + policy allowed_ranks ──

describe('makeChoroplethFiltre — fabrique validée (AC10)', () => {
  it('espèce : id coercé en entier, kind=espece', () => {
    expect(makeChoroplethFiltre('espece', '60585', 'Vulpes vulpes')).toEqual({
      kind: 'espece', rang: 'espece', id: 60585, label: 'Vulpes vulpes',
    })
    expect(makeChoroplethFiltre('espece', 60585, 'Vulpes vulpes')?.id).toBe(60585)
  })
  it('supra : id conservé en texte, kind=supra', () => {
    expect(makeChoroplethFiltre('famille', 'Canidae', 'Canidae')).toEqual({
      kind: 'supra', rang: 'famille', id: 'Canidae', label: 'Canidae',
    })
    expect(makeChoroplethFiltre('groupe', 'Oiseaux', 'Oiseaux')?.kind).toBe('supra')
  })
  it('rang hors whitelist OU espèce non entière → null (jamais de filtre fantôme)', () => {
    expect(makeChoroplethFiltre('genre', 'Vulpes', 'Vulpes')).toBeNull()
    expect(makeChoroplethFiltre('espece', 'abc', 'x')).toBeNull()
  })
  it('espèce : id ≤ 0 → null (la fausse espèce du groupe NULL arrivait avec id 0, backlog-noms-fr-0)', () => {
    expect(makeChoroplethFiltre('espece', 0, 'Amphibia')).toBeNull()
    expect(makeChoroplethFiltre('espece', '0', 'Amphibia')).toBeNull()
    expect(makeChoroplethFiltre('espece', -3, 'x')).toBeNull()
  })
  it('supra : id vide/blanc → null (symétrique de resolveChoroplethFilter, jamais de filtre fantôme)', () => {
    expect(makeChoroplethFiltre('groupe', '', 'x')).toBeNull()
    expect(makeChoroplethFiltre('famille', '   ', 'x')).toBeNull()
  })
})

describe('isChoroplethFiltre — aiguillage UNIQUE (AC11)', () => {
  it('remplace `choroplethGroup2 !== null` : null=non filtré, objet=filtré', () => {
    expect(isChoroplethFiltre(null)).toBe(false)
    expect(isChoroplethFiltre({ kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' })).toBe(true)
  })
})

describe('resolveAllowedRanks — policy tenant (D1/D2) + shim legacy', () => {
  it('défaut (absence de config) = TOUTES les dimensions (instance vierge permissive)', () => {
    expect(resolveAllowedRanks(null)).toEqual([...CHOROPLETH_ALLOWED_RANKS_DEFAULT])
    expect(resolveAllowedRanks({})).toEqual([...CHOROPLETH_DIMS])
  })
  it('shim max_filter_level legacy → sous-ensemble cascade (D1, jamais regne/phylum/classe)', () => {
    expect(resolveAllowedRanks({ max_filter_level: 'group2' })).toEqual(['groupe'])
    expect(resolveAllowedRanks({ max_filter_level: 'ordre' })).toEqual(['groupe', 'ordre'])
    expect(resolveAllowedRanks({ max_filter_level: 'famille' })).toEqual(['groupe', 'ordre', 'famille'])
    expect(resolveAllowedRanks({ max_filter_level: 'species' })).toEqual(['groupe', 'ordre', 'famille', 'espece'])
  })
  it('allowed_ranks présent gagne sur max_filter_level (nouveau format prioritaire)', () => {
    expect(resolveAllowedRanks({ allowed_ranks: ['groupe', 'ordre'], max_filter_level: 'species' }))
      .toEqual(['groupe', 'ordre'])
  })
  it('allowed_ranks filtre le bruit et déduplique', () => {
    expect(resolveAllowedRanks({ allowed_ranks: ['groupe', 'genre', 'groupe', 'famille'] }))
      .toEqual(['groupe', 'famille'])
  })
  it('tableau vide = zéro dimension (tenant coupe tout filtrage, comme share_config tabs:[])', () => {
    expect(resolveAllowedRanks({ allowed_ranks: [] })).toEqual([])
  })
  it('valeur illisible (non tableau, non scalaire connu) → défaut permissif, jamais de throw (D5)', () => {
    expect(resolveAllowedRanks({ allowed_ranks: 'group2' as unknown })).toEqual([...CHOROPLETH_DIMS])
    expect(resolveAllowedRanks({ max_filter_level: 'inconnu' })).toEqual([...CHOROPLETH_DIMS])
    expect(resolveAllowedRanks({ allowed_ranks: ['garbage'] })).toEqual([...CHOROPLETH_DIMS])
  })
})
