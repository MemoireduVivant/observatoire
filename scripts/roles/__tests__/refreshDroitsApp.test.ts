// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Assertion de fin de refresh (story `backlog-sensibilite-6a`, AC4) : le bloc `$droits_app$` de
 * `scripts/refresh_all_web_mv.sql` vérifie chaque VM que le script bascule, ni plus ni moins, plus
 * le journal des bascules. Depuis la bascule (story `backlog-sensibilite-4`), il lit la liste des
 * VMs dans `pg_temp.bascule_vms`, posée par le bloc généré : une seule liste, `VMS_BASCULEES`.
 * Son comportement contre un vrai PostgreSQL (passe, puis lève quand un droit manque) est prouvé
 * par `scripts/roles/harnais_roles.ts`, étape 6.
 */
import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { blocDroitsApp } from '../harnais_roles'
import { sansMetaPsql } from '../matrice'
import { VMS_BASCULEES, sqlListeBascule } from '../../vms/bascule'

const sql = fs.readFileSync(path.resolve(__dirname, '../../refresh_all_web_mv.sql'), 'utf8')

describe('assertion des droits du compte application en fin de refresh', () => {
  const bloc = blocDroitsApp(sql)

  it('vérifie exactement les VMs basculées, plus le journal', () => {
    expect(VMS_BASCULEES.length).toBeGreaterThan(10)
    expect(bloc).toContain('FROM pg_temp.bascule_vms')
    expect(bloc).toContain("'journal_bascule_vms'")
    expect(sql).toContain(sqlListeBascule())
    const posees = [...sqlListeBascule().matchAll(/\(\d+, '(\w+)'\)/g)].map((m) => m[1])
    expect(posees).toEqual([...VMS_BASCULEES])
  })

  it('vient après le renommage, nomme le rôle {base}_app et ne bloque pas une base à compte unique', () => {
    expect(sql.indexOf('DO $droits_app$')).toBeGreaterThan(sql.indexOf('DO $renommage$'))
    expect(sql.indexOf('DO $renommage$')).toBeGreaterThan(sql.indexOf(sqlListeBascule()))
    expect(bloc).toContain("current_database() || '_app'")
    expect(bloc).toMatch(/RAISE NOTICE[^;]*absent[^;]*;\s*RETURN;/)
    expect(bloc).toContain("has_table_privilege(role_app, 'web.' || v.vm, 'SELECT')")
    expect(bloc).toContain('RAISE EXCEPTION')
  })

  it('sansMetaPsql retire les méta-commandes psql, rien d’autre', () => {
    expect(sansMetaPsql("\\set ON_ERROR_STOP on\nSELECT 1;\n  \\echo x\nSELECT '\\\\';")).toBe("SELECT 1;\nSELECT '\\\\';")
  })
})
