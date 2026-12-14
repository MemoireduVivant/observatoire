// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC-2.1/2.5 — lib SQL **pure** du contrat « grain-ligne fiche » (story 17-2).
 *
 * Vérifie, sans aucune DB : `cd_ref` **conservé** dans le `GROUP BY` (≠ 15-5 qui le
 * somme), remontée taxo via `MAX()`, **PAS** de colonne `jour` ni de `gn_synthese`
 * (verdict spike 17-3), UNION ALL depuis la whitelist `getTerritoireConfig`, `vm()`
 * multi-tenant, périmètre `$1` partagé, `type_zone` (pnr/rnn) positionnel, la garde
 * nb_obs cheap, le mapping des lignes brutes, et la composition `statutsParEspece`
 * keyed `cd_ref` (forme normalisée, anti-répétition).
 */
import { describe, it, expect } from 'vitest'
import {
  buildObservationsFiltrablesAggQuery,
  buildObservationsFiltrablesGardeQuery,
  composeStatutsParEspece,
  mapObservationFiltrableRows,
  resolveBreakdownEntries,
  type BreakdownEntry,
} from '../observationsFiltrablesQuery'
import { getTerritoireConfig } from '../../territoireConfig'
import { buildAggregateETag } from '../../cacheHeaders'
import { DONNEES_TROP_VOLUMINEUSES_THRESHOLD } from '../../ficheThresholds'
import type { TaxonStatutRow } from '../../taxonStatsQueries'

function entry(type: string): BreakdownEntry {
  return { type, config: getTerritoireConfig(type)! }
}

const TAXO_COLS = [
  'nom_valide',
  'nom_vern',
  'group1_inpn',
  'group2_inpn',
  'ordre',
  'famille',
  'classe',
  'phylum',
  'regne',
]

describe('buildObservationsFiltrablesAggQuery — contrat grain-ligne (espèce, com)', () => {
  it('conserve cd_ref dans le GROUP BY (≠ 15-5) et remonte la taxo via MAX()', () => {
    const { sql, params } = buildObservationsFiltrablesAggQuery([entry('com')], 'cd_ref', 60585)
    // vm() multi-tenant
    expect(sql).toContain('web.observatoire_commune')
    expect(sql).toContain('WHERE cd_ref = $1')
    // cd_ref conservé dans les deux GROUP BY (inner + enveloppe)
    expect(sql).toContain('GROUP BY insee, an_obs, mois_obs, cd_ref')
    expect(sql).toContain('GROUP BY type_territoire, code_zone, nom_zone, an_obs, mois_obs, cd_ref')
    expect(sql).toContain('cd_ref::text')
    // colonnes taxo dénormalisées remontées via MAX() (agrégateur neutre)
    for (const col of TAXO_COLS) {
      expect(sql).toContain(`MAX(${col}) AS ${col}`)
    }
    expect(sql).toContain('SUM(nb_obs)::bigint AS nb_obs')
    expect(params[0]).toBe(60585)
    expect(params).toContain('com')
    expect(sql).not.toContain('type_zone')
  })

  it('verdict spike 17-3 : PAS de colonne jour, PAS de gn_synthese', () => {
    const { sql } = buildObservationsFiltrablesAggQuery([entry('com')], 'cd_ref', 1)
    expect(sql.toLowerCase()).not.toContain('jour')
    expect(sql).not.toContain('gn_synthese')
    expect(sql).not.toContain('taxref') // pas de re-jointure TaxRef côté route (AC-2.2)
  })
})

describe('buildObservationsFiltrablesAggQuery — pnr/rnn (type_zone positionnel)', () => {
  it('discrimine observatoire_protection par type_zone en $N (jamais interpolé)', () => {
    const { sql, params } = buildObservationsFiltrablesAggQuery([entry('pnr')], 'cd_ref', 1)
    expect(sql).toContain('web.observatoire_protection')
    expect(sql).toMatch(/type_zone = \$\d/)
    expect(sql).not.toContain("'PNR'")
    expect(params).toContain('PNR')
  })
})

describe('buildObservationsFiltrablesAggQuery — UNION ALL multi-types (taxon supra)', () => {
  it('assemble toute la whitelist : lb_nom en $1 partagé, whereCol whitelisté interpolé', () => {
    const { sql, params } = buildObservationsFiltrablesAggQuery(
      resolveBreakdownEntries(),
      'famille',
      'Paridae'
    )
    // 7 branches → 6 séparateurs
    expect(sql.match(/UNION ALL/g) ?? []).toHaveLength(6)
    expect(sql).toContain('WHERE famille = $1')
    expect(params[0]).toBe('Paridae')
    expect(params).toContain('PNR')
    expect(params).toContain('RNN')
    for (const name of [
      'web.observatoire_commune',
      'web.observatoire_znieff',
      'web.observatoire_ens',
      'web.observatoire_protection',
      'web.observatoire_epci',
      'web.observatoire_mailles',
    ]) {
      expect(sql).toContain(name)
    }
  })
})

describe('buildObservationsFiltrablesGardeQuery — garde nb_obs cheap (AC-2.3)', () => {
  it('SUM(nb_obs) + MIN/MAX(an_obs) sur la VM grain fin, périmètre en $1', () => {
    const sql = buildObservationsFiltrablesGardeQuery(getTerritoireConfig('com')!.vm, 'cd_ref')
    expect(sql).toContain('COALESCE(SUM(nb_obs), 0)::bigint AS nb_obs')
    expect(sql).toContain('MIN(an_obs)::int')
    expect(sql).toContain('MAX(an_obs)::int')
    expect(sql).toContain('web.observatoire_commune')
    expect(sql).toContain('WHERE cd_ref = $1')
    // garde mono-VM : pas d'UNION (cheap, connu avant le gros fetch)
    expect(sql).not.toContain('UNION')
  })

  it('garde taxon : whereCol whitelisté (RANG_COL) interpolé', () => {
    const sql = buildObservationsFiltrablesGardeQuery(getTerritoireConfig('com')!.vm, 'famille')
    expect(sql).toContain('WHERE famille = $1')
  })
})

describe('mapObservationFiltrableRows', () => {
  it('coerce bigint (string) → number, null nom_zone → "", conserve cd_ref + taxo', () => {
    const rows = mapObservationFiltrableRows([
      {
        type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020,
        mois_obs: 6, cd_ref: '60585', nom_valide: 'Parus major', nom_vern: 'Mésange charbonnière',
        group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Paridae',
        classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: '142',
      },
      {
        type_territoire: 'mailles', code_zone: 'M10', nom_zone: null, an_obs: '2021',
        mois_obs: '7', cd_ref: '60585', nom_valide: null, nom_vern: null, group1_inpn: null,
        group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 9,
      },
    ])
    expect(rows[0]).toEqual({
      type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 6,
      // [backlog-comptage-especes-rangs-supra] `cd_ref_sp` est REPORTÉ TEL QUEL — le
      // mapper ne replie plus. Une ligne sans la colonne reste `undefined` (repli gracieux
      // appliqué en aval par `especeKey`), une ligne à `null` reste `null` (pas une espèce).
      // Le repli d'origine `?? cd_ref` aplatissait les deux et recomptait les genres.
      cd_ref: '60585', cd_ref_sp: undefined, nom_valide: 'Parus major', nom_vern: 'Mésange charbonnière',
      group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Paridae',
      classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: 142,
    })
    expect(rows[1].nom_zone).toBe('')
    expect(rows[1].an_obs).toBe(2021)
    expect(rows[1].nb_obs).toBe(9)
    expect(rows[1].cd_ref).toBe('60585')
  })

  it('cd_ref_sp NULL (taxon au genre/famille) survit au mapping — jamais replié sur cd_ref', () => {
    const rows = mapObservationFiltrableRows([
      {
        type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020,
        mois_obs: 6, cd_ref: '60295', cd_ref_sp: null, nom_valide: 'Chiroptera', nom_vern: null,
        group1_inpn: null, group2_inpn: null, ordre: 'Chiroptera', famille: null,
        classe: 'Mammalia', phylum: 'Chordata', regne: 'Animalia', nb_obs: 1930,
      },
    ])
    expect(rows[0].cd_ref_sp).toBeNull()
    // ⚠️ AC4/D4 — ses 1 930 observations restent dans le produit, intactes.
    expect(rows[0].nb_obs).toBe(1930)
  })

  it('cd_ref_sp valeur (SSES → espèce parente) transporté sans altération', () => {
    const rows = mapObservationFiltrableRows([
      {
        type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020,
        mois_obs: 6, cd_ref: '971792', cd_ref_sp: '971791', nom_valide: null, nom_vern: null,
        group1_inpn: null, group2_inpn: null, ordre: null, famille: null,
        classe: null, phylum: null, regne: null, nb_obs: 3,
      },
    ])
    expect(rows[0].cd_ref_sp).toBe('971791')
  })
})

describe('composeStatutsParEspece — lookup keyed cd_ref (forme normalisée)', () => {
  const statutRows: TaxonStatutRow[] = [
    { cd_ref: 100, cd_type_statut: 'LRN', code_statut: 'CR', label_statut: 'En danger critique', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
    { cd_ref: 200, cd_type_statut: 'ZDET', code_statut: 'D', label_statut: 'Déterminante', cd_sig: null, lb_type_statut: 'ZNIEFF', regroupement_type: 'ZNIEFF' },
    { cd_ref: 200, cd_type_statut: 'PN', code_statut: 'Art. 3', label_statut: 'Protégée', cd_sig: null, lb_type_statut: 'Protection', regroupement_type: 'Protection nationale' },
  ]

  it('regroupe par cd_ref et classe via classifyStatuts (zéro répétition par ligne)', () => {
    const out = composeStatutsParEspece(statutRows)
    // Story `backlog-statuts-s2` — la PORTÉE de la ligne retenue voyage désormais avec son code
    // (`lrTypeStatut`/`lrCdSig`) : sans elle, l'axe de filtre ne peut pas dire de quelle Liste
    // Rouge il parle. `null` quand il n'y a aucune ligne LR retenue (cd_ref 200).
    expect(out).toEqual({
      '100': { lrCode: 'CR', lrTypeStatut: 'LRN', lrCdSig: null, protege: false, znieff: false },
      '200': { lrCode: null, lrTypeStatut: null, lrCdSig: null, protege: true, znieff: true },
    })
  })

  it('statuts vides → lookup vide', () => {
    expect(composeStatutsParEspece([])).toEqual({})
  })
})

describe('buildAggregateETag — proxy refresh-VM (AC-2.4)', () => {
  it('déterministe pour un périmètre + agrégats identiques', () => {
    const a = buildAggregateETag(['cd_ref', 60585, 1247, 1998, 2025])
    const b = buildAggregateETag(['cd_ref', 60585, 1247, 1998, 2025])
    expect(a).toBe(b)
    expect(a).toMatch(/^W\/"[0-9a-z]+"$/)
  })

  it('change quand nb_obs change (REFRESH VM)', () => {
    const before = buildAggregateETag(['cd_ref', 60585, 1247, 1998, 2025])
    const after = buildAggregateETag(['cd_ref', 60585, 1300, 1998, 2025])
    expect(before).not.toBe(after)
  })

  it('change quand le périmètre change (espèce ≠ taxon)', () => {
    expect(buildAggregateETag(['cd_ref', 60585, 1, 2000, 2025]))
      .not.toBe(buildAggregateETag(['famille', 'Paridae', 1, 2000, 2025]))
  })
})

describe('DONNEES_TROP_VOLUMINEUSES_THRESHOLD', () => {
  it('seuil nb_obs calé > témoin Phylloscopidae (51 208), dégrade Paridae (121 429)', () => {
    expect(DONNEES_TROP_VOLUMINEUSES_THRESHOLD).toBe(60_000)
    expect(51_208).toBeLessThan(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
    expect(121_429).toBeGreaterThanOrEqual(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
  })
})
