// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC3/AC4/AC6 — routes media (story 13-3).
 *   - /api/especes/[cd_ref]/media              (serving espèce + flag tenant)
 *   - /api/taxons/[rang]/[cd_ref]/media         (espèce représentative D4 + flag)
 *
 * Mock `pool.query` (`vi.mock('@/lib/db')`) + `getPhotosNcAllowed` (`vi.mock`
 * `@/lib/adminConfig`). Vérifie : validation cd_ref / rang, requête paramétrée +
 * `vm()`, flag tenant (NC autorisé → toutes / NC masqué → commerciales seules /
 * absent→true par défaut du mock), photos absentes (200 `[]`), espèce représentative
 * résolue puis ses photos, et fallback gracieux table/catalogue absent (42P01 /
 * 42703 → `[]`, pas de 500), 500 générique sans fuite.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/adminConfig', () => ({ getPhotosNcAllowed: vi.fn() }))

import pool from '@/lib/db'
import { getPhotosNcAllowed } from '@/lib/adminConfig'
import { GET as getEspece } from '../especes/[cd_ref]/media/route'
import { GET as getTaxon } from '../taxons/[rang]/[cd_ref]/media/route'

const mockQuery = vi.mocked(pool.query)
const mockNc = vi.mocked(getPhotosNcAllowed)

beforeEach(() => {
  mockQuery.mockReset()
  mockNc.mockReset()
  mockNc.mockResolvedValue(true) // défaut AuRA (NC autorisé)
})

function callEspece(cdRef: string) {
  const url = `http://localhost/api/especes/${cdRef}/media`
  return getEspece(new Request(url), { params: Promise.resolve({ cd_ref: cdRef }) })
}

function callTaxon(rang: string, cdRef: string) {
  const url = `http://localhost/api/taxons/${rang}/${cdRef}/media`
  return getTaxon(new Request(url), { params: Promise.resolve({ rang, cd_ref: cdRef }) })
}

// Lignes DB (déjà triées rang ASC par le SQL) : 2 commerciales + 1 NC.
const dbRows = [
  { url: 'a/medium.jpg', license: 'cc0', attribution: '(c) A', author: 'A', source_url: 'https://www.inaturalist.org/photos/1' },
  { url: 'b/medium.jpg', license: 'cc-by-nc', attribution: '(c) B', author: 'B', source_url: 'https://www.inaturalist.org/photos/2' },
  { url: 'c/medium.jpg', license: 'cc-by-sa', attribution: '(c) C', author: 'C', source_url: 'https://www.inaturalist.org/photos/3' },
]

// ─────────────────────────── Route espèce (AC3) ─────────────────────────────

describe('GET /api/especes/[cd_ref]/media', () => {
  it('cd_ref non numérique → 400, aucune requête', async () => {
    const res = await callEspece('abc')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('NC autorisé → toutes les photos + requête paramétrée vm()', async () => {
    mockQuery.mockResolvedValueOnce({ rows: dbRows } as never)
    const res = await callEspece('60585')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.photos).toHaveLength(3)
    expect(body.photos[0]).toEqual({
      url: 'a/medium.jpg',
      license: 'cc0',
      attribution: '(c) A',
      author: 'A',
      source_url: 'https://www.inaturalist.org/photos/1',
    })
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('web.taxon_media')
    expect(sql).toContain('WHERE cd_ref = $1')
    expect(sql).toContain('ORDER BY rang ASC')
    expect(params).toEqual([60585])
  })

  it('NC masqué (flag false) → seules les commerciales (cc0/cc-by/cc-by-sa)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: dbRows } as never)
    mockNc.mockResolvedValue(false)
    const res = await callEspece('60585')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.photos.map((p: { license: string }) => p.license)).toEqual(['cc0', 'cc-by-sa'])
  })

  it('aucune photo → 200 { photos: [] }', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const res = await callEspece('99999')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ photos: [] })
  })

  it('table absente (42P01 instance non seedée) → 200 { photos: [] }', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('relation "web.taxon_media" does not exist'), { code: '42P01' })
    )
    const res = await callEspece('60585')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ photos: [] })
  })

  it('colonne absente (42703) → 200 { photos: [] }', async () => {
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('column does not exist'), { code: '42703' }))
    const res = await callEspece('60585')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ photos: [] })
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

// ─────────────────────── Route taxon supra (AC4, D4) ────────────────────────

describe('GET /api/taxons/[rang]/[cd_ref]/media', () => {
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

  it('espèce représentative résolue → ses photos (2 requêtes paramétrées, vm() x2)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ cd_ref: 777 }] } as never) // représentative
      .mockResolvedValueOnce({ rows: dbRows } as never) // ses photos
    const res = await callTaxon('famille', '186212')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.photos).toHaveLength(3)

    const [repSql, repParams] = mockQuery.mock.calls[0]
    expect(repSql).toContain('web.observatoire_especes_catalogue')
    expect(repSql).toContain('WHERE cd_ref_famille = $1')
    expect(repSql).toContain('ORDER BY nb_obs DESC')
    expect(repParams).toEqual([186212])

    const [mediaSql, mediaParams] = mockQuery.mock.calls[1]
    expect(mediaSql).toContain('web.taxon_media')
    expect(mediaParams).toEqual([777]) // cd_ref de l'espèce représentative
  })

  it('NC masqué → commerciales seules sur l\'espèce représentative', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ cd_ref: 777 }] } as never)
      .mockResolvedValueOnce({ rows: dbRows } as never)
    mockNc.mockResolvedValue(false)
    const res = await callTaxon('classe', '186')
    const body = await res.json()
    expect(body.photos.map((p: { license: string }) => p.license)).toEqual(['cc0', 'cc-by-sa'])
  })

  it('aucune espèce représentative (catalogue vide) → 200 { photos: [] }, 1 seule requête', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const res = await callTaxon('ordre', '1')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ photos: [] })
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('VM catalogue OU table media absente (42P01) → 200 { photos: [] }', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('relation "web.observatoire_especes_catalogue" does not exist'), {
        code: '42P01',
      })
    )
    const res = await callTaxon('famille', '186212')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ photos: [] })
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
