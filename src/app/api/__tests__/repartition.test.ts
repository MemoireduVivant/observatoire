// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC3/AC4/AC6 — routes répartition (story 13-2).
 *   - /api/especes/[cd_ref]/repartition          (serving espèce)
 *   - /api/taxons/[rang]/[cd_ref]/repartition     (serving taxon supra agrégé)
 *
 * Mock `pool.query` via `vi.mock('@/lib/db')`. Vérifie : validation cd_ref / rang,
 * requête paramétrée + `vm()` multi-tenant, pays présents / absents (200 `[]`),
 * tri nb_occ DESC porté par le SQL, et fallback gracieux table/catalogue absent
 * (42P01 / 42703 → `[]`, pas de 500), 500 générique sans fuite.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { GET as getEspece } from '../especes/[cd_ref]/repartition/route'
import { GET as getTaxon } from '../taxons/[rang]/[cd_ref]/repartition/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
})

function callEspece(cdRef: string) {
  const url = `http://localhost/api/especes/${cdRef}/repartition`
  return getEspece(new Request(url), { params: Promise.resolve({ cd_ref: cdRef }) })
}

function callTaxon(rang: string, cdRef: string) {
  const url = `http://localhost/api/taxons/${rang}/${cdRef}/repartition`
  return getTaxon(new Request(url), { params: Promise.resolve({ rang, cd_ref: cdRef }) })
}

const dbRows = [
  { country_code: 'FR', nb_occ: 1200 },
  { country_code: 'DE', nb_occ: 350 },
]

// ─────────────────────────── Route espèce (AC3) ─────────────────────────────

describe('GET /api/especes/[cd_ref]/repartition', () => {
  it('cd_ref non numérique → 400, aucune requête', async () => {
    const res = await callEspece('abc')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('pays présents → 200 { pays, nb_pays } + requête paramétrée vm()', async () => {
    mockQuery.mockResolvedValueOnce({ rows: dbRows } as never)
    const res = await callEspece('60585')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      pays: [
        { country_code: 'FR', nb_occ: 1200 },
        { country_code: 'DE', nb_occ: 350 },
      ],
      nb_pays: 2,
    })
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('web.taxon_repartition')
    expect(sql).toContain('WHERE cd_ref = $1')
    expect(sql).toContain('ORDER BY nb_occ DESC')
    expect(params).toEqual([60585])
  })

  it('aucune ligne → 200 { pays: [], nb_pays: 0 }', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const res = await callEspece('99999')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ pays: [], nb_pays: 0 })
  })

  it('table absente (42P01 instance non seedée) → 200 { pays: [], nb_pays: 0 }', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('relation "web.taxon_repartition" does not exist'), { code: '42P01' })
    )
    const res = await callEspece('60585')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ pays: [], nb_pays: 0 })
  })

  it('colonne absente (42703) → 200 { pays: [], nb_pays: 0 }', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('column does not exist'), { code: '42703' })
    )
    const res = await callEspece('60585')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ pays: [], nb_pays: 0 })
  })

  it('erreur DB non-undefined → 500 générique sans fuite', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('connection refused: secret-host:5432'), { code: '08006' })
    )
    const res = await callEspece('60585')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})

// ─────────────────────── Route taxon supra agrégée (AC4) ────────────────────

describe('GET /api/taxons/[rang]/[cd_ref]/repartition', () => {
  it('refuse un rang non supra (espece) → 400, aucune requête', async () => {
    const res = await callTaxon('espece', '60585')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('rang invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('refuse un rang non supra (genre) → 400', async () => {
    const res = await callTaxon('genre', '60585')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('cd_ref non numérique → 400, aucune requête', async () => {
    const res = await callTaxon('famille', 'abc')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('agrégation présente → 200 + requête paramétrée cd_ref_{rang} $1, vm() x2', async () => {
    mockQuery.mockResolvedValueOnce({ rows: dbRows } as never)
    const res = await callTaxon('famille', '186212')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      pays: [
        { country_code: 'FR', nb_occ: 1200 },
        { country_code: 'DE', nb_occ: 350 },
      ],
      nb_pays: 2,
    })
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('web.observatoire_especes_catalogue')
    expect(sql).toContain('web.taxon_repartition')
    expect(sql).toContain('WHERE c.cd_ref_famille = $1')
    expect(sql).toContain('SUM(r.nb_occ)::int')
    expect(params).toEqual([186212])
  })

  it('SUM bigint→int renvoyé en number même si pg renvoie string', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ country_code: 'FR', nb_occ: '4200' }] } as never)
    const res = await callTaxon('classe', '186')
    const body = await res.json()
    expect(body.pays[0].nb_occ).toBe(4200)
  })

  it('aucune ligne → 200 { pays: [], nb_pays: 0 }', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const res = await callTaxon('ordre', '1')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ pays: [], nb_pays: 0 })
  })

  it('VM catalogue OU table répartition absente (42P01) → 200 { pays: [], nb_pays: 0 }', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('relation "web.observatoire_especes_catalogue" does not exist'), {
        code: '42P01',
      })
    )
    const res = await callTaxon('famille', '186212')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ pays: [], nb_pays: 0 })
  })

  it('colonne absente (42703) → 200 { pays: [], nb_pays: 0 }', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('column "cd_ref_famille" does not exist'), { code: '42703' })
    )
    const res = await callTaxon('famille', '186212')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ pays: [], nb_pays: 0 })
  })

  it('erreur DB non-undefined → 500 générique sans fuite', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('connection refused: secret-host:5432'), { code: '08006' })
    )
    const res = await callTaxon('famille', '186212')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
