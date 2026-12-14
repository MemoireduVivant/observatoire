// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du noyau pur des Capsules Savoir — **v2** (story backlog-capsule-savoir-v2, T2).
 * Cible la RÉSOLUTION « jusqu'à 5 » (propres puis groupe, dédup par id, plafond) + la
 * byte-shape du payload LISTE, sans DB. Les routes (mock `pool.query`) sont ailleurs.
 *
 * La résolution d'ascendance (`especeAncestryCandidates`/`supraAncestryCandidates`)
 * est INCHANGÉE vs MVP — ses tests sont conservés (byte-neutralité prouvée).
 */
import { describe, it, expect } from 'vitest'
import {
  buildFactSelectSql,
  buildCatalogueAncestrySql,
  buildVernSelectSql,
  firstVernacular,
  especeAncestryCandidates,
  supraAncestryCandidates,
  candidateCdRefs,
  resolveFaitsPayload,
  EMPTY_FAITS,
  MAX_FAITS,
  type CatalogueAncestryRow,
  type TaxonFactRow,
} from '../taxonFacts'

const CAT: CatalogueAncestryRow = {
  nom_valide: 'Cyanistes caeruleus',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Aves',
  ordre: 'Passeriformes',
  famille: 'Paridae',
  cd_ref_regne: 183716,
  cd_ref_phylum: 185694,
  cd_ref_classe: 185961,
  cd_ref_ordre: 186538,
  // numeric pg peut arriver en string → doit être coercé.
  cd_ref_famille: '186623',
}

/** Fait brut `taxon_facts` (v2 : porte `id` + `fact_rank`). */
function fact(id: number, cd_ref: number, fact_rank = 0, titre = 'T', texte = 'Texte'): TaxonFactRow {
  return { id, cd_ref, fact_rank, titre, texte, source: 'wikipedia_fr', source_url: 'https://x' }
}

describe('buildFactSelectSql (v2 : multi-rank, avec id)', () => {
  it('sélectionne id + fact_rank, gate validated, param int[], PLUS de filtre fact_rank=0', () => {
    const sql = buildFactSelectSql('web.taxon_facts')
    expect(sql).toContain('FROM web.taxon_facts')
    expect(sql).toContain('cd_ref = ANY($1::int[])')
    expect(sql).toContain('validated_by_human = true')
    expect(sql).toContain('id')
    expect(sql).toContain('fact_rank')
    // v2 : ne plafonne plus à fact_rank = 0 (l'accordéon lit tous les rangs).
    expect(sql).not.toContain('fact_rank = 0')
  })
})

describe('buildVernSelectSql (AC6 : nom vernaculaire du nœud servi)', () => {
  it('lit taxonomie.taxref, taxons VALIDES (cd_nom = cd_ref), param int[]', () => {
    const sql = buildVernSelectSql()
    expect(sql).toContain('taxonomie.taxref')
    expect(sql).toContain('nom_vern')
    expect(sql).toContain('cd_ref = ANY($1::int[])')
    expect(sql).toContain('cd_nom = cd_ref')
  })
})

describe('firstVernacular (normalisation nom_vern)', () => {
  it('prend le premier segment avant la virgule, trimmé', () => {
    expect(firstVernacular('Renard roux, Renard commun')).toBe('Renard roux')
    expect(firstVernacular('Oiseaux')).toBe('Oiseaux')
  })
  it('null / vide → null (repli sur le nom scientifique côté UI)', () => {
    expect(firstVernacular(null)).toBeNull()
    expect(firstVernacular('   ')).toBeNull()
  })
})

describe('buildCatalogueAncestrySql (inchangé MVP)', () => {
  it('interpole la colonne whitelistée + $1 positionnel + LIMIT 1', () => {
    expect(buildCatalogueAncestrySql('web.observatoire_especes_catalogue', 'cd_ref')).toContain(
      'WHERE cd_ref = $1',
    )
    expect(buildCatalogueAncestrySql('web.observatoire_especes_catalogue', 'cd_ref_famille')).toContain(
      'WHERE cd_ref_famille = $1',
    )
  })
})

describe('especeAncestryCandidates (inchangé MVP)', () => {
  it('ordonne soi → famille → ordre → classe → phylum → règne (numeric coercé)', () => {
    const c = especeAncestryCandidates(9999, 9999, CAT)
    expect(c.map((x) => x.cdRef)).toEqual([9999, 186623, 186538, 185961, 185694, 183716])
    expect(c[0]).toEqual({ cdRef: 9999, rang: 'espece', nom: 'Cyanistes caeruleus' })
    expect(c[1]).toEqual({ cdRef: 186623, rang: 'famille', nom: 'Paridae' })
  })

  it('insère l’espèce parente (repli infra-spécifique) quand cd_ref_sp diffère', () => {
    const c = especeAncestryCandidates(700001, 60585, CAT)
    expect(c[0].cdRef).toBe(700001)
    expect(c[1]).toEqual({ cdRef: 60585, rang: 'espece', nom: 'Cyanistes caeruleus' })
    expect(c[2].rang).toBe('famille')
  })

  it('sans ligne catalogue → seul soi-même', () => {
    expect(especeAncestryCandidates(9999, null, null)).toEqual([
      { cdRef: 9999, rang: 'espece', nom: null },
    ])
  })

  it('saute un rang supra non classé (cd_ref null)', () => {
    const partial = { ...CAT, cd_ref_ordre: null }
    const c = especeAncestryCandidates(9999, 9999, partial)
    expect(c.map((x) => x.rang)).toEqual(['espece', 'famille', 'classe', 'phylum', 'regne'])
  })
})

describe('supraAncestryCandidates (inchangé MVP)', () => {
  it('depuis une famille : soi puis ordre → classe → phylum → règne', () => {
    const c = supraAncestryCandidates('famille', 186623, CAT)
    expect(c.map((x) => x.rang)).toEqual(['famille', 'ordre', 'classe', 'phylum', 'regne'])
  })

  it('depuis un règne : soi seul', () => {
    expect(supraAncestryCandidates('regne', 183716, CAT)).toEqual([
      { cdRef: 183716, rang: 'regne', nom: 'Animalia' },
    ])
  })
})

describe('candidateCdRefs (inchangé MVP)', () => {
  it('dédup en préservant les cd_ref uniques', () => {
    expect(candidateCdRefs(especeAncestryCandidates(60585, 60585, CAT))).toEqual([
      60585, 186623, 186538, 185961, 185694, 183716,
    ])
  })
})

describe('resolveFaitsPayload (v2 : jusqu’à 5, propres puis groupe)', () => {
  const candidates = especeAncestryCandidates(9999, 9999, CAT)
  const vern = new Map<number, string | null>([
    [186623, 'Mésanges'],
    [185961, 'Oiseaux'],
    [183716, 'Animaux'],
  ])

  it('(a) 5 faits propres → 5 rendus, groupe NON atteint, tous herite=false', () => {
    const rows = [0, 1, 2, 3, 4].map((r) => fact(100 + r, 9999, r, `Propre ${r}`))
    // + un fait de groupe qui NE doit pas apparaître (plafond atteint par les propres)
    rows.push(fact(999, 186623, 0, 'Groupe'))
    const p = resolveFaitsPayload(9999, candidates, rows, vern)
    expect(p.faits).toHaveLength(5)
    expect(p.faits.every((f) => f.herite === false)).toBe(true)
    expect(p.faits.map((f) => f.titre)).toEqual(['Propre 0', 'Propre 1', 'Propre 2', 'Propre 3', 'Propre 4'])
    expect(p.faits.some((f) => f.titre === 'Groupe')).toBe(false)
  })

  it('(b) 2 propres + complétion par le groupe jusqu’à 5', () => {
    const rows = [
      fact(10, 9999, 0, 'Propre A'),
      fact(11, 9999, 1, 'Propre B'),
      fact(20, 186623, 0, 'Fam 0'),
      fact(21, 186623, 1, 'Fam 1'),
      fact(30, 185961, 0, 'Classe 0'),
    ]
    const p = resolveFaitsPayload(9999, candidates, rows, vern)
    expect(p.faits.map((f) => f.titre)).toEqual(['Propre A', 'Propre B', 'Fam 0', 'Fam 1', 'Classe 0'])
    expect(p.faits[0].herite).toBe(false)
    expect(p.faits[2].herite).toBe(true)
    expect(p.faits[2].served_cd_ref).toBe(186623)
    expect(p.faits[2].served_rang).toBe('famille')
    expect(p.faits[2].served_nom_vern).toBe('Mésanges')
  })

  it('(c) 0 propre → ≥1 fait de groupe (parité MVP)', () => {
    const p = resolveFaitsPayload(9999, candidates, [fact(50, 186623, 0, 'Fam only')], vern)
    expect(p.faits).toHaveLength(1)
    expect(p.faits[0].herite).toBe(true)
    expect(p.faits[0].served_cd_ref).toBe(186623)
    expect(p.faits[0].served_nom).toBe('Paridae')
    expect(p.faits[0].served_nom_vern).toBe('Mésanges')
  })

  it('(d) plafond STRICT à 5 même avec 8 candidats de faits', () => {
    const rows = Array.from({ length: 8 }, (_, i) => fact(200 + i, 9999, i, `F${i}`))
    const p = resolveFaitsPayload(9999, candidates, rows, vern)
    expect(p.faits).toHaveLength(MAX_FAITS)
    expect(MAX_FAITS).toBe(5)
  })

  it('(e) ordre : propres AVANT groupe, proche AVANT lointain', () => {
    const rows = [
      fact(1, 183716, 0, 'Règne'), // le plus lointain
      fact(2, 185961, 0, 'Classe'),
      fact(3, 186623, 0, 'Famille'),
      fact(4, 9999, 0, 'Propre'), // le plus proche
    ]
    const p = resolveFaitsPayload(9999, candidates, rows, vern)
    expect(p.faits.map((f) => f.titre)).toEqual(['Propre', 'Famille', 'Classe', 'Règne'])
  })

  it('(f) dédup par id : un même fait n’apparaît qu’une fois', () => {
    const dupe = fact(77, 9999, 0, 'Unique')
    const p = resolveFaitsPayload(9999, candidates, [dupe, dupe, { ...dupe, cd_ref: 186623 }], vern)
    expect(p.faits).toHaveLength(1)
    expect(p.faits[0].titre).toBe('Unique')
  })

  it('in-node : tri par fact_rank ASC même si l’ordre d’arrivée diffère', () => {
    const rows = [fact(2, 9999, 2, 'R2'), fact(0, 9999, 0, 'R0'), fact(1, 9999, 1, 'R1')]
    const p = resolveFaitsPayload(9999, candidates, rows, vern)
    expect(p.faits.map((f) => f.titre)).toEqual(['R0', 'R1', 'R2'])
  })

  it('served_nom_vern absent (vern non résolu) → null (UI repliera sur le scientifique)', () => {
    const p = resolveFaitsPayload(9999, candidates, [fact(50, 186623, 0, 'Fam')], new Map())
    expect(p.faits[0].served_nom_vern).toBeNull()
  })

  it('aucun fait dans toute l’ascendance → { faits: [] }', () => {
    expect(resolveFaitsPayload(9999, candidates, [fact(1, 111111, 0)], vern)).toEqual(EMPTY_FAITS)
  })

  it('aucune ligne du tout → { faits: [] }', () => {
    expect(resolveFaitsPayload(9999, candidates, [], vern)).toEqual(EMPTY_FAITS)
  })

  it('projette exactement les champs du fait servi (pas de fuite de cd_ref/id/fact_rank)', () => {
    const p = resolveFaitsPayload(9999, candidates, [fact(9, 9999, 0, 'Ti', 'Tx')], vern)
    expect(p.faits[0]).toEqual({
      titre: 'Ti',
      texte: 'Tx',
      source: 'wikipedia_fr',
      source_url: 'https://x',
      served_cd_ref: 9999,
      served_rang: 'espece',
      served_nom: 'Cyanistes caeruleus',
      served_nom_vern: null,
      herite: false,
    })
  })
})
