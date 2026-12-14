// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC6 — lib SQL **pure** de l'UNION cross-VM territoires (story 15-5).
 *
 * Vérifie, sans aucune DB : assemblage UNION ALL depuis la whitelist
 * `getTerritoireConfig` (jamais le param HTTP), `vm()` multi-tenant (jamais
 * `web.*` hardcodé), `GROUP BY … SUM(nb_obs)` (D8), périmètre `$1` partagé,
 * `type_territoire` + `type_zone` (pnr/rnn) en paramètres **positionnels**, le
 * wrapper `COUNT(*)`, et le mapping des lignes brutes.
 */
import { describe, it, expect } from 'vitest'
import {
  buildTerritoiresAggQuery,
  buildTerritoiresCountQuery,
  mapTerritoireRows,
  resolveBreakdownEntries,
  TERRITOIRES_TOO_LARGE_THRESHOLD,
  type BreakdownEntry,
} from '../territoiresQuery'
import { getTerritoireConfig, TERRITOIRE_ORDER } from '../../territoireConfig'

function entry(type: string): BreakdownEntry {
  return { type, config: getTerritoireConfig(type)! }
}

describe('resolveBreakdownEntries', () => {
  it('retourne tous les types whitelistés dans l’ordre canonique', () => {
    const entries = resolveBreakdownEntries()
    expect(entries.map((e) => e.type)).toEqual(TERRITOIRE_ORDER)
    expect(entries).toHaveLength(7)
  })
})

describe('buildTerritoiresAggQuery — branche unique (espèce, com)', () => {
  it('agrège la VM commune via vm(), périmètre cd_ref en $1', () => {
    const { sql, params } = buildTerritoiresAggQuery([entry('com')], 'cd_ref', 60585)
    // vm() multi-tenant, jamais hardcodé hors résolution de schéma
    expect(sql).toContain('web.observatoire_commune')
    expect(sql).toContain('insee::text')
    expect(sql).toContain('MAX(nom_commune)')
    expect(sql).toContain('WHERE cd_ref = $1')
    expect(sql).toContain('GROUP BY insee, an_obs, mois_obs')
    // enveloppe agrégée D8
    expect(sql).toContain('SUM(nb_obs)::bigint AS nb_obs')
    expect(sql).toContain('GROUP BY type_territoire, code_zone, nom_zone, an_obs, mois_obs')
    // périmètre $1 partagé + type_territoire positionnel
    expect(params[0]).toBe(60585)
    expect(params).toContain('com')
    // pas de type_zone pour com
    expect(sql).not.toContain('type_zone')
  })
})

describe('buildTerritoiresAggQuery — pnr/rnn (type_zone positionnel)', () => {
  it('discrimine observatoire_protection par type_zone en $N (jamais interpolé)', () => {
    const { sql, params } = buildTerritoiresAggQuery([entry('pnr')], 'cd_ref', 1)
    expect(sql).toContain('web.observatoire_protection')
    // type_zone = $N positionnel, valeur 'PNR' dans params (pas dans le SQL)
    expect(sql).toMatch(/type_zone = \$\d/)
    expect(sql).not.toContain("'PNR'")
    expect(params).toContain('PNR')
    expect(params[0]).toBe(1)
  })

  it('rnn porte sa propre valeur type_zone positionnelle', () => {
    const { params } = buildTerritoiresAggQuery([entry('rnn')], 'cd_ref', 1)
    expect(params).toContain('RNN')
  })
})

describe('buildTerritoiresAggQuery — UNION ALL multi-types (taxon supra)', () => {
  it('assemble toute la whitelist : UNION ALL, lb_nom en $1 partagé, pnr+rnn distincts', () => {
    const { sql, params } = buildTerritoiresAggQuery(
      resolveBreakdownEntries(),
      'famille',
      'Paridae'
    )
    // 7 branches → 6 séparateurs UNION ALL
    expect(sql.match(/UNION ALL/g) ?? []).toHaveLength(6)
    // périmètre taxon : whereCol whitelisté interpolé, valeur en $1
    expect(sql).toContain('WHERE famille = $1')
    expect(params[0]).toBe('Paridae')
    // pnr ET rnn présents, chacun avec sa valeur type_zone
    expect(params).toContain('PNR')
    expect(params).toContain('RNN')
    // toutes les VMs via vm()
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

describe('buildTerritoiresCountQuery', () => {
  it('enveloppe l’UNION agrégée dans COUNT(*) en réutilisant les mêmes params', () => {
    const agg = buildTerritoiresAggQuery([entry('com')], 'cd_ref', 60585)
    const count = buildTerritoiresCountQuery([entry('com')], 'cd_ref', 60585)
    expect(count.sql.startsWith('SELECT COUNT(*)::bigint AS count FROM (')).toBe(true)
    expect(count.sql).toContain(agg.sql)
    expect(count.params).toEqual(agg.params)
  })
})

describe('mapTerritoireRows', () => {
  it('coerce bigint (string) → number et null nom_zone → ""', () => {
    const rows = mapTerritoireRows([
      { type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 6, nb_obs: '142' },
      { type_territoire: 'mailles', code_zone: 'M10', nom_zone: null, an_obs: '2021', mois_obs: '7', nb_obs: 9 },
    ])
    expect(rows[0]).toEqual({
      type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 6, nb_obs: 142,
    })
    expect(rows[1].nom_zone).toBe('')
    expect(rows[1].an_obs).toBe(2021)
    expect(rows[1].nb_obs).toBe(9)
  })
})

describe('TERRITOIRES_TOO_LARGE_THRESHOLD', () => {
  it('seuil figé ~100k (D8/AC7)', () => {
    expect(TERRITOIRES_TOO_LARGE_THRESHOLD).toBe(100_000)
  })
})
