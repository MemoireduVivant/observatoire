// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC8 — builders SQL d'agrégation supra + isolation W1 (Story 9-4).
 *
 * Vérifie que `perimetreSupra` mappe rang→colonne whitelistée + valeur en
 * paramètre, que les builders n'interpolent JAMAIS la valeur `lb_nom` (toujours
 * `$N`), et que `composeTaxonEspecesPayload` calcule correctement statutsAgreges.
 *
 * Pas de mock DB : builders et composition sont des fonctions pures.
 */
import { describe, it, expect } from 'vitest'
import {
  perimetreSupra,
  buildTaxonKpiSql,
  buildTaxonKpiFromRangsSql,
  buildTaxonPhenoSql,
  buildTaxonEspecesSql,
  buildTaxonStatutsSql,
  buildTaxonMaillesSql,
  buildTaxonAnnuelSql,
  buildTaxonDecouvertesSql,
  buildTaxonAnMoisSql,
  buildJournalierBySetSql,
  buildTaxonStatutsCubeObsSql,
  buildTaxonStructureSql,
  buildTaxonSaisonnaliteGroupeSql,
  buildStatsFilterClauses,
  buildPerimetreCdRefsSql,
  buildTaxonAnnuelFromEspecesSql,
  buildTaxonDecouvertesFromEspecesSql,
  buildTaxonStructureFromEspecesSql,
  buildTaxonStatutsCubeFromEspecesSql,
  buildTaxonEspecesFromEspecesSql,
  resolveLieuVm,
  composeTaxonEspecesPayload,
  composeTaxonStatutsCube,
  composeTaxonStructureCube,
  type TaxonEspeceRow,
  type TaxonStatutRow,
  type TaxonStatutCubeObsRow,
  type TaxonStructureRow,
  type TaxonSaisonGroupeRow,
} from '../taxonStatsQueries'
import type { GeoFilterParams } from '../fiches/geoFilterParams'

const FILTER_EMPTY: GeoFilterParams = { mois: [], anneeMin: null, anneeMax: null, annees: [], lieu: null, listeRouge: [], statutRegl: [], taxo: null, taxoCol: null, groupe: [], sousEspeces: false }

describe('perimetreSupra — isolation W1', () => {
  it('famille → { whereCol: "famille", param: "Paridae" }', () => {
    expect(perimetreSupra('famille', 'Paridae')).toEqual({ whereCol: 'famille', param: 'Paridae' })
  })

  it('regne → { whereCol: "regne", param: "Animalia" }', () => {
    expect(perimetreSupra('regne', 'Animalia')).toEqual({ whereCol: 'regne', param: 'Animalia' })
  })

  it('le whereCol provient de RANG_COL (jamais de l\'entrée brute)', () => {
    // Même si lb_nom contient une tentative d'injection, whereCol reste la colonne.
    const { whereCol, param } = perimetreSupra('classe', "Aves'; DROP TABLE x;--")
    expect(whereCol).toBe('classe')
    // La valeur dangereuse est confinée au paramètre (jamais interpolée).
    expect(param).toBe("Aves'; DROP TABLE x;--")
  })
})

describe('builders SQL — valeur en $N, jamais concaténée', () => {
  const lbNom = "Aves'; DROP TABLE taxref;--"
  const { whereCol } = perimetreSupra('classe', lbNom)

  it('buildTaxonKpiSql : whereCol interpolé, valeur en $1, nb_especes présent', () => {
    const { sql, extraParams } = buildTaxonKpiSql('web.observatoire_commune', 'insee', whereCol)
    expect(sql).toContain('classe = $1')
    // [20-2b] nb_especes replié sous-espèce → espèce parente (cd_ref_sp).
    expect(sql).toContain('COUNT(DISTINCT cd_ref_sp)')
    expect(sql).toContain('web.observatoire_commune')
    expect(sql).not.toContain('DROP TABLE') // la valeur n'entre jamais dans le SQL
    // Sans opts : extraParams vide ⇒ SQL byte-identique à avant 17-7 (AC-7.11).
    expect(extraParams).toEqual([])
  })

  it('buildTaxonKpiFromRangsSql : lookup VM Plan C, rang=$1 + nom_taxon=$2, même contrat de colonnes', () => {
    const sql = buildTaxonKpiFromRangsSql('web.observatoire_taxon_rangs')
    expect(sql).toContain('web.observatoire_taxon_rangs')
    expect(sql).toContain('rang = $1 AND nom_taxon = $2')
    // Même contrat de sortie que buildTaxonKpiSql → la route bascule sans remapper.
    for (const col of ['nb_obs', 'nb_especes', 'nb_zones', 'an_min', 'an_max']) {
      expect(sql).toContain(col)
    }
    // Lookup pur : aucune agrégation (c'est précalculé).
    expect(sql).not.toContain('COUNT(')
    expect(sql).not.toContain('SUM(')
    expect(sql).not.toContain('GROUP BY')
  })

  // [20-2b / AC16] Parité VM↔live : les deux chemins du KPI produisent le MÊME nb_especes.
  // Le live (buildTaxonKpiSql) compte COUNT(DISTINCT cd_ref_sp) ; la VM observatoire_taxon_rangs
  // précalcule nb_especes AVEC LE MÊME COUNT(DISTINCT cd_ref_sp) (scripts/create_web_mv_taxon_rangs.sql,
  // 5 SELECT). buildTaxonKpiFromRangsSql lit la colonne précalculée nb_especes → contrat de sortie
  // byte-identique. Ce test verrouille que le live REPLIE (cd_ref_sp) ; si un jour le live comptait
  // cd_ref alors que la VM compte cd_ref_sp, le drift réapparaîtrait (le piège central 20-2/20-2b).
  it('parité VM↔live : buildTaxonKpiSql compte cd_ref_sp (identique au précalc VM rangs)', () => {
    const { sql: liveSql } = buildTaxonKpiSql('web.observatoire_commune', 'insee', 'famille')
    const rangsSql = buildTaxonKpiFromRangsSql('web.observatoire_taxon_rangs')
    // Live : dénombrement replié explicite.
    expect(liveSql).toContain('COUNT(DISTINCT cd_ref_sp)')
    expect(liveSql).not.toContain('COUNT(DISTINCT cd_ref)') // jamais le comptage NON replié
    // VM : même colonne de sortie nb_especes (précalculée sur cd_ref_sp par le script de création).
    expect(liveSql).toContain('AS nb_especes')
    expect(rangsSql).toContain('nb_especes')
  })

  it('buildTaxonPhenoSql : GROUP BY mois_obs, whereCol = $1', () => {
    const { sql } = buildTaxonPhenoSql('web.observatoire_commune', whereCol)
    expect(sql).toContain('classe = $1')
    expect(sql).toContain('GROUP BY mois_obs')
    expect(sql).not.toContain('DROP TABLE')
  })

  it('buildTaxonEspecesSql : [20-2c] GROUP BY cd_ref_sp + représentant array_agg, tie-break cd_ref_sp, whereCol = $1', () => {
    const sql = buildTaxonEspecesSql('web.observatoire_commune', whereCol)
    // Repli AFFICHAGE sur l'espèce (cd_ref_sp), jamais cd_nom.
    expect(sql).toContain('GROUP BY cd_ref_sp')
    expect(sql).not.toContain('cd_nom')
    // Résolution du représentant BYTE-IDENTIQUE au client `foldEspecesByRepr`
    // (l'espèce elle-même si observée, sinon min(cd_ref)).
    expect(sql).toContain('array_agg(cd_ref      ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC))[1]')
    // LYNCHPIN de parité (AC9) : tri final départagé par cd_ref_sp, PAS le cd_ref représentatif.
    expect(sql).toContain('ORDER BY SUM(nb_obs) DESC, cd_ref_sp::int ASC')
    expect(sql).toContain('classe = $1')
  })

  it('buildTaxonStatutsSql : v_bdc_status filtré sur tableau de cd_ref', () => {
    const sql = buildTaxonStatutsSql()
    expect(sql).toContain('taxonomie.v_bdc_status')
    expect(sql).toContain('= ANY($1::int[])')
  })

  it('buildTaxonMaillesSql : JOIN geom_simplified area_type_code M10, whereCol = $1', () => {
    const { sql, extraParams } = buildTaxonMaillesSql('web.observatoire_mailles', 'web.geom_simplified', whereCol)
    expect(sql).toContain('web.observatoire_mailles')
    expect(sql).toContain('web.geom_simplified')
    expect(sql).toContain("g.area_type_code = 'M10'")
    expect(sql).toContain('classe = $1')
    // Sans filtre : extraParams vide (comportement stateless identique à avant 17-6).
    expect(extraParams).toEqual([])
  })

  it('buildTaxonMaillesSql : clauses temporelles ajoutées en $2+ si filters présents', () => {
    const filters = { mois: [5, 6], anneeMin: 2018, anneeMax: 2022, annees: [2019, 2021] }
    const { sql, extraParams } = buildTaxonMaillesSql('web.observatoire_mailles', 'web.geom_simplified', whereCol, filters)
    expect(sql).toContain('mois_obs = ANY($2::int[])')
    expect(sql).toContain('an_obs >= $3')
    expect(sql).toContain('an_obs <= $4')
    expect(sql).toContain('an_obs = ANY($5::int[])')
    expect(extraParams).toEqual([[5, 6], 2018, 2022, [2019, 2021]])
  })

  it('buildTaxonMaillesSql : filtre mois seul → $2, pas de clause année', () => {
    const filters = { mois: [3], anneeMin: null, anneeMax: null, annees: [] }
    const { sql, extraParams } = buildTaxonMaillesSql('web.observatoire_mailles', 'web.geom_simplified', whereCol, filters)
    expect(sql).toContain('mois_obs = ANY($2::int[])')
    expect(sql).not.toContain('an_obs >')
    expect(extraParams).toEqual([[3]])
  })

  it('buildTaxonStatutsCubeObsSql : GROUP BY cd_ref, an_obs + group2_inpn, whereCol = $1', () => {
    const { sql } = buildTaxonStatutsCubeObsSql('web.observatoire_commune', whereCol)
    expect(sql).toContain('GROUP BY cd_ref, an_obs')
    expect(sql).toContain('group2_inpn')
    expect(sql).toContain('an_obs IS NOT NULL')
    expect(sql).toContain('classe = $1')
    expect(sql).toContain('web.observatoire_commune')
    expect(sql).not.toContain('cd_nom')
    // Richesse = COUNT(DISTINCT cd_ref) côté client, jamais COUNT(*) (AC9).
    expect(sql).not.toContain('COUNT(*)')
    // La valeur dangereuse n'entre jamais dans le SQL (whereCol whitelisté).
    expect(sql).not.toContain('DROP TABLE')
  })

  it('buildTaxonStructureSql : GROUP BY cd_ref, an_obs + ascendance dénormalisée, whereCol = $1 (story 16-3)', () => {
    const sql = buildTaxonStructureSql('web.observatoire_commune', whereCol)
    expect(sql).toContain('GROUP BY cd_ref, an_obs')
    // Les 5 colonnes d'ascendance (rollup hiérarchie sunburst/treemap, garde A.12).
    for (const col of ['famille', 'ordre', 'classe', 'phylum', 'regne']) {
      expect(sql).toContain(col)
    }
    expect(sql).toContain('group2_inpn')
    expect(sql).toContain('an_obs IS NOT NULL')
    expect(sql).toContain('classe = $1')
    expect(sql).toContain('web.observatoire_commune')
    // VM-only : aucune source gn_synthese/v_bdc_status/taxref (AC5).
    expect(sql).not.toContain('gn_synthese')
    expect(sql).not.toContain('v_bdc_status')
    expect(sql).not.toContain('taxref')
    expect(sql).not.toContain('cd_nom')
    // Richesse = COUNT(DISTINCT cd_ref) côté client, jamais COUNT(*) (AC10).
    expect(sql).not.toContain('COUNT(*)')
    // La valeur dangereuse n'entre jamais dans le SQL (whereCol whitelisté — injection-safety).
    expect(sql).not.toContain('DROP TABLE')
  })

  it('buildTaxonSaisonnaliteGroupeSql : GROUP BY (mois × group2 × ordre × famille), whereCol = $1, sans filtre ordre/famille (S0)', () => {
    const sql = buildTaxonSaisonnaliteGroupeSql('web.observatoire_commune', whereCol)
    // Grain enrichi S0/ADR-18Cx-01 : ordre + famille ajoutés au GROUP BY.
    expect(sql).toContain('GROUP BY mois_obs, group2_inpn, ordre, famille')
    expect(sql).toContain('ORDER BY mois_obs, group2_inpn, ordre, famille')
    expect(sql).toContain('mois_obs')
    expect(sql).toContain('ordre')
    expect(sql).toContain('famille')
    expect(sql).toContain('group2_inpn IS NOT NULL')
    // Garde de parité (AC3) : filtres inchangés, JAMAIS de drop ordre/famille null.
    expect(sql).not.toContain('ordre IS NOT NULL')
    expect(sql).not.toContain('famille IS NOT NULL')
    expect(sql).toContain('classe = $1')
    expect(sql).toContain('web.observatoire_commune')
    // Sibling aggregate : grain mois-grainé, pas (an_obs).
    expect(sql).not.toContain('an_obs')
    // La valeur dangereuse n'entre jamais dans le SQL (whereCol whitelisté — injection-safety).
    expect(sql).not.toContain('DROP TABLE')
  })
})

describe('builders temporels story 16-1 — valeur en $1, jamais concaténée', () => {
  const lbNom = "Aves'; DROP TABLE taxref;--"
  const { whereCol } = perimetreSupra('classe', lbNom)

  it('buildTaxonAnnuelSql : GROUP BY an_obs, COUNT(DISTINCT cd_ref_sp) AS nb_especes, whereCol = $1', () => {
    const { sql } = buildTaxonAnnuelSql('web.observatoire_commune', whereCol)
    expect(sql).toContain('classe = $1')
    expect(sql).toContain('GROUP BY an_obs')
    // [20-2b] richesse annuelle repliée sur cd_ref_sp.
    expect(sql).toContain('COUNT(DISTINCT cd_ref_sp)')
    expect(sql).toContain('AS nb_especes')
    expect(sql).toContain('an_obs IS NOT NULL')
    expect(sql).toContain('ORDER BY an_obs')
    expect(sql).toContain('web.observatoire_commune')
    expect(sql).not.toContain('DROP TABLE')
    // Richesse = COUNT(DISTINCT cd_ref), jamais COUNT(*) (AC13).
    expect(sql).not.toContain('COUNT(*)')
  })

  it('buildTaxonAnnuelSql : réutilisable côté espèce avec whereCol="cd_ref"', () => {
    const { sql } = buildTaxonAnnuelSql('web.observatoire_commune', 'cd_ref')
    expect(sql).toContain('cd_ref = $1')
    expect(sql).toContain('GROUP BY an_obs')
  })

  it('buildTaxonDecouvertesSql : sous-requête MIN(an_obs) GROUP BY cd_ref puis COUNT(*) par primeur, $1', () => {
    const { sql } = buildTaxonDecouvertesSql('web.observatoire_commune', whereCol)
    expect(sql).toContain('classe = $1')
    expect(sql).toContain('MIN(an_obs)')
    expect(sql).toContain('GROUP BY cd_ref')
    expect(sql).toContain('AS premier_an')
    expect(sql).toContain('COUNT(*)')
    expect(sql).toContain('AS nb_especes')
    expect(sql).toContain('GROUP BY premier_an')
    expect(sql).toContain('ORDER BY premier_an')
    expect(sql).toContain('an_obs IS NOT NULL')
    expect(sql).toContain('web.observatoire_commune')
    expect(sql).not.toContain('DROP TABLE')
  })

  it('buildTaxonDecouvertesSql : le groupe NULL (non-espèces) n’est jamais une espèce découverte (backlog-noms-fr-0)', () => {
    // Sans le filtre, les taxons au genre ou à la famille formaient UN groupe `cd_ref_sp` NULL,
    // compté comme une espèce découverte l'année de sa première observation (KPI faux d'une unité).
    const { sql } = buildTaxonDecouvertesSql('web.observatoire_commune', whereCol)
    const subquery = sql.slice(0, sql.indexOf('GROUP BY cd_ref_sp'))
    expect(subquery).toContain('cd_ref_sp IS NOT NULL')
  })

  it('buildTaxonDecouvertesSql : réutilisable côté espèce avec whereCol="cd_ref"', () => {
    const { sql } = buildTaxonDecouvertesSql('web.observatoire_commune', 'cd_ref')
    expect(sql).toContain('cd_ref = $1')
    expect(sql).toContain('GROUP BY cd_ref')
  })

  it('buildTaxonDecouvertesSql : within-window — la borne année est DANS la sous-requête MIN (parité Étape 0)', () => {
    const filters: GeoFilterParams = { ...FILTER_EMPTY, anneeMin: 2015, anneeMax: 2020 }
    const { sql, extraParams } = buildTaxonDecouvertesSql('web.observatoire_commune', whereCol, { filters })
    // La clause année doit apparaître AVANT le `GROUP BY cd_ref` (= dans la sous-requête MIN), JAMAIS après.
    const subquery = sql.slice(0, sql.indexOf('GROUP BY cd_ref'))
    expect(subquery).toContain('an_obs >= $2')
    expect(subquery).toContain('an_obs <= $3')
    expect(extraParams).toEqual([2015, 2020])
  })

  it('buildTaxonAnMoisSql : GROUP BY an_obs, mois_obs (miroir pheno-annuel), whereCol = $1', () => {
    const { sql } = buildTaxonAnMoisSql('web.observatoire_commune', whereCol)
    expect(sql).toContain('classe = $1')
    expect(sql).toContain('GROUP BY an_obs, mois_obs')
    expect(sql).toContain('ORDER BY an_obs, mois_obs')
    expect(sql).toContain('an_obs   IS NOT NULL')
    expect(sql).toContain('mois_obs IS NOT NULL')
    expect(sql).not.toContain('DROP TABLE')
  })

  // `buildJournalierSql` (repli live sur la source) a quitté ce module avec la story
  // `backlog-sensibilite-5b` : le repli lit la couche par l'accesseur (`sqlJournalierCouche`),
  // testé dans `src/lib/sensibilite/__tests__/lectureObservationsAgregees.test.ts`.

  it('buildJournalierBySetSql (story 18-59) : VM densité, ANY($1::int[]) + rangCol = $2, agrégé', () => {
    const sql = buildJournalierBySetSql('web.observatoire_calendrier_densite', whereCol)
    expect(sql).toContain('web.observatoire_calendrier_densite')
    // $1 = set cd_ref (positionnel, jamais concaténé) ; $2 = lb_nom (borne périmètre, décision H).
    expect(sql).toContain('cd_ref = ANY($1::int[])')
    expect(sql).toContain('classe = $2')
    // Collapsé serveur (spike AC-S1 : jamais le grain par-espèce-par-jour au client).
    expect(sql).toContain('SUM(nb_obs)')
    expect(sql).toContain('GROUP BY date_iso')
    expect(sql).toContain('ORDER BY date_iso')
    // rangCol whitelisté → pas de fuite du lb_nom hostile (qui reste en $2, jamais interpolé).
    expect(sql).not.toContain('DROP TABLE')
  })

  it('buildJournalierBySetSql : réutilisable avec une autre colonne-rang whitelistée', () => {
    const sql = buildJournalierBySetSql('mdv.observatoire_calendrier_densite', 'famille')
    expect(sql).toContain('famille = $2')
    expect(sql).toContain('cd_ref = ANY($1::int[])')
  })
})

describe('buildStatsFilterClauses — clauses conditionnelles stats (story 17-7)', () => {
  it('opts absent → clause vide + extraParams vide (byte-identique AC-7.11)', () => {
    const { clause, extraParams } = buildStatsFilterClauses(undefined, 2)
    expect(clause).toBe('')
    expect(extraParams).toEqual([])
  })

  it('filtres vides → clause vide (non-régression)', () => {
    const { clause, extraParams } = buildStatsFilterClauses({ filters: FILTER_EMPTY, lieu: null }, 2)
    expect(clause).toBe('')
    expect(extraParams).toEqual([])
  })

  it('mois + borne + set → clauses en $2..$N, ordre stable', () => {
    const filters: GeoFilterParams = { mois: [5, 6], anneeMin: 2010, anneeMax: 2022, annees: [2019], lieu: null, listeRouge: [], statutRegl: [], taxo: null, taxoCol: null, groupe: [], sousEspeces: false }
    const { clause, extraParams } = buildStatsFilterClauses({ filters }, 2)
    expect(clause).toContain('AND mois_obs = ANY($2::int[])')
    expect(clause).toContain('AND an_obs >= $3')
    expect(clause).toContain('AND an_obs <= $4')
    expect(clause).toContain('AND an_obs = ANY($5::int[])')
    expect(extraParams).toEqual([[5, 6], 2010, 2022, [2019]])
  })

  it('lieu (code_zone) AVANT les clauses temporelles ($2 lieu, $3 mois)', () => {
    const filters: GeoFilterParams = { mois: [4], anneeMin: null, anneeMax: null, annees: [], lieu: { type: 'epci', codes: ['80021'] }, listeRouge: [], statutRegl: [], taxo: null, taxoCol: null, groupe: [], sousEspeces: false }
    const { clause, extraParams } = buildStatsFilterClauses(
      { filters, lieu: { codeCol: 'code_zone', values: ['80021'] } },
      2,
    )
    expect(clause).toContain('AND code_zone = $2')
    expect(clause).toContain('AND mois_obs = ANY($3::int[])')
    expect(extraParams).toEqual(['80021', [4]])
  })

  it('lieu pnr/rnn → discriminant type_zone ajouté en $N positionnel', () => {
    const { clause, extraParams } = buildStatsFilterClauses(
      { lieu: { codeCol: 'code_zone', values: ['FR8000007'], typeCol: 'type_zone', typeVal: 'PNR' } },
      2,
    )
    expect(clause).toContain('AND code_zone = $2')
    expect(clause).toContain('AND type_zone = $3')
    expect(extraParams).toEqual(['FR8000007', 'PNR'])
  })

  // — story backlog-filtres-especes-8 : plusieurs lieux d'un même type (AC3) —
  it('un seul lieu → instantané d’avant la story : `= $N`, valeur scalaire (non-régression)', () => {
    const { clause, extraParams } = buildStatsFilterClauses({ lieu: { codeCol: 'insee', values: ['80021'] } }, 2)
    expect(clause).toBe('\n            AND insee = $2')
    expect(extraParams).toEqual(['80021'])
  })

  it('plusieurs lieux → `= ANY($N::text[])`, codes en un paramètre positionnel', () => {
    const filters: GeoFilterParams = { ...FILTER_EMPTY, mois: [4] }
    const { clause, extraParams } = buildStatsFilterClauses(
      { filters, lieu: { codeCol: 'insee', values: ['80021', '80100', '80001'] } },
      2,
    )
    expect(clause).toContain('AND insee = ANY($2::text[])')
    expect(clause).toContain('AND mois_obs = ANY($3::int[])')
    expect(extraParams).toEqual([['80021', '80100', '80001'], [4]])
  })

  it('plusieurs lieux pnr → `ANY` + discriminant, indices stables', () => {
    const { clause, extraParams } = buildStatsFilterClauses(
      { lieu: { codeCol: 'code_zone', values: ['FR8000007', 'FR8000040'], typeCol: 'type_zone', typeVal: 'PNR' } },
      2,
    )
    expect(clause).toContain('AND code_zone = ANY($2::text[])')
    expect(clause).toContain('AND type_zone = $3')
    expect(extraParams).toEqual([['FR8000007', 'FR8000040'], 'PNR'])
  })

  it('aucun code interpolé, même sous plusieurs lieux', () => {
    const { clause } = buildStatsFilterClauses(
      { lieu: { codeCol: 'insee', values: ['80021', "x'; DROP TABLE t;--"] } },
      2,
    )
    expect(clause).not.toContain('DROP TABLE')
    expect(clause).not.toContain('80021')
  })

  it('aucune valeur dangereuse interpolée (valeurs en $N)', () => {
    const { clause } = buildStatsFilterClauses(
      { lieu: { codeCol: 'code_zone', values: ["x'; DROP TABLE t;--"] } },
      2,
    )
    expect(clause).not.toContain('DROP TABLE')
  })

  // — axes grain-ligne (story opt-in #1) —
  it('cdRefs (D-B) → AND cd_ref = ANY($N::int[]), APRÈS le temporel', () => {
    const filters: GeoFilterParams = { ...FILTER_EMPTY, mois: [5] }
    const { clause, extraParams } = buildStatsFilterClauses({ filters, cdRefs: [100, 200] }, 2)
    expect(clause).toContain('AND mois_obs = ANY($2::int[])')
    expect(clause).toContain('AND cd_ref = ANY($3::int[])')
    expect(extraParams).toEqual([[5], [100, 200]])
  })

  it('cdRefs vide → ANY($N) avec [] (résultat vide honnête, pas de crash)', () => {
    const { clause, extraParams } = buildStatsFilterClauses({ cdRefs: [] }, 2)
    expect(clause).toContain('AND cd_ref = ANY($2::int[])')
    expect(extraParams).toEqual([[]])
  })

  it('groupes → AND group2_inpn = ANY($N::text[]) (valeurs positionnelles)', () => {
    const { clause, extraParams } = buildStatsFilterClauses({ groupes: ['Oiseaux', 'Insectes'] }, 2)
    expect(clause).toContain('AND group2_inpn = ANY($2::text[])')
    expect(extraParams).toEqual([['Oiseaux', 'Insectes']])
  })

  it('taxo → AND {col} = $N (colonne whitelistée interpolée, valeur en $N)', () => {
    const { clause, extraParams } = buildStatsFilterClauses({ taxo: { col: 'famille', value: 'Paridae' } }, 2)
    expect(clause).toContain('AND famille = $2')
    expect(extraParams).toEqual(['Paridae'])
  })

  it('ordre stable cdRefs → groupe → taxo, indices $N déterministes', () => {
    const { clause, extraParams } = buildStatsFilterClauses(
      { cdRefs: [1], groupes: ['Oiseaux'], taxo: { col: 'ordre', value: 'Passeriformes' } },
      2,
    )
    expect(clause).toContain('AND cd_ref = ANY($2::int[])')
    expect(clause).toContain('AND group2_inpn = ANY($3::text[])')
    expect(clause).toContain('AND ordre = $4')
    expect(extraParams).toEqual([[1], ['Oiseaux'], 'Passeriformes'])
  })

  it('axes grain-ligne absents → byte-identique (clause vide)', () => {
    const { clause, extraParams } = buildStatsFilterClauses({ filters: FILTER_EMPTY, lieu: null }, 2)
    expect(clause).toBe('')
    expect(extraParams).toEqual([])
  })
})

describe('buildPerimetreCdRefsSql — set cd_ref du périmètre (story opt-in #1, D-B)', () => {
  it('SELECT DISTINCT cd_ref, whereCol = $1, sans clause si opts absent', () => {
    const { sql, extraParams } = buildPerimetreCdRefsSql('web.observatoire_commune', 'famille')
    expect(sql).toContain('SELECT DISTINCT cd_ref::int AS cd_ref')
    expect(sql).toContain('FROM web.observatoire_commune')
    expect(sql).toContain('WHERE famille = $1')
    expect(extraParams).toEqual([])
  })

  it('honore temporel/lieu en $2..$N (NE pose PAS cd_refs/groupe/taxo)', () => {
    const filters: GeoFilterParams = { ...FILTER_EMPTY, mois: [5], groupe: ['Oiseaux'], listeRouge: ['VU'] }
    const { sql, extraParams } = buildPerimetreCdRefsSql('web.observatoire_commune', 'cd_ref', {
      filters,
      lieu: null,
    })
    expect(sql).toContain('AND mois_obs = ANY($2::int[])')
    // groupe/LR ne doivent PAS s'appliquer ici (opts ne porte que filters/lieu) :
    expect(sql).not.toContain('group2_inpn')
    expect(sql).not.toContain('cd_ref = ANY')
    expect(extraParams).toEqual([[5]])
  })
})

describe('resolveLieuVm — résolution VM par type_lieu (story 17-7, AC-7.5)', () => {
  it('sans lieu → observatoire_commune, pas de clause lieu', () => {
    const r = resolveLieuVm(FILTER_EMPTY)
    expect(r.vm).toBe('web.observatoire_commune')
    expect(r.codeCol).toBe('insee')
    expect(r.lieu).toBeNull()
  })

  it('lieu epci → VM observatoire_epci + clause code_zone', () => {
    const r = resolveLieuVm({ ...FILTER_EMPTY, lieu: { type: 'epci', codes: ['200000172'] } })
    expect(r.vm).toBe('web.observatoire_epci')
    expect(r.codeCol).toBe('code_zone')
    expect(r.lieu).toEqual({ codeCol: 'code_zone', values: ['200000172'], typeCol: undefined, typeVal: undefined })
  })

  it('lieu pnr → VM observatoire_protection + discriminant type_zone=PNR', () => {
    const r = resolveLieuVm({ ...FILTER_EMPTY, lieu: { type: 'pnr', codes: ['FR8000007'] } })
    expect(r.vm).toBe('web.observatoire_protection')
    expect(r.lieu).toMatchObject({ codeCol: 'code_zone', values: ['FR8000007'], typeCol: 'type_zone', typeVal: 'PNR' })
  })

  it('lieu com → VM observatoire_commune + clause insee', () => {
    const r = resolveLieuVm({ ...FILTER_EMPTY, lieu: { type: 'com', codes: ['80021'] } })
    expect(r.vm).toBe('web.observatoire_commune')
    expect(r.lieu).toMatchObject({ codeCol: 'insee', values: ['80021'] })
  })

  it('plusieurs lieux d’un type → une seule VM, tous les codes (AC1, AC3)', () => {
    const r = resolveLieuVm({ ...FILTER_EMPTY, lieu: { type: 'znieff', codes: ['220013445', '220005018'] } })
    expect(r.vm).toBe('web.observatoire_znieff')
    expect(r.lieu).toMatchObject({ codeCol: 'code_zone', values: ['220013445', '220005018'] })
  })

  it('type_lieu invalide → fallback com, lieu ignoré (AC-7.5)', () => {
    const r = resolveLieuVm({ ...FILTER_EMPTY, lieu: { type: 'pas-un-type', codes: ['80021'] } })
    expect(r.vm).toBe('web.observatoire_commune')
    expect(r.lieu).toBeNull()
  })
})

describe('composeTaxonEspecesPayload — statutsAgreges (M3 = CR+EN+VU+NT)', () => {
  const especeRows: TaxonEspeceRow[] = [
    { cd_ref: '100', nom_vern: 'A', nom_valide: 'Aaa', group2_inpn: 'Oiseaux', nb_obs: 10 },
    { cd_ref: '200', nom_vern: 'B', nom_valide: 'Bbb', group2_inpn: 'Oiseaux', nb_obs: 5 },
    { cd_ref: '300', nom_vern: 'C', nom_valide: 'Ccc', group2_inpn: 'Oiseaux', nb_obs: 2 },
  ]
  const statutRows: TaxonStatutRow[] = [
    { cd_ref: 100, cd_type_statut: 'LRN', code_statut: 'EN', label_statut: 'En danger', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
    { cd_ref: 100, cd_type_statut: 'PN',  code_statut: 'PN', label_statut: 'Protégée', cd_sig: null, lb_type_statut: 'Protection', regroupement_type: 'Protection' },
    { cd_ref: 200, cd_type_statut: 'LRN', code_statut: 'NT', label_statut: 'Quasi menacée', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
    { cd_ref: 300, cd_type_statut: 'LRN', code_statut: 'LC', label_statut: 'Préoccupation mineure', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
  ]

  it('agrège nbLR (EN+NT comptés, LC exclu), parCategorie, nbProtegees', () => {
    const { especes, statutsAgreges } = composeTaxonEspecesPayload(especeRows, statutRows)
    expect(especes[0]).toMatchObject({ cd_ref: '100', lrCode: 'EN', protege: true, znieff: false })
    expect(especes[2]).toMatchObject({ cd_ref: '300', lrCode: 'LC', protege: false })
    expect(statutsAgreges).toEqual({
      nbTotal: 3,
      nbLR: 2, // EN + NT (CR+EN+VU+NT) ; LC exclu
      parCategorie: { EN: 1, NT: 1, LC: 1 },
      nbProtegees: 1,
      nbZnieff: 0,
    })
  })

  it('liste vide → agrégat vide', () => {
    const { especes, statutsAgreges } = composeTaxonEspecesPayload([], [])
    expect(especes).toEqual([])
    expect(statutsAgreges).toEqual({ nbTotal: 0, nbLR: 0, parCategorie: {}, nbProtegees: 0, nbZnieff: 0 })
  })
})

describe('composeTaxonStatutsCube — cube statuts (lignes par espèce, identité cd_ref)', () => {
  // 3 espèces, multi-années. cd_ref 100 = CR présent 2010 ET 2011 (clé non-additivité).
  const obsRows: TaxonStatutCubeObsRow[] = [
    { cd_ref: '100', group2_inpn: 'Oiseaux', an_obs: 2010, nb_obs: 5 },
    { cd_ref: '100', group2_inpn: 'Oiseaux', an_obs: 2011, nb_obs: 8 },
    { cd_ref: '200', group2_inpn: 'Mammifères', an_obs: 2011, nb_obs: 3 },
    { cd_ref: '300', group2_inpn: 'Oiseaux', an_obs: 2010, nb_obs: 2 },
  ]
  const statutRows: TaxonStatutRow[] = [
    { cd_ref: 100, cd_type_statut: 'LRN', code_statut: 'CR', label_statut: 'En danger critique', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
    { cd_ref: 100, cd_type_statut: 'PN',  code_statut: 'PN', label_statut: 'Protégée', cd_sig: null, lb_type_statut: 'Protection', regroupement_type: 'Protection' },
    { cd_ref: 200, cd_type_statut: 'ZDET', code_statut: 'D', label_statut: 'Déterminante', cd_sig: null, lb_type_statut: 'ZNIEFF', regroupement_type: 'ZNIEFF' },
    { cd_ref: 300, cd_type_statut: 'LRN', code_statut: 'LC', label_statut: 'Préoccupation mineure', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
  ]

  it('émet une ligne par cd_ref portant groupe + statut classé + années', () => {
    const { especes } = composeTaxonStatutsCube(obsRows, statutRows)
    expect(especes).toHaveLength(3)
    expect(especes[0]).toEqual({
      cd_ref: '100',
      group2_inpn: 'Oiseaux',
      lrCode: 'CR',
      protege: true,
      znieff: false,
      annees: [
        { an_obs: 2010, nb_obs: 5 },
        { an_obs: 2011, nb_obs: 8 },
      ],
    })
    expect(especes[1]).toMatchObject({ cd_ref: '200', group2_inpn: 'Mammifères', lrCode: null, protege: false, znieff: true })
    expect(especes[2]).toMatchObject({ cd_ref: '300', lrCode: 'LC', protege: false, znieff: false })
  })

  it('NON-ADDITIVITÉ : COUNT(DISTINCT) total CR (=1) ≠ somme des marginales année×LR (=2)', () => {
    const { especes } = composeTaxonStatutsCube(obsRows, statutRows)

    // Marginale waffleStatuts/listesRouges : total espèces CR (1 par cd_ref).
    const totalCR = especes.filter((e) => e.lrCode === 'CR').length
    expect(totalCR).toBe(1) // cd_ref 100, compté UNE fois malgré 2 années

    // Marginale bumpStatutsLR : COUNT(DISTINCT cd_ref) CR par année (croise annees × lrCode).
    const crParAnnee = new Map<number, Set<string>>()
    for (const e of especes) {
      if (e.lrCode !== 'CR') continue
      for (const a of e.annees) {
        if (!crParAnnee.has(a.an_obs)) crParAnnee.set(a.an_obs, new Set())
        crParAnnee.get(a.an_obs)!.add(e.cd_ref)
      }
    }
    expect(crParAnnee.get(2010)!.size).toBe(1)
    expect(crParAnnee.get(2011)!.size).toBe(1)

    // La SOMME des marginales par année (1+1=2) ≠ le total distinct (1).
    // C'est précisément ce que la forme (a) « lignes par espèce » préserve et que
    // des cellules pré-agrégées (forme b) perdraient irrémédiablement.
    const sommeMarginalesAnnee = [...crParAnnee.values()].reduce((acc, s) => acc + s.size, 0)
    expect(sommeMarginalesAnnee).toBe(2)
    expect(sommeMarginalesAnnee).not.toBe(totalCR)
  })

  it('obs vides → cube vide', () => {
    expect(composeTaxonStatutsCube([], [])).toEqual({ especes: [] })
  })
})

describe('composeTaxonStructureCube — cube structure (lignes par espèce, identité cd_ref)', () => {
  // 3 espèces, 2 familles. cd_ref 100 (Paridae) présent 2010 ET 2011 (clé non-additivité).
  // cd_ref 200 (Paridae) en 2011 ; cd_ref 300 (Corvidae) en 2010.
  const structureRows: TaxonStructureRow[] = [
    { cd_ref: '100', nom_valide: 'Parus major', nom_vern: 'Mésange charbonnière', group2_inpn: 'Oiseaux', famille: 'Paridae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', an_obs: 2010, nb_obs: 5 },
    { cd_ref: '100', nom_valide: 'Parus major', nom_vern: 'Mésange charbonnière', group2_inpn: 'Oiseaux', famille: 'Paridae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', an_obs: 2011, nb_obs: 8 },
    { cd_ref: '200', nom_valide: 'Cyanistes caeruleus', nom_vern: 'Mésange bleue', group2_inpn: 'Oiseaux', famille: 'Paridae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', an_obs: 2011, nb_obs: 3 },
    { cd_ref: '300', nom_valide: 'Corvus corone', nom_vern: 'Corneille noire', group2_inpn: 'Oiseaux', famille: 'Corvidae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', an_obs: 2010, nb_obs: 2 },
  ]
  // Grain enrichi S0 : ordre/famille sur chaque ligne ; une ligne null/null prouve
  // le NON-filtre (obs réelle rattachée à group2 sans rang inférieur renseigné).
  const saisonRows: TaxonSaisonGroupeRow[] = [
    { mois_obs: 4, group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Paridae', nb_obs: 10 },
    { mois_obs: 5, group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Corvidae', nb_obs: 8 },
    { mois_obs: 6, group2_inpn: 'Oiseaux', ordre: null, famille: null, nb_obs: 2 },
  ]

  it('émet une ligne par cd_ref portant l\'ascendance complète + années triées', () => {
    const { especes } = composeTaxonStructureCube(structureRows, saisonRows)
    expect(especes).toHaveLength(3)
    expect(especes[0]).toEqual({
      cd_ref: '100',
      nom_valide: 'Parus major',
      nom_vern: 'Mésange charbonnière',
      group2_inpn: 'Oiseaux',
      famille: 'Paridae',
      ordre: 'Passeriformes',
      classe: 'Aves',
      phylum: 'Chordata',
      regne: 'Animalia',
      annees: [
        { an_obs: 2010, nb_obs: 5 },
        { an_obs: 2011, nb_obs: 8 },
      ],
    })
    expect(especes[1]).toMatchObject({ cd_ref: '200', famille: 'Paridae' })
    expect(especes[2]).toMatchObject({ cd_ref: '300', famille: 'Corvidae' })
  })

  it('saisonnaliteGroupe : sibling aggregate (mois × group2 × ordre × famille), ascendance propagée + nb_obs converti', () => {
    const { saisonnaliteGroupe } = composeTaxonStructureCube(structureRows, saisonRows)
    expect(saisonnaliteGroupe).toEqual([
      { mois_obs: 4, group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Paridae', nb_obs: 10 },
      { mois_obs: 5, group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Corvidae', nb_obs: 8 },
      // S0 : la ligne ordre/famille null est propagée telle quelle (non filtrée).
      { mois_obs: 6, group2_inpn: 'Oiseaux', ordre: null, famille: null, nb_obs: 2 },
    ])
  })

  it('NON-ADDITIVITÉ : richesse famille COUNT(DISTINCT cd_ref) ≠ somme des points (famille × année)', () => {
    const { especes } = composeTaxonStructureCube(structureRows, saisonRows)

    // Marginale scatterRichesse : richesse Paridae = COUNT(DISTINCT cd_ref).
    const richessePardidae = new Set(
      especes.filter((e) => e.famille === 'Paridae').map((e) => e.cd_ref)
    )
    expect(richessePardidae.size).toBe(2) // cd_ref 100 + 200, comptés UNE fois chacun malgré 100 sur 2 ans

    // Marginale areaBumpFamilles : COUNT(DISTINCT cd_ref) Paridae par année (croise annees).
    const paridaeParAnnee = new Map<number, Set<string>>()
    for (const e of especes) {
      if (e.famille !== 'Paridae') continue
      for (const a of e.annees) {
        if (!paridaeParAnnee.has(a.an_obs)) paridaeParAnnee.set(a.an_obs, new Set())
        paridaeParAnnee.get(a.an_obs)!.add(e.cd_ref)
      }
    }
    expect(paridaeParAnnee.get(2010)!.size).toBe(1) // seul cd_ref 100 en 2010
    expect(paridaeParAnnee.get(2011)!.size).toBe(2) // cd_ref 100 + 200 en 2011

    // La SOMME des points (famille × année) (1 + 2 = 3) ≠ la richesse distinct (2).
    // C'est ce que la forme (a) « lignes par espèce + annees[] » préserve et que des
    // cellules pré-agrégées (forme b) perdraient irrémédiablement.
    const sommeParAnnee = [...paridaeParAnnee.values()].reduce((acc, s) => acc + s.size, 0)
    expect(sommeParAnnee).toBe(3)
    expect(sommeParAnnee).not.toBe(richessePardidae.size)
  })

  it('premier_an / dernier_an par espèce dérivables de annees[] (accumulation/funnel)', () => {
    const { especes } = composeTaxonStructureCube(structureRows, saisonRows)
    const e100 = especes.find((e) => e.cd_ref === '100')!
    // accumulationCurve/decouvertesAnnuelles : premier_an = MIN(annees.an_obs).
    expect(Math.min(...e100.annees.map((a) => a.an_obs))).toBe(2010)
    // funnelFraicheur : dernier_an = MAX(annees.an_obs).
    expect(Math.max(...e100.annees.map((a) => a.an_obs))).toBe(2011)
  })

  it('lignes vides → cube vide', () => {
    expect(composeTaxonStructureCube([], [])).toEqual({ especes: [], saisonnaliteGroupe: [] })
  })
})

/* ────────────────────────────────────────────────────────────────────────────
 * Builders VM-variant « chemin froid » (story backlog-perf-fiche-taxon, T1/T2/T3).
 *
 * Golden byte-identique VM≡live = script DB déféré (scripts/spike_perf_taxon_golden.ts).
 * Ici on verrouille la FORME : mêmes SUM/COUNT DISTINCT/GROUP BY/filtres NULL/ORDER BY que
 * les builders live homonymes, périmètre en paramètres `$1` (rang) / `$2` (nom_taxon) —
 * jamais interpolé — et pour T3 l'absence d'array_agg par requête (le gain).
 * ──────────────────────────────────────────────────────────────────────────── */
describe('builders VM-variant chemin froid (T1/T2)', () => {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim()

  it('périmètre en $1/$2 uniquement (rang, nom_taxon), jamais $3, VM interpolée', () => {
    const builders = [
      buildTaxonAnnuelFromEspecesSql('web.observatoire_taxon_especes'),
      buildTaxonDecouvertesFromEspecesSql('web.observatoire_taxon_especes'),
      buildTaxonStructureFromEspecesSql('web.observatoire_taxon_especes'),
      buildTaxonStatutsCubeFromEspecesSql('web.observatoire_taxon_especes'),
      buildTaxonEspecesFromEspecesSql('web.observatoire_taxon_especes'),
    ]
    for (const sql of builders) {
      expect(sql).toContain('WHERE rang = $1 AND nom_taxon = $2')
      expect(sql).not.toContain('$3')
    }
  })

  it('respecte le nom de VM passé (résolu par vm(), jamais un param HTTP)', () => {
    expect(buildTaxonStructureFromEspecesSql('mdv.observatoire_taxon_especes')).toContain(
      'FROM mdv.observatoire_taxon_especes'
    )
  })

  it('annuel species ≡ live : SUM(nb_obs) + COUNT(DISTINCT cd_ref_sp) GROUP BY an_obs', () => {
    const sql = norm(buildTaxonAnnuelFromEspecesSql('web.observatoire_taxon_especes'))
    expect(sql).toContain('SUM(nb_obs)::bigint AS nb_obs')
    // Repli espèce (ADR-20-04) : jamais COUNT(DISTINCT cd_ref) brut.
    expect(sql).toContain('COUNT(DISTINCT cd_ref_sp)::int AS nb_especes')
    expect(sql).toContain('AND an_obs IS NOT NULL')
    expect(sql).toContain('GROUP BY an_obs')
  })

  it('découvertes species ≡ live : MIN(an_obs) par cd_ref_sp puis COUNT(*) par première année', () => {
    const sql = norm(buildTaxonDecouvertesFromEspecesSql('web.observatoire_taxon_especes'))
    expect(sql).toContain('MIN(an_obs)::int AS premier_an')
    expect(sql).toContain('GROUP BY cd_ref_sp')
    expect(sql).toContain('COUNT(*)::int AS nb_especes')
    expect(sql).toContain('GROUP BY premier_an')
    // backlog-noms-fr-0 : la VM species porte aussi les lignes non-espèce (cd_ref_sp NULL).
    expect(sql.slice(0, sql.indexOf('GROUP BY cd_ref_sp'))).toContain('cd_ref_sp IS NOT NULL')
  })

  it('structure species ≡ live : GROUP BY cd_ref, an_obs + ascendance MAX + ORDER cd_ref::int', () => {
    const sql = norm(buildTaxonStructureFromEspecesSql('web.observatoire_taxon_especes'))
    for (const col of ['nom_valide', 'nom_vern', 'group2_inpn', 'famille', 'ordre', 'classe', 'phylum', 'regne']) {
      expect(sql).toContain(`MAX(${col})`)
    }
    expect(sql).toContain('MAX(cd_ref_sp)::text AS cd_ref_sp')
    expect(sql).toContain('SUM(nb_obs)::bigint AS nb_obs')
    expect(sql).toContain('AND an_obs IS NOT NULL')
    expect(sql).toContain('GROUP BY cd_ref, an_obs')
    expect(sql).toContain('ORDER BY cd_ref::int, an_obs')
  })

  it('statuts-cube species ≡ live : GROUP BY cd_ref, an_obs + MAX(cd_ref_sp)/MAX(group2_inpn)', () => {
    const sql = norm(buildTaxonStatutsCubeFromEspecesSql('web.observatoire_taxon_especes'))
    expect(sql).toContain('MAX(cd_ref_sp)::text AS cd_ref_sp')
    expect(sql).toContain('MAX(group2_inpn) AS group2_inpn')
    expect(sql).toContain('GROUP BY cd_ref, an_obs')
    expect(sql).toContain('ORDER BY cd_ref::int, an_obs')
  })

  it('especes T3 : repr_cd_ref précalculé, ZÉRO array_agg, tie-break cd_ref_sp::int (lynchpin)', () => {
    const vmSql = norm(buildTaxonEspecesFromEspecesSql('web.observatoire_taxon_especes'))
    const liveSql = norm(buildTaxonEspecesSql('web.observatoire_commune', 'classe'))
    // Le gain T3 : la variante VM n'a AUCUN array_agg par requête (le live en a 4).
    expect(liveSql).toContain('array_agg')
    expect(vmSql).not.toContain('array_agg')
    // Représentant précalculé + noms du représentant.
    expect(vmSql).toContain('repr_cd_ref::text AS cd_ref')
    expect(vmSql).toContain('MAX(repr_nom_vern) AS nom_vern')
    expect(vmSql).toContain('MAX(repr_nom_valide) AS nom_valide')
    expect(vmSql).toContain('MAX(repr_group2_inpn) AS group2_inpn')
    expect(vmSql).toContain('GROUP BY cd_ref_sp, repr_cd_ref')
    // Lynchpin parité cold↔filtré 18-37 : ordre identique au live (SUM DESC, cd_ref_sp::int ASC).
    expect(vmSql).toContain('ORDER BY SUM(nb_obs) DESC, cd_ref_sp::int ASC')
    expect(liveSql).toContain('ORDER BY SUM(nb_obs) DESC, cd_ref_sp::int ASC')
  })
})
