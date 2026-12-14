// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Builders du chemin FILTRÉ SANS LIEU (story `backlog-comptage-obs-distinctes-3-fiches-filtrees`, D4).
 *
 * ⛔ Le verrou qui compte : les clauses distinctes produisent EXACTEMENT les paramètres de la requête
 * de zone jumelle (`buildStatsFilterClauses`), dans le même ordre. Le KPI embarque les deux dans UNE
 * requête avec UN tableau : une divergence lierait une borne d'année à un mois, sans erreur SQL.
 */
import { describe, it, expect } from 'vitest'
import {
  clausesObsDistinctesFiltre,
  buildEspeceKpiObsDistinctesFiltreSql,
  buildTaxonKpiObsDistinctesFiltreSql,
  buildPhenoObsDistinctesFiltreSql,
  buildAnnuelObsDistinctesFiltreSql,
  buildStatutsCubeObsDistinctesFiltreSql,
} from '../comptageObsDistinctes'
import { buildStatsFilterClauses, type StatsFilterOpts } from '@/lib/taxonStatsQueries'
import type { GeoFilterParams } from '../geoFilterParams'

const geo = (p: Partial<GeoFilterParams>): GeoFilterParams => ({
  mois: [], anneeMin: null, anneeMax: null, annees: [], lieu: null,
  listeRouge: [], statutRegl: [], taxo: null, taxoCol: null, groupe: [],
  ...p,
} as GeoFilterParams)

const CAS: Array<[string, StatsFilterOpts]> = [
  ['aucun axe', { filters: geo({}) }],
  ['mois', { filters: geo({ mois: [5, 6] }) }],
  ['bornes', { filters: geo({ anneeMin: 2000, anneeMax: 2024 }) }],
  ['set années', { filters: geo({ annees: [2018, 2019] }) }],
  ['tout', {
    filters: geo({ mois: [3], anneeMin: 2000, anneeMax: 2024, annees: [2010] }),
    cdRefs: [1, 2], groupes: ['Oiseaux'], taxo: { col: 'ordre', value: 'Passeriformes' },
  }],
  ['statut vide', { filters: geo({ anneeMin: 2000 }), cdRefs: [] }],
]

describe('clausesObsDistinctesFiltre — mêmes paramètres, même ordre que la zone', () => {
  it.each(CAS)('%s', (_n, opts) => {
    const zone = buildStatsFilterClauses({ ...opts, lieu: null }, 2)
    const distinct = clausesObsDistinctesFiltre({ ...opts, lieu: null })
    expect(distinct.extraParams).toEqual(zone.extraParams)
    // Mêmes indices : on retire les préfixes d'alias, le texte des clauses est alors identique.
    expect(distinct.clause.replace(/\b[tc]\./g, '')).toBe(zone.clause)
  })

  it('refuse un lieu : la matière distincte n’a pas de zone', () => {
    expect(() => clausesObsDistinctesFiltre({ filters: geo({}), lieu: { codeCol: 'insee', values: ['80021'] } }))
      .toThrow(/lieu/)
  })

  it('les axes portés par le catalogue sont préfixés `c.`, les axes temporels et cd_ref `t.`', () => {
    const { clause } = clausesObsDistinctesFiltre(CAS[4][1])
    expect(clause).toContain('t.mois_obs = ANY($2::int[])')
    expect(clause).toContain('t.cd_ref = ANY($6::int[])')
    expect(clause).toContain('c.group2_inpn = ANY($7::text[])')
    expect(clause).toContain('c.ordre = $8')
  })
})

describe('KPI filtré sans lieu — une requête, un tableau de paramètres', () => {
  const opts: StatsFilterOpts = { filters: geo({ anneeMin: 2000, mois: [5] }), groupes: ['Oiseaux'] }

  it('espèce : sous-requête distincte (VM + catalogue, $1 = cd_ref) à côté du KPI de zone', () => {
    const { sql, extraParams } = buildEspeceKpiObsDistinctesFiltreSql('web.observatoire_commune', 'insee', opts)
    expect(sql).toMatch(/SUM\(t\.nb_obs_distinct\)[\s\S]*observatoire_espece_temporel t[\s\S]*observatoire_especes_catalogue c/)
    expect(sql).toContain('t.cd_ref = $1')
    expect(sql).toContain('AS nb_obs_distinct')
    expect(sql).toContain('AS nb_obs_zone')
    expect(sql).toContain('COUNT(DISTINCT insee)::bigint AS nb_communes')
    expect(sql).toMatch(/FROM web\.observatoire_commune\s+WHERE cd_ref = \$1/)
    expect(extraParams).toEqual([[5], 2000, ['Oiseaux']])
    // ⛔ Jamais de repli sur 0 dans la mesure distincte (le NULL est le signal de repli).
    expect(sql).not.toMatch(/COALESCE\(\s*SUM\(t\.nb_obs_distinct\)/)
  })

  it('taxon : périmètre de rang sur le catalogue, espèces et zones sur la zone (INV-004 inchangé)', () => {
    const { sql } = buildTaxonKpiObsDistinctesFiltreSql('web.observatoire_commune', 'insee', 'classe', opts)
    expect(sql).toContain('c.classe = $1')
    expect(sql).toMatch(/WHERE classe = \$1/)
    expect(sql).toContain('COUNT(DISTINCT cd_ref_sp)::bigint AS nb_especes')
    expect(sql).toContain('COUNT(DISTINCT insee)::bigint AS nb_zones')
  })
})

describe('séries filtrées sans lieu', () => {
  it('phéno : groupe par mois, sans clause mois quand la projection l’exclut', () => {
    const { sql, extraParams } = buildPhenoObsDistinctesFiltreSql({ kind: 'espece' }, { filters: geo({ anneeMin: 2000 }) })
    expect(sql).toContain('GROUP BY t.mois_obs')
    expect(sql).not.toContain('t.mois_obs = ANY')
    expect(extraParams).toEqual([2000])
  })

  it('annuel taxon : nb_especes = COUNT(DISTINCT cd_ref_sp) du catalogue ; espèce : sans nb_especes', () => {
    expect(buildAnnuelObsDistinctesFiltreSql({ kind: 'taxon', rangCol: 'famille' }, { filters: geo({}) }).sql)
      .toContain('COUNT(DISTINCT c.cd_ref_sp)::int AS nb_especes')
    expect(buildAnnuelObsDistinctesFiltreSql({ kind: 'espece' }, { filters: geo({}) }).sql).not.toContain('nb_especes')
  })

  it('cube statuts : même forme que le cube de zone (cd_ref, cd_ref_sp, group2_inpn, an_obs, nb_obs)', () => {
    const { sql } = buildStatutsCubeObsDistinctesFiltreSql('classe', { filters: geo({ anneeMin: 2000 }) })
    for (const col of ['AS cd_ref', 'AS cd_ref_sp', 'AS group2_inpn', 'AS an_obs', 'AS nb_obs']) expect(sql).toContain(col)
    expect(sql).toContain('GROUP BY t.cd_ref, t.an_obs')
  })
})
