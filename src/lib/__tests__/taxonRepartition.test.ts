// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC6 — lib pure répartition GBIF (src/lib/taxonRepartition.ts, story 13-2).
 *
 * Fixtures GBIF (sans appel réseau réel) : parsing `species/match` (matchType
 * EXACT/FUZZY retenus, HIGHERRANK/NONE exclus), parsing facette `country`, build
 * du SQL d'upsert + select espèce + select agrégé taxon, dérivation `source`.
 */
import { describe, it, expect } from 'vitest'
import {
  GBIF_USER_AGENT,
  parseGbifMatch,
  parseCountryFacet,
  buildRepartitionSource,
  buildRepartitionSelectSql,
  buildRepartitionAggSql,
  buildUpsertSql,
  upsertParams,
  mapRepartitionRows,
  buildGbifMatchUrl,
  buildGbifOccurrenceUrl,
  gbifRegneIncoherent,
  EMPTY_REPARTITION,
  SOURCE_GBIF,
} from '../taxonRepartition'
import { GENERIC_PRODUCT_URL } from '../productIdentity'

describe('parseGbifMatch — exclusion HIGHERRANK/NONE (D2, spike 13-1)', () => {
  it('retient un match EXACT avec usageKey', () => {
    expect(parseGbifMatch({ usageKey: 1234, matchType: 'EXACT', confidence: 99 })).toEqual({
      usageKey: 1234,
      matchType: 'EXACT',
    })
  })

  it('retient un match FUZZY (flaggé en aval via source)', () => {
    expect(parseGbifMatch({ usageKey: 56, matchType: 'FUZZY' })).toEqual({
      usageKey: 56,
      matchType: 'FUZZY',
    })
  })

  it('exclut HIGHERRANK (usageKey d\'un parent → mauvaise granularité) → null', () => {
    expect(parseGbifMatch({ usageKey: 7, matchType: 'HIGHERRANK' })).toBeNull()
  })

  it('exclut NONE → null', () => {
    expect(parseGbifMatch({ matchType: 'NONE' })).toBeNull()
    expect(parseGbifMatch({ usageKey: 9, matchType: 'NONE' })).toBeNull()
  })

  it('exclut un EXACT sans usageKey valide → null', () => {
    expect(parseGbifMatch({ matchType: 'EXACT' })).toBeNull()
    expect(parseGbifMatch({ usageKey: 0, matchType: 'EXACT' })).toBeNull()
    expect(parseGbifMatch({ usageKey: -3, matchType: 'EXACT' })).toBeNull()
  })

  it('réponse null / vide → null (jamais de crash)', () => {
    expect(parseGbifMatch(null)).toBeNull()
    expect(parseGbifMatch(undefined)).toBeNull()
    expect(parseGbifMatch({})).toBeNull()
  })
})

describe('parseCountryFacet — facette country GBIF', () => {
  const occ = {
    facets: [
      {
        field: 'COUNTRY',
        counts: [
          { name: 'FR', count: 1200 },
          { name: 'BE', count: 80 },
          { name: 'DE', count: 350 },
        ],
      },
    ],
  }

  it('extrait {country_code, nb_occ} trié nb_occ DESC', () => {
    expect(parseCountryFacet(occ)).toEqual([
      { country_code: 'FR', nb_occ: 1200 },
      { country_code: 'DE', nb_occ: 350 },
      { country_code: 'BE', nb_occ: 80 },
    ])
  })

  it('trouve la facette même si le field est en minuscules (robustesse casse)', () => {
    const lower = { facets: [{ field: 'country', counts: [{ name: 'FR', count: 5 }] }] }
    expect(parseCountryFacet(lower)).toEqual([{ country_code: 'FR', nb_occ: 5 }])
  })

  it('ignore les pays sans code ou avec count ≤ 0 (impossibles à joindre)', () => {
    const noisy = {
      facets: [
        {
          field: 'COUNTRY',
          counts: [
            { name: 'FR', count: 10 },
            { name: '', count: 99 },
            { name: 'XX', count: 0 },
            { count: 50 },
          ],
        },
      ],
    }
    expect(parseCountryFacet(noisy)).toEqual([{ country_code: 'FR', nb_occ: 10 }])
  })

  it('aucune facette country / réponse vide → [] (jamais de crash)', () => {
    expect(parseCountryFacet({ facets: [{ field: 'YEAR', counts: [{ name: '2020', count: 3 }] }] })).toEqual([])
    expect(parseCountryFacet({ facets: [] })).toEqual([])
    expect(parseCountryFacet({})).toEqual([])
    expect(parseCountryFacet(null)).toEqual([])
  })
})

describe('buildRepartitionSource — flag FUZZY (D5)', () => {
  it('EXACT → gbif', () => {
    expect(buildRepartitionSource('EXACT')).toBe('gbif')
    expect(buildRepartitionSource('EXACT')).toBe(SOURCE_GBIF)
  })
  it('FUZZY → gbif:fuzzy', () => {
    expect(buildRepartitionSource('FUZZY')).toBe('gbif:fuzzy')
  })
})

describe('buildRepartitionSelectSql — serving espèce', () => {
  it('paramètre cd_ref $1, table interpolée (vm), tri nb_occ DESC', () => {
    const sql = buildRepartitionSelectSql('web.taxon_repartition')
    expect(sql).toContain('FROM web.taxon_repartition')
    expect(sql).toContain('WHERE cd_ref = $1')
    expect(sql).toContain('ORDER BY nb_occ DESC')
  })
})

describe('buildRepartitionAggSql — serving taxon supra agrégé (D4/D6)', () => {
  it('agrège SUM par country_code en filtrant cd_ref_{rang} = $1, JOIN sur cd_ref', () => {
    const sql = buildRepartitionAggSql(
      'web.observatoire_especes_catalogue',
      'web.taxon_repartition',
      'famille'
    )
    expect(sql).toContain('FROM web.observatoire_especes_catalogue c')
    expect(sql).toContain('JOIN web.taxon_repartition r ON r.cd_ref = c.cd_ref')
    expect(sql).toContain('WHERE c.cd_ref_famille = $1')
    expect(sql).toContain('SUM(r.nb_occ)::int')
    expect(sql).toContain('GROUP BY r.country_code')
    expect(sql).toContain('ORDER BY nb_occ DESC')
  })

  it('whiteliste la colonne par rang (regne → cd_ref_regne)', () => {
    const sql = buildRepartitionAggSql('cat', 'rep', 'regne')
    expect(sql).toContain('WHERE c.cd_ref_regne = $1')
  })
})

describe('buildUpsertSql / upsertParams — idempotent', () => {
  it('INSERT … ON CONFLICT (cd_ref, country_code) DO UPDATE, params $1..$4', () => {
    const sql = buildUpsertSql('web.taxon_repartition')
    expect(sql).toContain('INSERT INTO web.taxon_repartition')
    expect(sql).toContain('ON CONFLICT (cd_ref, country_code) DO UPDATE')
    expect(sql).toContain('nb_occ       = EXCLUDED.nb_occ')
    expect(sql).toContain('derniere_maj = now()')
  })

  it('aplati cd_ref, country_code, nb_occ, source dans l\'ordre positionnel', () => {
    expect(
      upsertParams({ cdRef: 60585, countryCode: 'FR', nbOcc: 1200, source: 'gbif' })
    ).toEqual([60585, 'FR', 1200, 'gbif'])
  })
})

describe('mapRepartitionRows — mapping payload', () => {
  it('convertit nb_occ (string pg) en number + nb_pays = nb de pays', () => {
    expect(
      mapRepartitionRows([
        { country_code: 'FR', nb_occ: '1200' },
        { country_code: 'DE', nb_occ: 350 },
      ])
    ).toEqual({
      pays: [
        { country_code: 'FR', nb_occ: 1200 },
        { country_code: 'DE', nb_occ: 350 },
      ],
      nb_pays: 2,
    })
  })

  it('liste vide → { pays: [], nb_pays: 0 } (= EMPTY_REPARTITION)', () => {
    expect(mapRepartitionRows([])).toEqual(EMPTY_REPARTITION)
  })
})

describe('AC5 (18-25) — verrou agrégation répartition supra (JOIN catalogue↔répartition)', () => {
  // Modèle : un taxon supra `famille` agrège 3 espèces filles. Le SUM(nb_occ) par
  // pays est calculé par Postgres via le GROUP BY de `buildRepartitionAggSql` ; on
  // verrouille ici (a) la forme du SQL qui GARANTIT ce JOIN+GROUP+SUM, et (b) la
  // sémantique de cumul par pays (3 filles → somme), pour empêcher une régression
  // silencieuse du JOIN catalogue↔répartition (la carte supra s'éteindrait sans bruit).

  it('(a) le SQL JOINt catalogue↔répartition sur cd_ref et SUM par pays filtré cd_ref_{rang}=$1', () => {
    const sql = buildRepartitionAggSql(
      'web.observatoire_especes_catalogue',
      'web.taxon_repartition',
      'famille'
    )
    // JOIN catalogue (filles) ↔ répartition sur la clé cd_ref — le cœur du verrou.
    expect(sql).toContain('JOIN web.taxon_repartition r ON r.cd_ref = c.cd_ref')
    // périmètre = descendance du taxon supra (colonne whitelistée), cd_ref en $1.
    expect(sql).toContain('WHERE c.cd_ref_famille = $1')
    // cumul par pays.
    expect(sql).toContain('SUM(r.nb_occ)::int')
    expect(sql).toContain('GROUP BY r.country_code')
    expect(sql).toContain('ORDER BY nb_occ DESC')
  })

  it('(b) cumul par pays des 3 filles → mapRepartitionRows reflète le SUM agrégé, ordre nb_occ DESC', () => {
    // Lignes brutes par espèce fille (ce que la table contient avant agrégation).
    const fillesRows = [
      { cd_ref: 1001, country_code: 'FR', nb_occ: 1200 },
      { cd_ref: 1001, country_code: 'DE', nb_occ: 100 },
      { cd_ref: 1002, country_code: 'FR', nb_occ: 800 },
      { cd_ref: 1002, country_code: 'BE', nb_occ: 50 },
      { cd_ref: 1003, country_code: 'FR', nb_occ: 200 },
      { cd_ref: 1003, country_code: 'DE', nb_occ: 250 },
    ]
    // Référence de ce que le GROUP BY/SUM de buildRepartitionAggSql renvoie (pg → string).
    const agg = new Map<string, number>()
    for (const r of fillesRows) agg.set(r.country_code, (agg.get(r.country_code) ?? 0) + r.nb_occ)
    const aggregatedRows = [...agg.entries()]
      .map(([country_code, nb_occ]) => ({ country_code, nb_occ: String(nb_occ) }))
      .sort((a, b) => Number(b.nb_occ) - Number(a.nb_occ))

    expect(mapRepartitionRows(aggregatedRows)).toEqual({
      pays: [
        { country_code: 'FR', nb_occ: 2200 }, // 1200 + 800 + 200
        { country_code: 'DE', nb_occ: 350 }, // 100 + 250
        { country_code: 'BE', nb_occ: 50 },
      ],
      nb_pays: 3,
    })
  })
})

describe('URLs GBIF', () => {
  it('species/match encode le nom', () => {
    expect(buildGbifMatchUrl('Bufo bufo')).toBe(
      'https://api.gbif.org/v1/species/match?name=Bufo%20bufo'
    )
  })
  it('occurrence/search facette country (limit=0, facetLimit=300)', () => {
    expect(buildGbifOccurrenceUrl(2431885)).toBe(
      'https://api.gbif.org/v1/occurrence/search?taxonKey=2431885&limit=0&facet=country&facetLimit=300'
    )
  })
})

// ─── Story backlog-instances-gbif-6 (A6), AC5 / D-A6-9 : le règne voyage et se contrôle ───
// Précédent du 2026-09-24 (26173971) : un homonyme inter-règnes a fait d'un serpent un
// coléoptère dans le pont d'import. Ici, le même accident produirait la carte monde d'un
// autre organisme, sans un message.
describe('buildGbifMatchUrl — indice de règne (kingdom=)', () => {
  it('règne connu → &kingdom= encodé', () => {
    expect(buildGbifMatchUrl('Bufo bufo', 'Animalia')).toBe(
      'https://api.gbif.org/v1/species/match?name=Bufo%20bufo&kingdom=Animalia'
    )
  })
  it('règne null, vide ou absent → URL inchangée', () => {
    const nu = 'https://api.gbif.org/v1/species/match?name=Bufo%20bufo'
    expect(buildGbifMatchUrl('Bufo bufo', null)).toBe(nu)
    expect(buildGbifMatchUrl('Bufo bufo', '  ')).toBe(nu)
    expect(buildGbifMatchUrl('Bufo bufo')).toBe(nu)
  })
})

describe('gbifRegneIncoherent / parseGbifMatch(json, regne) — rejet d\'un règne différent', () => {
  const ok = { usageKey: 42, matchType: 'EXACT' }

  it('règne égal → accepté', () => {
    expect(gbifRegneIncoherent({ ...ok, kingdom: 'Plantae' }, 'Plantae')).toBe(false)
    expect(parseGbifMatch({ ...ok, kingdom: 'Plantae' }, 'Plantae')).toEqual({ usageKey: 42, matchType: 'EXACT' })
  })

  it('règne différent → incohérent ET rejeté (jamais un appariement accepté)', () => {
    expect(gbifRegneIncoherent({ ...ok, kingdom: 'Animalia' }, 'Plantae')).toBe(true)
    expect(parseGbifMatch({ ...ok, kingdom: 'Animalia' }, 'Plantae')).toBeNull()
  })

  it('comparaison exacte : un nom de règne qui diffère par la casse tombe en saut compté', () => {
    // D-A6-9 : si un nom de règne TaxRef diffère de GBIF, le rejet doit tomber en SAUT
    // COMPTÉ, jamais en appariement accepté. On ne normalise donc rien.
    expect(gbifRegneIncoherent({ ...ok, kingdom: 'plantae' }, 'Plantae')).toBe(true)
  })

  it('kingdom absent de la réponse → pas de contrôle possible, accepté', () => {
    expect(gbifRegneIncoherent(ok, 'Plantae')).toBe(false)
    expect(parseGbifMatch(ok, 'Plantae')).toEqual({ usageKey: 42, matchType: 'EXACT' })
  })

  it('règne absent du catalogue → pas de contrôle, accepté', () => {
    expect(gbifRegneIncoherent({ ...ok, kingdom: 'Fungi' }, null)).toBe(false)
    expect(parseGbifMatch({ ...ok, kingdom: 'Fungi' }, undefined)).toEqual({ usageKey: 42, matchType: 'EXACT' })
  })

  it('réponse nulle → pas incohérente (le saut « non trouvé » est compté ailleurs)', () => {
    expect(gbifRegneIncoherent(null, 'Plantae')).toBe(false)
  })

  it('un rejet de règne ne masque pas les autres exclusions (HIGHERRANK reste exclu)', () => {
    expect(parseGbifMatch({ usageKey: 7, matchType: 'HIGHERRANK', kingdom: 'Plantae' }, 'Plantae')).toBeNull()
  })
})

describe('GBIF_USER_AGENT (contact du produit)', () => {
  it('annonce à GBIF le contact joignable du produit, aucun autre domaine', () => {
    expect(GBIF_USER_AGENT).toContain(GENERIC_PRODUCT_URL)
    expect(GBIF_USER_AGENT.replace(GENERIC_PRODUCT_URL, '')).not.toMatch(/https?:\/\/|[a-z0-9-]+\.[a-z]{2,}/i)
  })
})
