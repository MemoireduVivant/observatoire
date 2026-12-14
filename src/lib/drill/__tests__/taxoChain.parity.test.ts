// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * PARITY TEST table-driven — la PREUVE de la convergence S6 (ADR-18Cx-01 D5, AC4/AC5).
 *
 * On reconstruit INDÉPENDAMMENT le modèle de drill à partir du SEUL réducteur PUR commun
 * `taxoChain` (+ sa projection legacy), et on prouve qu'il est `deepEqual` au retour des deux
 * adaptateurs :
 *  - territoire : `getTaxonomicDrillLevel(input)` ≡ projection de `resolveTaxoChain({root:null})`
 *    ⇒ **le territoire est le cas dégénéré PROUVÉ** (pas affirmé) ;
 *  - fiche : `resolveDrill(input)` ≡ modèle reconstruit via `resolveTaxoChain({root:rangFiche})`
 *    + `deriveChainSiblings` (provenance rows, Q2(b)).
 *
 * Le `deepEqual` porte sur le **modèle observable** (le retour public de chaque adaptateur),
 * pas sur une égalité de structure interne (ADR §3, AC4). La reconstruction ré-implémente
 * volontairement les petits helpers privés des adaptateurs (axisFilled / readSelectedNode /
 * isDrillLevelCol / FIELD_FILTER_KEY) : c'est ce qui rend la preuve INDÉPENDANTE.
 */
import { describe, it, expect } from 'vitest'
import { resolveTaxoChain, deriveChainSiblings } from '../taxoChain'
import {
  getTaxonomicDrillLevel,
  type TaxonomicField,
  type TaxonomicFilterKey,
  type TaxonomicDrillResult,
} from '@/lib/taxonomicDrilldown'
import {
  resolveDrill,
  terminalRangFor,
  TAXO_CHAIN,
  type TaxoCol,
  type DrillAscendanceRow,
  type DrillLevelCol,
  type FicheDrillModel,
} from '@/lib/fiches/ficheDrillLevel'
import { EMPTY_FICHE_FILTERS } from '@/lib/fiches/filterEngine'
import type { FicheFilterState } from '@/lib/fiches/types'
import type { FilterState } from '@/types'
import type { TaxonRang } from '@/components/fiche-taxon/FicheTaxon'

/* ── Côté TERRITOIRE — reconstruction indépendante de la projection legacy ────────────── */

const TERRITOIRE_CHAIN: readonly TaxonomicField[] = ['groupe', 'group2', 'ordre', 'famille']
const FIELD_FILTER_KEY: Record<TaxonomicField, TaxonomicFilterKey> = {
  groupe: 'selectedGroupe',
  group2: 'selectedGroup2',
  ordre: 'selectedOrdre',
  famille: 'selectedFamille',
}

/** Projection territoire du réducteur commun (cas dégénéré `root=null`). */
function territoireViaTaxoChain(filters: FilterState): TaxonomicDrillResult {
  const { currentCol, nextCol } = resolveTaxoChain<TaxonomicField>({
    chain: TERRITOIRE_CHAIN,
    root: null,
    isActive: (c) => !!filters[FIELD_FILTER_KEY[c]],
  })
  const field: TaxonomicField = nextCol ?? currentCol ?? 'groupe'
  return { field, ownFilterKey: FIELD_FILTER_KEY[field] }
}

const EMPTY_TERRITOIRE: FilterState = {
  selectedGroupe: null,
  selectedGroup2: null,
  selectedMois: null,
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedAnnee: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedLrPortee: null,
  selectedLrRegion: null,
  selectedTriEspeces: null,
  selectedObservationEspeces: null,
  selectedRaccourcisEspeces: null,
  selectedEspece: null,
  selectedDate: null,
  anneeDebut: null,
  anneeFin: null,
  excludeIncompleteYear: true,
  activeFilters: [],
}

describe('parity territoire — getTaxonomicDrillLevel ≡ projection taxoChain({root:null}) [cas dégénéré PROUVÉ]', () => {
  const CASES: Array<[string, FilterState]> = [
    ['plancher (aucun filtre)', EMPTY_TERRITOIRE],
    ['selectedGroupe (→ group2)', { ...EMPTY_TERRITOIRE, selectedGroupe: 'Oiseaux' }],
    ['selectedGroup2 seul (→ ordre)', { ...EMPTY_TERRITOIRE, selectedGroup2: 'Passereaux' }],
    ['selectedOrdre seul (→ famille)', { ...EMPTY_TERRITOIRE, selectedOrdre: 'Passeriformes' }],
    ['selectedFamille (terminal, plafond)', { ...EMPTY_TERRITOIRE, selectedFamille: 'Corvidae' }],
    [
      'drill complet groupe→group2→ordre→famille',
      {
        ...EMPTY_TERRITOIRE,
        selectedGroupe: 'Oiseaux',
        selectedGroup2: 'Passereaux',
        selectedOrdre: 'Passeriformes',
        selectedFamille: 'Corvidae',
      },
    ],
    [
      'multi (groupe + group2) → plus profond',
      { ...EMPTY_TERRITOIRE, selectedGroupe: 'Oiseaux', selectedGroup2: 'Passereaux' },
    ],
  ]

  CASES.forEach(([label, filters]) => {
    it(`${label} : adaptateur ≡ taxoChain`, () => {
      expect(getTaxonomicDrillLevel(filters)).toEqual(territoireViaTaxoChain(filters))
    })
  })
})

/* ── Côté FICHE — reconstruction indépendante du modèle terminal ──────────────────────── */

const DRILL_DESCENT_CHAIN: readonly DrillLevelCol[] = ['group2', 'ordre', 'famille', 'nom_valide']
const axisFilled = (v: string | string[] | null | undefined): boolean =>
  v != null && (!Array.isArray(v) || v.length > 0)
const isDrillLevelCol = (c: string): c is DrillLevelCol =>
  (DRILL_DESCENT_CHAIN as readonly string[]).includes(c)
const readSelectedNode = (filters: FicheFilterState, level: DrillLevelCol): string | null => {
  if (level === 'group2') {
    const g = filters.groupe
    return Array.isArray(g) ? (g[0] ?? null) : (g ?? null)
  }
  return filters.taxo?.[0] ?? null
}
const isMaillonActif = (filters: FicheFilterState, c: TaxoCol): boolean => {
  if (c === 'group2') return axisFilled(filters.groupe)
  return axisFilled(filters.taxo) && (filters.taxoCol ?? null) === c
}

/** Reconstruction du modèle fiche depuis le réducteur commun (preuve indépendante). */
function ficheModelViaTaxoChain(
  chart: string,
  rangFiche: TaxonRang,
  filters: FicheFilterState,
  rows: readonly DrillAscendanceRow[],
): FicheDrillModel {
  let level: DrillLevelCol | null
  if (axisFilled(filters.taxo) && (filters.taxoCol ?? null) === 'nom_valide') {
    level = 'nom_valide'
  } else {
    const cur = resolveTaxoChain<TaxoCol>({
      chain: TAXO_CHAIN,
      root: rangFiche as unknown as TaxoCol,
      floorSkip: ['group2'],
      isActive: (c) => isMaillonActif(filters, c),
    }).currentCol
    level = cur !== null && isDrillLevelCol(cur) ? cur : null
  }
  if (level === null) return { level: null, selectedNode: null, terminal: false, siblings: [] }
  const selectedNode = readSelectedNode(filters, level)
  if (selectedNode === null) return { level: null, selectedNode: null, terminal: false, siblings: [] }
  const terminal = level === terminalRangFor(chart)
  const siblings = deriveChainSiblings<DrillLevelCol>({
    descentChain: DRILL_DESCENT_CHAIN,
    level,
    selectedNode,
    rows,
  })
  return { level, selectedNode, terminal, siblings }
}

const empty = (): FicheFilterState => ({ ...EMPTY_FICHE_FILTERS })
const withGroupe = (v: string): FicheFilterState => ({ ...empty(), groupe: v })
const withTaxo = (col: 'ordre' | 'famille' | 'nom_valide', v: string): FicheFilterState => ({
  ...empty(),
  taxo: [v],
  taxoCol: col,
})

/** Fixture d'ascendance (miroir de ficheDrillLevel.test.ts) : cohortes ≥2 + parent null + mono. */
const ascendance = (): DrillAscendanceRow[] => [
  { group2: 'Gastéropodes', ordre: 'Stylommatophora', famille: 'Helicidae', nom_valide: 'Helix pomatia' },
  { group2: 'Gastéropodes', ordre: 'Stylommatophora', famille: 'Helicidae', nom_valide: 'Cornu aspersum' },
  { group2: 'Gastéropodes', ordre: 'Stylommatophora', famille: 'Hygromiidae', nom_valide: 'Hygromia cinctella' },
  { group2: 'Gastéropodes', ordre: 'Architaenioglossa', famille: 'Viviparidae', nom_valide: 'Viviparus viviparus' },
  { group2: 'Bivalves', ordre: 'Unionida', famille: 'Unionidae', nom_valide: 'Unio crassus' },
  { group2: 'Gastéropodes', ordre: null, famille: 'OrphanFam', nom_valide: 'Orphanus exemplum' },
  { group2: 'Gastéropodes', ordre: null, famille: 'OrphanFam2', nom_valide: 'Orphanus secundus' },
]

describe('parity fiche — resolveDrill ≡ modèle reconstruit via taxoChain + deriveChainSiblings', () => {
  const CASES: Array<[string, string, TaxonRang, FicheFilterState]> = [
    ['plancher', 'groupes', 'classe', empty()],
    ['niveau group2 (groupe posé)', 'groupes', 'classe', withGroupe('Gastéropodes')],
    ['niveau ordre', 'groupes', 'classe', withTaxo('ordre', 'Stylommatophora')],
    ['terminal famille (locking Helicidae)', 'groupes', 'classe', withTaxo('famille', 'Helicidae')],
    ['terminal espèce treemap', 'treemapTaxo', 'classe', withTaxo('nom_valide', 'Helix pomatia')],
    ['famille NON terminale sur treemap', 'treemapTaxo', 'classe', withTaxo('famille', 'Helicidae')],
    ['parent null (OrphanFam)', 'groupes', 'classe', withTaxo('famille', 'OrphanFam')],
    ['mono-cohorte (Bivalves seul group2)', 'groupes', 'classe', withGroupe('Bivalves')],
    ['niveau hors chaîne (classe sur fiche regne) → inerte', 'sunburstTaxo', 'regne', { ...empty(), taxo: ['Aves'], taxoCol: 'classe' }],
  ]

  CASES.forEach(([label, chart, rang, filters]) => {
    it(`${label} : adaptateur ≡ taxoChain`, () => {
      const rows = ascendance()
      expect(resolveDrill(chart, rang, filters, rows)).toEqual(
        ficheModelViaTaxoChain(chart, rang, filters, rows),
      )
    })
  })

  it('AC5 — terminalRang porté par la signature : treemap descend à l’espèce (non régressé)', () => {
    const m = resolveDrill('treemapTaxo', 'classe', withTaxo('nom_valide', 'Helix pomatia'), ascendance())
    expect(m.level).toBe('nom_valide')
    expect(m.terminal).toBe(true)
    expect(m.siblings).toContain('Helix pomatia')
    expect(m.siblings).toContain('Cornu aspersum') // même famille Helicidae
    expect(m.siblings).not.toContain('Hygromia cinctella') // autre famille exclue
  })
})
