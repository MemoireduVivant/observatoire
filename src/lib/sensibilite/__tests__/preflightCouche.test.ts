// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le pré-vol de la couche (`scripts/sensibilite/preflight_couche.ts`) se joue sur la base d'un
 * gestionnaire : son garde-fou ne laisse passer que des lectures et des objets temporaires.
 */
import { describe, it, expect } from 'vitest'
import { instructionPermise } from '../../../../scripts/sensibilite/preflight_couche'

describe('pré-vol : garde-fou de lecture', () => {
  it.each([
    'SELECT 1',
    'WITH x AS (SELECT 1) SELECT * FROM x',
    'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT 1',
    "SET work_mem = '256MB'",
    'CREATE TEMP TABLE sp_x AS SELECT 1',
    'CREATE INDEX ON pg_temp.sp_x USING gist (geom)',
    'ANALYZE pg_temp.sp_x',
  ])('accepte : %s', (sql) => {
    expect(instructionPermise(sql)).toBe(true)
  })

  it.each([
    'CREATE TABLE web.x AS SELECT 1',
    'CREATE INDEX ON gn_synthese.synthese (cd_nom)',
    'ANALYZE gn_synthese.synthese',
    'INSERT INTO web.admin_config VALUES (1)',
    'DELETE FROM gn_synthese.synthese',
    'SELECT 1; DROP TABLE web.admin_config',
    'DROP TABLE pg_temp.sp_x',
  ])('refuse : %s', (sql) => {
    expect(instructionPermise(sql)).toBe(false)
  })
})
