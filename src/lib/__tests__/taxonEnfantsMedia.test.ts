// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests lib pure — galerie « espèces filles » d'un taxon supra (stories 18-23 + 18-48).
 *
 * Vérifie le SQL paramétré : round-robin stratifié (CTE `eligibles` filtré aux
 * espèces ILLUSTRÉES + `ROW_NUMBER OVER (PARTITION BY taxoSubgroupCol)`, AC1/AC2),
 * fallback rang famille (`PARTITION BY nom_valide` ⇒ tri popularité pur, AC4), pick
 * photo seedé dans le `JOIN LATERAL` (`COUNT(*) OVER ()` POST-filtre licence + modulo
 * `(($2 + cd_ref) % n_photos)`, AC5/AC6), clause licence IDENTIQUE dans EXISTS et
 * LATERAL (AC2/AC6), COUNT séparé (inchangé) et mapping de lignes (forme inchangée,
 * AC10). Aucun `pg`/`fetch`/`process.env`.
 *
 * Le helper construit du SQL : les ACs comportementales (interclassement A#1,B#1,C#1 ;
 * arithmétique du pick) sont vérifiées par (a) assertions de structure SQL exactes —
 * le contrat réel d'un builder pur — et (b) un modèle de référence local qui rejoue la
 * sémantique des window functions sur fixtures, exécutable et documentaire. La preuve
 * d'exécution réelle (Métrique A) est l'audit rejouable par instance (DB requise).
 */
import { describe, it, expect } from 'vitest'
import {
  buildEnfantsMediaSql,
  buildEnfantsCountSql,
  mapEnfantsMediaRows,
  ENFANTS_MEDIA_LIMIT,
  EMPTY_ENFANTS_MEDIA,
  type EnfantMediaRow,
} from '../taxonEnfantsMedia'
import { taxoSubgroupCol } from '../taxonRang'

describe('buildEnfantsMediaSql — round-robin stratifié (AC1/AC2)', () => {
  it('CTE eligibles : ROW_NUMBER OVER (PARTITION BY taxoSubgroupCol) + EXISTS illustrées', () => {
    const sql = buildEnfantsMediaSql('cat', 'med', 'phylum', true)
    // périmètre catalogue par colonne cd_ref_{rang} whitelistée, $1 positionnel
    expect(sql).toContain('WHERE c.cd_ref_phylum = $1')
    // stratification sur le sous-niveau immédiat (phylum→classe)
    expect(sql).toContain(`PARTITION BY c.${taxoSubgroupCol('phylum')}`)
    expect(sql).toContain('ROW_NUMBER() OVER')
    expect(sql).toContain('AS rn_groupe')
    // stratification sur les espèces ILLUSTRÉES uniquement (AC2)
    expect(sql).toContain('AND EXISTS (')
    expect(sql).toContain('WITH eligibles AS')
    // tri externe par strate puis popularité (interclassement round-robin)
    expect(sql).toContain('ORDER BY e.rn_groupe ASC, e.nb_obs DESC, e.cd_ref ASC')
    expect(sql).toContain('LIMIT $3')
    // Série `backlog-noms-fr` (D-N4) : `nom_vern` brut et `nom_valide` servis SÉPARÉS ; le
    // carrousel nomme l'espèce au rendu, le SQL ne choisit plus entre les deux.
    expect(sql).toContain("NULLIF(c.nom_vern, '')")
    expect(sql).not.toContain('COALESCE(NULLIF(c.nom_vern')
    expect(sql).toContain('c.nom_valide,')
    expect(sql).toContain('cat')
    expect(sql).toContain('med')
  })

  it('utilise taxoSubgroupCol (réutilisé, AUCUN sousRangCol) pour chaque rang', () => {
    expect(buildEnfantsMediaSql('cat', 'med', 'regne', true)).toContain('PARTITION BY c.phylum')
    expect(buildEnfantsMediaSql('cat', 'med', 'phylum', true)).toContain('PARTITION BY c.classe')
    expect(buildEnfantsMediaSql('cat', 'med', 'classe', true)).toContain('PARTITION BY c.ordre')
    expect(buildEnfantsMediaSql('cat', 'med', 'ordre', true)).toContain('PARTITION BY c.famille')
  })

  it('résout la bonne colonne cd_ref_{rang} de périmètre pour chaque rang', () => {
    expect(buildEnfantsMediaSql('cat', 'med', 'ordre', true)).toContain('WHERE c.cd_ref_ordre = $1')
    expect(buildEnfantsMediaSql('cat', 'med', 'classe', true)).toContain('WHERE c.cd_ref_classe = $1')
  })
})

describe('buildEnfantsMediaSql — fallback rang famille (AC4)', () => {
  it("famille ⇒ PARTITION BY nom_valide ⇒ rn_groupe=1 partout ⇒ tri popularité pur", () => {
    const sql = buildEnfantsMediaSql('cat', 'med', 'famille', true)
    expect(taxoSubgroupCol('famille')).toBe('nom_valide')
    expect(sql).toContain('PARTITION BY c.nom_valide')
    // l'ORDER BY final reste rn_groupe→nb_obs→cd_ref : avec rn_groupe=1 partout, il
    // dégénère en nb_obs DESC, cd_ref ASC = l'ancien comportement (régression-zéro).
    expect(sql).toContain('ORDER BY e.rn_groupe ASC, e.nb_obs DESC, e.cd_ref ASC')
  })
})

describe('buildEnfantsMediaSql — pick photo seedé dans le LATERAL (AC5/AC6)', () => {
  it('sous-select : idx = ROW_NUMBER(ORDER BY rang)-1, n_photos = COUNT(*) OVER (), modulo seedé', () => {
    const sql = buildEnfantsMediaSql('cat', 'med', 'classe', true)
    expect(sql).toContain('JOIN LATERAL')
    // tie-break déterministe `tm.url ASC` (clé de conflit du seed) → pick stable entre runs
    expect(sql).toContain('ROW_NUMBER() OVER (ORDER BY tm.rang ASC, tm.url ASC) - 1 AS idx')
    expect(sql).toContain('COUNT(*)     OVER ()')
    expect(sql).toContain('AS n_photos')
    // pick = (seedBase($2) + cd_ref) % n_photos
    expect(sql).toContain('WHERE p.idx = (($2 + e.cd_ref) % p.n_photos)')
    // plus de LIMIT 1 dans le LATERAL (remplacé par le pick déterministe)
    expect(sql).not.toContain('LIMIT 1')
  })

  it('AC6 : COUNT(*) OVER () est calculé DANS le sous-select déjà filtré licence (post-filtre)', () => {
    const sql = buildEnfantsMediaSql('cat', 'med', 'classe', false)
    // le COUNT vit dans le même bloc que la clause licence du LATERAL → après filtrage
    const posLicenceLateral = sql.lastIndexOf('lower(tm.license) IN')
    const posCount = sql.indexOf('COUNT(*)     OVER ()')
    const posModulo = sql.indexOf('% p.n_photos')
    expect(posCount).toBeGreaterThan(-1)
    expect(posLicenceLateral).toBeGreaterThan(-1)
    // COUNT déclaré avant la clause WHERE licence du même sous-select, modulo après.
    expect(posCount).toBeLessThan(posLicenceLateral)
    expect(posLicenceLateral).toBeLessThan(posModulo)
  })
})

describe('buildEnfantsMediaSql — clause licence EXISTS == LATERAL (AC2/AC6)', () => {
  it('ncAllowed=true → AUCUNE clause licence (ni EXISTS ni LATERAL)', () => {
    const sql = buildEnfantsMediaSql('cat', 'med', 'famille', true)
    expect(sql).not.toContain('lower(tm.license) IN')
    expect(sql).not.toContain("'cc0'")
  })

  it('ncAllowed=false → clause licence commerciale IDENTIQUE dans EXISTS ET dans le LATERAL', () => {
    const sql = buildEnfantsMediaSql('cat', 'med', 'famille', false)
    expect(sql).toContain("'cc0'")
    expect(sql).toContain("'cc-by'")
    expect(sql).toContain("'cc-by-sa'")
    // exactement DEUX occurrences (EXISTS du CTE + sous-select du LATERAL), même fragment
    const occurrences = sql.split('lower(tm.license) IN').length - 1
    expect(occurrences).toBe(2)
  })
})

describe('buildEnfantsCountSql — COUNT(DISTINCT cd_ref_sp) (ADR-20-04, story backlog-cd-ref-sp-comptage-especes)', () => {
  it('déduplique les espèces filles sur cd_ref_sp, même périmètre, 1 param positionnel', () => {
    const sql = buildEnfantsCountSql('cat', 'ordre')
    // Compte d'ESPÈCES distinctes (SSES + espèce parente = 1), pas de lignes.
    expect(sql).toContain('COUNT(DISTINCT c.cd_ref_sp)::int')
    expect(sql).not.toContain('COUNT(*)')
    expect(sql).toContain('WHERE c.cd_ref_ordre = $1')
    expect(sql).toContain('cat')
    expect(sql).not.toContain('$2')
  })
})

// ── Modèle de référence local : rejoue la sémantique des window functions du SQL ──
// Documente et verrouille les ACs comportementales (interclassement + pick) sans DB.

interface FixtureRow {
  cd_ref: number
  sub: string // valeur du sous-niveau de stratification (classe, ordre, …)
  nb_obs: number
}

/** Modèle de `ROW_NUMBER() OVER (PARTITION BY sub ORDER BY nb_obs DESC, cd_ref ASC)` puis tri externe. */
function roundRobin(rows: FixtureRow[], limit: number): FixtureRow[] {
  const parStrate = new Map<string, FixtureRow[]>()
  for (const r of [...rows].sort((a, b) => b.nb_obs - a.nb_obs || a.cd_ref - b.cd_ref)) {
    const liste = parStrate.get(r.sub) ?? []
    liste.push(r)
    parStrate.set(r.sub, liste)
  }
  const avecRn = rows
    .map((r) => ({ r, rn: parStrate.get(r.sub)!.indexOf(r) + 1 }))
    .sort((a, b) => a.rn - b.rn || b.r.nb_obs - a.r.nb_obs || a.r.cd_ref - b.r.cd_ref)
  return avecRn.slice(0, limit).map((x) => x.r)
}

/** Modèle du pick photo : `idx = (seedBase + cd_ref) % n_photos`. */
function pickIdx(seedBase: number, cdRef: number, nPhotos: number): number {
  return (seedBase + cdRef) % nPhotos
}

describe('AC3 — interclassement round-robin (modèle de référence sur fixtures)', () => {
  it('3 classes déséquilibrées (Aves dominant) ⇒ A#1,B#1,C#1,A#2,… PAS A,A,A,B', () => {
    const fixture: FixtureRow[] = [
      { cd_ref: 1, sub: 'Aves', nb_obs: 1000 },
      { cd_ref: 2, sub: 'Aves', nb_obs: 900 },
      { cd_ref: 3, sub: 'Aves', nb_obs: 800 },
      { cd_ref: 4, sub: 'Mammalia', nb_obs: 50 },
      { cd_ref: 5, sub: 'Amphibia', nb_obs: 10 },
    ]
    const ordre = roundRobin(fixture, 10).map((r) => r.sub)
    // les 3 premières slides couvrent 3 strates distinctes (pas 3× Aves)
    expect(new Set(ordre.slice(0, 3)).size).toBe(3)
    expect(ordre.slice(0, 3)).toEqual(['Aves', 'Mammalia', 'Amphibia'])
    // Aves#2 n'arrive qu'après le tour complet
    expect(ordre[3]).toBe('Aves')
  })

  it('≥ 6 strates Cordés : 10 slides couvrent ≥ 6 classes distinctes (AC3)', () => {
    const classes = ['Aves', 'Mammalia', 'Amphibia', 'Actinopterygii', 'Petromyzonti', 'Elasmobranchii']
    // Aves très dominante (8 espèces), les 5 autres 1 espèce chacune
    const fixture: FixtureRow[] = [
      ...Array.from({ length: 8 }, (_, i) => ({ cd_ref: i + 1, sub: 'Aves', nb_obs: 1000 - i })),
      ...classes.slice(1).map((sub, i) => ({ cd_ref: 100 + i, sub, nb_obs: 100 - i })),
    ]
    const strates = new Set(roundRobin(fixture, 10).map((r) => r.sub))
    expect(strates.size).toBeGreaterThanOrEqual(6)
  })

  it('AC4 famille — une strate par espèce (sub=nom_valide unique) ⇒ tri popularité pur', () => {
    // chaque espèce dans sa propre partition ⇒ rn=1 partout ⇒ ordre = nb_obs DESC
    const fixture: FixtureRow[] = [
      { cd_ref: 1, sub: 'Falco tinnunculus', nb_obs: 50 },
      { cd_ref: 2, sub: 'Falco peregrinus', nb_obs: 200 },
      { cd_ref: 3, sub: 'Falco subbuteo', nb_obs: 120 },
    ]
    const ordre = roundRobin(fixture, 10).map((r) => r.cd_ref)
    expect(ordre).toEqual([2, 3, 1]) // nb_obs DESC pur
  })
})

describe('AC5/AC6 — arithmétique du pick photo (modèle de référence)', () => {
  it('idx 0 : 3 photos, seedBase 0, cd_ref 0', () => {
    expect(pickIdx(0, 0, 3)).toBe(0)
  })
  it('idx 1 : 3 photos, seedBase 1, cd_ref 0', () => {
    expect(pickIdx(1, 0, 3)).toBe(1)
  })
  it('modulo : 3 photos, seedBase 4, cd_ref 0 ⇒ idx 1 (4 % 3)', () => {
    expect(pickIdx(4, 0, 3)).toBe(1)
  })
  it('cd_ref combiné : 3 photos, seedBase 0, cd_ref 2 ⇒ idx 2', () => {
    expect(pickIdx(0, 2, 3)).toBe(2)
  })
  it('cd_ref + seed : 3 photos, seedBase 1, cd_ref 2 ⇒ idx 0 ((1+2) % 3)', () => {
    expect(pickIdx(1, 2, 3)).toBe(0)
  })
  it('1 photo : idx 0 toujours', () => {
    expect(pickIdx(999, 7, 1)).toBe(0)
  })
})

describe('mapEnfantsMediaRows (forme inchangée — AC10)', () => {
  const rows: EnfantMediaRow[] = [
    {
      cd_ref: 60585,
      nom: 'Renard roux',
      nom_valide: 'Vulpes vulpes',
      nb_obs: 1234,
      url: 'a/medium.jpg',
      license: 'cc-by',
      attribution: '(c) A',
      author: 'A',
      source_url: 'https://www.inaturalist.org/photos/1',
    },
    {
      cd_ref: 60981,
      nom: 'Blaireau européen',
      nom_valide: 'Meles meles',
      nb_obs: '789', // pg peut renvoyer un string pour un int
      url: 'b/medium.jpg',
      license: 'cc0',
      attribution: null,
      author: null,
      source_url: null,
    },
  ]

  it('reconstitue le contrat exact (photo imbriquée, nb_obs number) + nbEspecesTotal', () => {
    const payload = mapEnfantsMediaRows(rows, 42)
    expect(payload.nbEspecesTotal).toBe(42)
    expect(payload.especes).toHaveLength(2)
    expect(payload.especes[0]).toEqual({
      cd_ref: 60585,
      nom: 'Renard roux',
      nom_valide: 'Vulpes vulpes',
      nb_obs: 1234,
      photo: {
        url: 'a/medium.jpg',
        license: 'cc-by',
        attribution: '(c) A',
        author: 'A',
        source_url: 'https://www.inaturalist.org/photos/1',
      },
    })
    expect(payload.especes[1].nb_obs).toBe(789)
    expect(typeof payload.especes[1].nb_obs).toBe('number')
  })

  it('0 ligne photo mais nbEspecesTotal > 0 (espèces sans photo exclues du LATERAL)', () => {
    expect(mapEnfantsMediaRows([], 17)).toEqual({ especes: [], nbEspecesTotal: 17 })
  })

  it('EMPTY_ENFANTS_MEDIA et ENFANTS_MEDIA_LIMIT exportés', () => {
    expect(EMPTY_ENFANTS_MEDIA).toEqual({ especes: [], nbEspecesTotal: 0 })
    expect(ENFANTS_MEDIA_LIMIT).toBe(10)
  })
})
