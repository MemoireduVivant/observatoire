// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC6 — helpers purs du référentiel de descriptions (prep-postepic10-11).
 *
 * Couvre le contrat de données SANS appel réseau (fixtures Wikidata/Wikipédia) :
 * construction SPARQL, parsing des bindings, mapping de l'intro complète (API Action
 * `prop=extracts`, story prep-postepic10-14), split paragraphes, SQL de serving +
 * d'upsert. La logique réseau/DB (scripts/ingest_taxon_descriptions.ts)
 * n'orchestre que ces fonctions — la valider ici verrouille le seed (T6 opéré
 * séparément sous VPN).
 */
import { describe, it, expect } from 'vitest'
import {
  WIKIDATA_USER_AGENT,
  buildDescriptionSelectSql,
  mapDescriptionRow,
  splitDescriptionParagraphs,
  EMPTY_DESCRIPTION,
  chunk,
  escapeSparqlString,
  buildSparqlSpeciesQuery,
  buildSparqlSupraQuery,
  qidFromEntityUri,
  titleFromSitelink,
  buildWikipediaExtractUrl,
  parseSparqlSpeciesBindings,
  parseSparqlSupraBindings,
  mapWikipediaExtract,
  buildUpsertSql,
  upsertParams,
  isValidGeoLabel,
  buildGeoUpsertSql,
  geoUpsertParams,
  lookupGeoMa,
  normalizeGeoLabel,
  formatGeoDate,
  SOURCE_MANUAL,
  type DescriptionUpsert,
  delaiRepriseSparql,
  SPARQL_REPRISES_MAX,
  SPARQL_RETRY_AFTER_MAX_MS,
} from '../taxonDescriptions'
import { GENERIC_PRODUCT_URL } from '../productIdentity'
import {
  GEO_TIMESCALE,
  GEO_TIMESCALE_VERSION,
  GEO_UNIT_COUNT,
  type GeoRank,
} from '../../../scripts/data/geo_timescale'

describe('serving — buildDescriptionSelectSql + mapDescriptionRow', () => {
  it('SQL paramétré : cd_ref $1 + rang $2, table interpolée, pas de valeur en dur', () => {
    const sql = buildDescriptionSelectSql('web.taxon_descriptions')
    expect(sql).toContain('FROM web.taxon_descriptions')
    expect(sql).toContain('WHERE cd_ref = $1 AND rang = $2')
    expect(sql).toContain('LIMIT 1')
  })

  it('mapDescriptionRow : numeric date_geo_ma / date_geo_ma_end (string pg) → number', () => {
    const payload = mapDescriptionRow({
      description: 'Le lion est un félin.',
      source: 'wikipedia_fr',
      source_url: 'https://fr.wikipedia.org/wiki/Lion',
      nom_scientifique: 'Panthera leo',
      wikidata_qid: 'Q140',
      date_geo_ma: '66',
      date_geo_ma_end: '0',
      date_geo_label: 'Crétacé',
    })
    expect(payload.date_geo_ma).toBe(66)
    expect(payload.date_geo_ma_end).toBe(0)
    expect(payload.description).toBe('Le lion est un félin.')
    expect(payload.wikidata_qid).toBe('Q140')
  })

  it('mapDescriptionRow : date_geo_ma / date_geo_ma_end null restent null', () => {
    const payload = mapDescriptionRow({
      description: 'x', source: 's', source_url: null,
      nom_scientifique: null, wikidata_qid: null,
      date_geo_ma: null, date_geo_ma_end: null, date_geo_label: null,
    })
    expect(payload.date_geo_ma).toBeNull()
    expect(payload.date_geo_ma_end).toBeNull()
  })

  it('EMPTY_DESCRIPTION = { description: null }', () => {
    expect(EMPTY_DESCRIPTION).toEqual({ description: null })
  })
})

describe('utilitaires de lots / échappement', () => {
  it('chunk découpe en lots de taille donnée', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(chunk([], 3)).toEqual([])
  })

  it('chunk rejette une taille <= 0', () => {
    expect(() => chunk([1], 0)).toThrow()
  })

  it('escapeSparqlString échappe guillemets et antislashs', () => {
    expect(escapeSparqlString('a"b\\c')).toBe('a\\"b\\\\c')
  })
})

describe('SPARQL — construction des requêtes', () => {
  it('passe espèces : VALUES typés string + jointure P3186 + OPTIONAL frwiki', () => {
    const q = buildSparqlSpeciesQuery([60585, 60630])
    expect(q).toContain('VALUES ?taxrefid { "60585" "60630" }')
    expect(q).toContain('wdt:P3186')
    expect(q).toContain('<https://fr.wikipedia.org/>')
  })

  it('passe supra : VALUES noms échappés + jointure P225 + P523 (date géo)', () => {
    const q = buildSparqlSupraQuery(['Paridae', 'Felidae'])
    expect(q).toContain('VALUES ?name { "Paridae" "Felidae" }')
    expect(q).toContain('wdt:P225')
    expect(q).toContain('wdt:P523')
    expect(q).toContain('FILTER(LANG(?geoLabel) = "fr")')
  })
})

describe('SPARQL — extraction d\'identifiants', () => {
  it('qidFromEntityUri extrait le Q-id', () => {
    expect(qidFromEntityUri('http://www.wikidata.org/entity/Q140')).toBe('Q140')
    expect(qidFromEntityUri(null)).toBeNull()
    expect(qidFromEntityUri('http://example.org/foo')).toBeNull()
  })

  it('titleFromSitelink décode et remplace les underscores', () => {
    expect(titleFromSitelink('https://fr.wikipedia.org/wiki/Panthera_leo')).toBe('Panthera leo')
    expect(titleFromSitelink('https://fr.wikipedia.org/wiki/M%C3%A9sange')).toBe('Mésange')
    expect(titleFromSitelink(null)).toBeNull()
    expect(titleFromSitelink('https://fr.wikipedia.org/')).toBeNull()
  })

  it('buildWikipediaExtractUrl : API Action avec extracts/exintro/explaintext + titre encodé', () => {
    const url = buildWikipediaExtractUrl('Panthera leo')
    expect(url.startsWith('https://fr.wikipedia.org/w/api.php?')).toBe(true)
    expect(url).toContain('action=query')
    expect(url).toContain('exintro=1')
    expect(url).toContain('explaintext=1')
    expect(url).toContain('redirects=1')
    // prop=extracts|pageprops|info (séparateurs encodés) + titre URL-encodé.
    expect(url).toContain('prop=extracts%7Cpageprops%7Cinfo')
    expect(url).toContain('titles=Panthera+leo')
  })
})

describe('SPARQL — parsing des bindings (fixtures)', () => {
  it('parseSparqlSpeciesBindings : extrait cd_ref/qid/titre, ignore taxrefid invalide', () => {
    const fixture = {
      results: {
        bindings: [
          {
            taxrefid: { type: 'literal', value: '60585' },
            item: { type: 'uri', value: 'http://www.wikidata.org/entity/Q140' },
            article: { type: 'uri', value: 'https://fr.wikipedia.org/wiki/Lion' },
          },
          {
            taxrefid: { type: 'literal', value: '60630' },
            item: { type: 'uri', value: 'http://www.wikidata.org/entity/Q25441' },
            // pas d'article frwiki
          },
          {
            taxrefid: { type: 'literal', value: 'not-a-number' },
            item: { type: 'uri', value: 'http://www.wikidata.org/entity/Q1' },
          },
        ],
      },
    }
    const hits = parseSparqlSpeciesBindings(fixture)
    expect(hits).toHaveLength(2)
    const lion = hits.find((h) => h.cdRef === 60585)!
    expect(lion.qid).toBe('Q140')
    expect(lion.frTitle).toBe('Lion')
    const sansArticle = hits.find((h) => h.cdRef === 60630)!
    expect(sansArticle.frTitle).toBeNull()
  })

  it('parseSparqlSpeciesBindings : dédup par cd_ref en préférant la ligne avec article', () => {
    const fixture = {
      results: {
        bindings: [
          { taxrefid: { type: 'literal', value: '60585' }, item: { type: 'uri', value: 'http://www.wikidata.org/entity/Q140' } },
          { taxrefid: { type: 'literal', value: '60585' }, item: { type: 'uri', value: 'http://www.wikidata.org/entity/Q140' }, article: { type: 'uri', value: 'https://fr.wikipedia.org/wiki/Lion' } },
        ],
      },
    }
    const hits = parseSparqlSpeciesBindings(fixture)
    expect(hits).toHaveLength(1)
    expect(hits[0].frTitle).toBe('Lion')
  })

  it('parseSparqlSupraBindings : extrait nom/qid/titre + libellé date géo', () => {
    const fixture = {
      results: {
        bindings: [
          {
            name: { type: 'literal', value: 'Felidae' },
            item: { type: 'uri', value: 'http://www.wikidata.org/entity/Q25265' },
            article: { type: 'uri', value: 'https://fr.wikipedia.org/wiki/Felidae' },
            geo: { type: 'uri', value: 'http://www.wikidata.org/entity/Q83353' },
            geoLabel: { type: 'literal', value: 'Éocène', 'xml:lang': 'fr' },
          },
        ],
      },
    }
    const hits = parseSparqlSupraBindings(fixture)
    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({
      nomScientifique: 'Felidae',
      qid: 'Q25265',
      frTitle: 'Felidae',
      dateGeoLabel: 'Éocène',
    })
  })

  it('parsers : tolèrent une réponse vide', () => {
    expect(parseSparqlSpeciesBindings({})).toEqual([])
    expect(parseSparqlSupraBindings({ results: { bindings: [] } })).toEqual([])
  })
})

describe('Wikipédia — mapWikipediaExtract (API Action prop=extracts)', () => {
  it('extrait l\'intro complète MULTI-PARAGRAPHES (\\n\\n préservés) + source_url canonique', () => {
    const { description, sourceUrl } = mapWikipediaExtract(
      {
        query: {
          pages: {
            '12345': {
              pageid: 12345,
              title: 'Lion',
              extract: 'Le lion est une espèce de félin.\n\nIl vit en Afrique et en Asie.',
              fullurl: 'https://fr.wikipedia.org/wiki/Lion',
            },
          },
        },
      },
      null
    )
    expect(description).toBe('Le lion est une espèce de félin.\n\nIl vit en Afrique et en Asie.')
    // Le \n\n est préservé → le rendu pourra recréer 2 paragraphes.
    expect(description).toContain('\n\n')
    expect(sourceUrl).toBe('https://fr.wikipedia.org/wiki/Lion')
  })

  it('page d\'homonymie (pageprops.disambiguation) → description null', () => {
    const { description } = mapWikipediaExtract(
      {
        query: {
          pages: {
            '99': { pageid: 99, title: 'Pan', extract: 'Peut désigner…', pageprops: { disambiguation: '' } },
          },
        },
      },
      'https://fr.wikipedia.org/wiki/Pan'
    )
    expect(description).toBeNull()
  })

  it('page absente (missing) → null', () => {
    const { description } = mapWikipediaExtract(
      { query: { pages: { '-1': { title: 'Inexistant', missing: '' } } } },
      'https://fr.wikipedia.org/wiki/Inexistant'
    )
    expect(description).toBeNull()
  })

  it('extrait vide → null', () => {
    const { description } = mapWikipediaExtract(
      { query: { pages: { '1': { pageid: 1, extract: '   ' } } } },
      null
    )
    expect(description).toBeNull()
  })

  it('source_url retombe sur l\'URL d\'article fournie si pas de fullurl', () => {
    const { sourceUrl } = mapWikipediaExtract(
      { query: { pages: { '1': { pageid: 1, extract: 'Texte.' } } } },
      'https://fr.wikipedia.org/wiki/Fallback'
    )
    expect(sourceUrl).toBe('https://fr.wikipedia.org/wiki/Fallback')
  })

  it('réponse sans pages → null (tolérance)', () => {
    expect(mapWikipediaExtract({}, null).description).toBeNull()
  })
})

describe('rendu — splitDescriptionParagraphs', () => {
  it('découpe un texte multi-paragraphes en N entrées trimmées', () => {
    expect(
      splitDescriptionParagraphs('Premier paragraphe.\n\nDeuxième paragraphe.\n\nTroisième.')
    ).toEqual(['Premier paragraphe.', 'Deuxième paragraphe.', 'Troisième.'])
  })

  it('tolère les lignes vides multiples / espaces autour des séparateurs', () => {
    expect(splitDescriptionParagraphs('A.\n\n\n  \n B. ')).toEqual(['A.', 'B.'])
  })

  it('texte mono-paragraphe → tableau à un élément', () => {
    expect(splitDescriptionParagraphs('Une seule intro.')).toEqual(['Une seule intro.'])
  })

  it('null / undefined / vide → []', () => {
    expect(splitDescriptionParagraphs(null)).toEqual([])
    expect(splitDescriptionParagraphs(undefined)).toEqual([])
    expect(splitDescriptionParagraphs('   ')).toEqual([])
  })

  // Story 18-27 : l'explaintext Wikipédia stocke ses frontières de paragraphe en
  // `\n` SIMPLE (849 lignes du corpus). Le splitter doit couper dessus aussi.
  it('AC2(a) — un `\\n` simple sépare deux paragraphes (cas Barge cd_ref 2563)', () => {
    expect(splitDescriptionParagraphs('p1\np2')).toEqual(['p1', 'p2'])
  })

  it('AC2(b) — 7 `\\n` simples → 8 paragraphes (cas Aves cd_ref 185961)', () => {
    const aves = 'p1\np2\np3\np4\np5\np6\np7\np8'
    expect(splitDescriptionParagraphs(aves)).toEqual([
      'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8',
    ])
  })

  it('AC2(c) — `\\n\\n` inchangé (non-régression)', () => {
    expect(splitDescriptionParagraphs('p1\n\np2')).toEqual(['p1', 'p2'])
  })

  it('AC2(e) — bords : `\\np1\\n\\np2\\n` → aucun segment vide', () => {
    expect(splitDescriptionParagraphs('\np1\n\np2\n')).toEqual(['p1', 'p2'])
  })
})

describe('upsert — SQL idempotent + paramètres', () => {
  it('buildUpsertSql : INSERT … ON CONFLICT (cd_ref, rang) DO UPDATE + now()', () => {
    const sql = buildUpsertSql('web.taxon_descriptions')
    expect(sql).toContain('INSERT INTO web.taxon_descriptions')
    expect(sql).toContain('ON CONFLICT (cd_ref, rang) DO UPDATE')
    expect(sql).toContain('derniere_maj     = now()')
    expect(sql).toContain('description      = EXCLUDED.description')
  })

  // Story prep-postepic10-15 (D3) : protection re-seed — le label/Ma géo est mis à jour
  // via COALESCE pour ne PAS null-écraser un libellé saisi manuellement.
  it('buildUpsertSql : date géo via COALESCE(EXCLUDED, table) — pas de null-écrasement', () => {
    const sql = buildUpsertSql('web.taxon_descriptions')
    expect(sql).toContain('date_geo_label   = COALESCE(EXCLUDED.date_geo_label, web.taxon_descriptions.date_geo_label)')
    expect(sql).toContain('date_geo_ma      = COALESCE(EXCLUDED.date_geo_ma, web.taxon_descriptions.date_geo_ma)')
    // Story prep-postepic10-16 (V6) : protection COALESCE étendue à date_geo_ma_end.
    expect(sql).toContain('date_geo_ma_end  = COALESCE(EXCLUDED.date_geo_ma_end, web.taxon_descriptions.date_geo_ma_end)')
    // La description, elle, reste écrasée par EXCLUDED (re-seed = refresh du texte).
    expect(sql).toContain('description      = EXCLUDED.description')
  })

  it('upsertParams : 10 paramètres positionnels dans l\'ordre du SQL', () => {
    const u: DescriptionUpsert = {
      cdRef: 60585,
      rang: 'espece',
      description: 'd',
      source: 'wikipedia_fr',
      sourceUrl: 'u',
      nomScientifique: 'Panthera leo',
      wikidataQid: 'Q140',
      dateGeoMa: 66,
      dateGeoMaEnd: 0,
      dateGeoLabel: 'Crétacé',
    }
    expect(upsertParams(u)).toEqual([60585, 'espece', 'd', 'wikipedia_fr', 'u', 'Panthera leo', 'Q140', 66, 0, 'Crétacé'])
  })
})

// ───────────────── Seed manuel date géologique (story prep-postepic10-15) ─────────────

describe('seed manuel géo — isValidGeoLabel (validation stricte AC2)', () => {
  it('accepte un terme géologique reconnu, avec ou sans qualificateur', () => {
    expect(isValidGeoLabel('Carbonifère supérieur')).toBe(true)
    expect(isValidGeoLabel('Trias')).toBe(true)
    expect(isValidGeoLabel('Éocène')).toBe(true)
    expect(isValidGeoLabel('Jurassique inférieur')).toBe(true)
    expect(isValidGeoLabel('Trias moyen')).toBe(true)
    expect(isValidGeoLabel('  Permien  ')).toBe(true) // trim
  })

  it('rejette une chaîne hors vocabulaire / mal formée (jamais affichée)', () => {
    expect(isValidGeoLabel('pizza')).toBe(false)
    expect(isValidGeoLabel('Trias récent')).toBe(false) // qualificateur inconnu
    expect(isValidGeoLabel('Carbonifère super')).toBe(false)
    expect(isValidGeoLabel('Carbonifère supérieur tardif')).toBe(false) // 3 mots
    expect(isValidGeoLabel('')).toBe(false)
    expect(isValidGeoLabel('   ')).toBe(false)
    expect(isValidGeoLabel(null)).toBe(false)
    expect(isValidGeoLabel(undefined)).toBe(false)
  })
})

describe('seed manuel géo — buildGeoUpsertSql + geoUpsertParams (D1=A, étendu 10-16)', () => {
  it('upsert ciblé : ne met à jour QUE les champs géo (ne touche pas description)', () => {
    const sql = buildGeoUpsertSql('web.taxon_descriptions')
    expect(sql).toContain('INSERT INTO web.taxon_descriptions')
    expect(sql).toContain('(cd_ref, rang, date_geo_label, source, date_geo_ma, date_geo_ma_end, derniere_maj)')
    expect(sql).toContain('ON CONFLICT (cd_ref, rang) DO UPDATE')
    expect(sql).toContain('date_geo_label  = EXCLUDED.date_geo_label')
    expect(sql).toContain('source          = EXCLUDED.source')
    // Story 10-16 : les Ma écrits via COALESCE (pas de null-écrasement d'un Ma déjà calculé).
    expect(sql).toContain('date_geo_ma     = COALESCE(EXCLUDED.date_geo_ma, web.taxon_descriptions.date_geo_ma)')
    expect(sql).toContain('date_geo_ma_end = COALESCE(EXCLUDED.date_geo_ma_end, web.taxon_descriptions.date_geo_ma_end)')
    expect(sql).toContain('derniere_maj    = now()')
    // Surtout PAS de description/source_url dans le SET (préserve l'intro Wikipédia).
    // (le nom de table « taxon_descriptions » contient « description » → cibler EXCLUDED.*)
    expect(sql).not.toContain('EXCLUDED.description')
    expect(sql).not.toContain('EXCLUDED.source_url')
  })

  it('geoUpsertParams : 6 paramètres positionnels dans l’ordre du SQL (label + 2 Ma)', () => {
    expect(
      geoUpsertParams({
        cdRef: 167810,
        rang: 'ordre',
        dateGeoLabel: 'Carbonifère supérieur',
        source: SOURCE_MANUAL,
        dateGeoMa: 323.2,
        dateGeoMaEnd: 298.9,
      })
    ).toEqual([167810, 'ordre', 'Carbonifère supérieur', 'manuel', 323.2, 298.9])
  })
})

// ═══════════ Référence ICS + lookupGeoMa + formatGeoDate (story prep-postepic10-16) ═══════════

describe('référence ICS — invariants (AC1)', () => {
  it('porte un numéro de version ICS', () => {
    expect(GEO_TIMESCALE_VERSION).toMatch(/^ICS /)
  })

  it('count == N attendu (garde anti-référence-partielle) + cohérence GEO_UNIT_COUNT', () => {
    expect(GEO_UNIT_COUNT).toBe(GEO_TIMESCALE.length)
    expect(GEO_TIMESCALE.length).toBe(171)
    const byRank = GEO_TIMESCALE.reduce<Record<string, number>>((acc, u) => {
      acc[u.rank] = (acc[u.rank] ?? 0) + 1
      return acc
    }, {})
    expect(byRank).toEqual({ eon: 4, ere: 10, periode: 22, epoque: 34, etage: 101 })
  })

  it('chaque unité : maStart > maEnd >= 0', () => {
    for (const u of GEO_TIMESCALE) {
      expect(u.maStart, u.name).toBeGreaterThan(u.maEnd)
      expect(u.maEnd, u.name).toBeGreaterThanOrEqual(0)
    }
  })

  it('aucun chevauchement entre unités sœurs d’un même rang', () => {
    const ranks: GeoRank[] = ['eon', 'ere', 'periode', 'epoque', 'etage']
    for (const rank of ranks) {
      const us = GEO_TIMESCALE.filter((u) => u.rank === rank)
      for (let i = 0; i < us.length; i++) {
        for (let j = i + 1; j < us.length; j++) {
          const a = us[i]
          const b = us[j]
          // Intervalles ouverts (maEnd, maStart) disjoints.
          const overlap = a.maStart > b.maEnd && b.maStart > a.maEnd
          expect(overlap, `${a.name} ∩ ${b.name}`).toBe(false)
        }
      }
    }
  })

  it('aucun libellé en double (après normalisation)', () => {
    const seen = new Set<string>()
    for (const u of GEO_TIMESCALE) {
      const k = normalizeGeoLabel(u.name)
      expect(seen.has(k), u.name).toBe(false)
      seen.add(k)
    }
  })

  it('ancrages connus (bornes ICS v2023/09)', () => {
    const find = (n: string) => GEO_TIMESCALE.find((u) => u.name === n)
    expect(find('Cambrien')?.maStart).toBe(538.8)
    expect(find('Holocène')).toMatchObject({ maStart: 0.0117, maEnd: 0 })
    expect(find('Crétacé')?.maEnd).toBe(66.0)
    expect(find('Cénozoïque')?.maStart).toBe(66.0)
    expect(find('Jurassique')?.maStart).toBe(201.4)
  })
})

describe('lookupGeoMa — normalisation + alias + référence (AC2)', () => {
  it('résout un nom canonique directement', () => {
    expect(lookupGeoMa('Cambrien')).toEqual({ maStart: 538.8, maEnd: 485.4 })
    expect(lookupGeoMa('Crétacé')).toEqual({ maStart: 145.0, maEnd: 66.0 })
  })

  it('normalise accents / casse / espaces', () => {
    const ref = { maStart: 145.0, maEnd: 66.0 }
    expect(lookupGeoMa('cretace')).toEqual(ref)
    expect(lookupGeoMa('CRÉTACÉ')).toEqual(ref)
    expect(lookupGeoMa('  Crétacé  ')).toEqual(ref)
  })

  it('alias synonyme « Carbonifère supérieur » ⇔ « Pennsylvanien » (même intervalle)', () => {
    const pennsylvanien = { maStart: 323.2, maEnd: 298.9 }
    expect(lookupGeoMa('Carbonifère supérieur')).toEqual(pennsylvanien)
    expect(lookupGeoMa('Pennsylvanien')).toEqual(pennsylvanien)
  })

  it('formes qualifiées résolues directement par la référence (série ICS nommée ainsi)', () => {
    expect(lookupGeoMa('Crétacé supérieur')).toEqual({ maStart: 100.5, maEnd: 66.0 })
    expect(lookupGeoMa('Crétacé inférieur')).toEqual({ maStart: 145.0, maEnd: 100.5 })
    expect(lookupGeoMa('Trias moyen')).toEqual({ maStart: 247.2, maEnd: 237.0 })
    expect(lookupGeoMa('Jurassique supérieur')).toEqual({ maStart: 163.5, maEnd: 145.0 })
  })

  it('alias à bornes explicites « Éocène moyen » (pas de série ICS dédiée)', () => {
    expect(lookupGeoMa('Éocène moyen')).toEqual({ maStart: 47.8, maEnd: 37.71 })
  })

  it('null hors table (jamais de chiffre fabriqué)', () => {
    expect(lookupGeoMa('pizza')).toBeNull()
    expect(lookupGeoMa('Trias récent')).toBeNull()
    expect(lookupGeoMa('')).toBeNull()
    expect(lookupGeoMa('   ')).toBeNull()
    expect(lookupGeoMa(null)).toBeNull()
    expect(lookupGeoMa(undefined)).toBeNull()
  })
})

describe('isValidGeoLabel — union douce (D2)', () => {
  it('accepte les unités ICS absentes de GEO_PERIOD_TERMS (via lookupGeoMa)', () => {
    expect(isValidGeoLabel('Maastrichtien')).toBe(true)
    expect(isValidGeoLabel('Aptien')).toBe(true)
    expect(isValidGeoLabel('Albien')).toBe(true)
  })

  it('conserve les termes informels hors charte ICS (GEO_PERIOD_TERMS, transition)', () => {
    // « Précambrien » = super-éon informel, absent de la référence ICS formelle.
    expect(lookupGeoMa('Précambrien')).toBeNull()
    expect(isValidGeoLabel('Précambrien')).toBe(true)
  })

  it('rejette toujours le hors-vocabulaire', () => {
    expect(isValidGeoLabel('pizza')).toBe(false)
    expect(isValidGeoLabel('Trias récent')).toBe(false)
  })
})

describe('formatGeoDate — plage chiffrée inline (AC5)', () => {
  it('plage avec libellé : « Apparu au {label} (-N à -M millions d’années) »', () => {
    expect(
      formatGeoDate({ date_geo_ma: 538.8, date_geo_ma_end: 485.4, date_geo_label: 'Cambrien' })
    ).toBe("Apparu au Cambrien (-539 à -485 millions d'années)")
  })

  it('élision « à l’ » devant voyelle', () => {
    expect(
      formatGeoDate({ date_geo_ma: 56.0, date_geo_ma_end: 33.9, date_geo_label: 'Éocène' })
    ).toBe("Apparu à l'Éocène (-56 à -34 millions d'années)")
  })

  it('borne récente nulle (présent) → « 0 » sans signe', () => {
    expect(
      formatGeoDate({ date_geo_ma: 2.58, date_geo_ma_end: 0, date_geo_label: 'Quaternaire' })
    ).toBe("Apparu au Quaternaire (-3 à 0 millions d'années)")
  })

  it('plage sans libellé → forme « il y a … » (positif)', () => {
    expect(
      formatGeoDate({ date_geo_ma: 538.8, date_geo_ma_end: 485.4, date_geo_label: null })
    ).toBe("Apparu il y a 539 à 485 millions d'années")
  })

  it('un seul Ma (pas de end) → fallback label-seul (jamais de plage tronquée)', () => {
    expect(
      formatGeoDate({ date_geo_ma: 150, date_geo_ma_end: null, date_geo_label: 'Jurassique' })
    ).toBe('Apparu au Jurassique')
  })

  it('aucun Ma, label seul → « Apparu {article}{label} »', () => {
    expect(formatGeoDate({ date_geo_ma: null, date_geo_ma_end: null, date_geo_label: 'Trias' })).toBe(
      'Apparu au Trias'
    )
  })

  it('borne ancienne arrondie à 0 → fallback label-seul (pas de « -0 à -0 »)', () => {
    expect(
      formatGeoDate({ date_geo_ma: 0.4, date_geo_ma_end: 0, date_geo_label: 'Pléistocène' })
    ).toBe('Apparu au Pléistocène')
  })

  it('aucune donnée → null ; label blanc → null', () => {
    expect(formatGeoDate({ date_geo_ma: null, date_geo_ma_end: null, date_geo_label: null })).toBeNull()
    expect(formatGeoDate({ date_geo_ma: null, date_geo_ma_end: null, date_geo_label: '   ' })).toBeNull()
  })
})

// Story backlog-instances-gbif-6 (A6) : mesuré le 2026-09-24 en validation PNR, un 502 puis
// un 429 de WDQS ont chacun fait perdre un lot ENTIER (150 taxons) en silence, sortie 0.
describe('delaiRepriseSparql — reprise bornée des erreurs transitoires WDQS', () => {
  it('429 et 5xx sont repris ; le délai croît avec la tentative', () => {
    expect(delaiRepriseSparql(502, null, 0)).toBeGreaterThan(0)
    expect(delaiRepriseSparql(503, null, 1)!).toBeGreaterThan(delaiRepriseSparql(503, null, 0)!)
    expect(delaiRepriseSparql(429, null, 0)).toBeGreaterThan(0)
  })
  it('Retry-After (secondes) est honoré sur un 429', () => {
    expect(delaiRepriseSparql(429, '30', 0)).toBe(30_000)
  })
  it('Retry-After honoré aussi sur un 503', () => {
    expect(delaiRepriseSparql(503, '30', 0)).toBe(30_000)
  })
  it('Retry-After au format date HTTP → délai jusqu’à cette date', () => {
    const maintenant = Date.parse('Thu, 24 Sep 2026 10:00:00 GMT')
    expect(delaiRepriseSparql(429, 'Thu, 24 Sep 2026 10:00:20 GMT', 0, maintenant)).toBe(20_000)
  })
  it('Retry-After démesuré → plafonné, jamais une heure de sommeil muet', () => {
    expect(delaiRepriseSparql(429, '3600', 0)).toBe(SPARQL_RETRY_AFTER_MAX_MS)
  })
  it('Retry-After illisible → délai par défaut', () => {
    expect(delaiRepriseSparql(429, 'demain', 0)).toBeGreaterThan(0)
  })
  it('4xx autre que 429 → pas de reprise (requête fautive, la répéter ne change rien)', () => {
    expect(delaiRepriseSparql(400, null, 0)).toBeNull()
    expect(delaiRepriseSparql(414, null, 0)).toBeNull()
  })
  it('au-delà de SPARQL_REPRISES_MAX → abandon', () => {
    expect(delaiRepriseSparql(502, null, SPARQL_REPRISES_MAX)).toBeNull()
  })
  it('erreur réseau (status null) → reprise', () => {
    expect(delaiRepriseSparql(null, null, 0)).toBeGreaterThan(0)
  })
})

describe('WIKIDATA_USER_AGENT (contact du produit)', () => {
  it('annonce à Wikidata le contact joignable du produit, aucun autre domaine', () => {
    expect(WIKIDATA_USER_AGENT).toContain(GENERIC_PRODUCT_URL)
    expect(WIKIDATA_USER_AGENT.replace(GENERIC_PRODUCT_URL, '')).not.toMatch(/https?:\/\/|[a-z0-9-]+\.[a-z]{2,}/i)
  })
})
