// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC3/AC6 — route /api/taxons/[rang]/[cd_ref]/description (prep-postepic10-11).
 *
 * Mock `pool.query` via `vi.mock('@/lib/db')`. Vérifie : validation rang
 * (whitelist descriptible : supra + espece, refus genre) + cd_ref, requête
 * paramétrée (cd_ref $1, rang $2 — jamais interpolés), multi-tenant `vm()`,
 * description présente / absente (200 `{ description: null }`), et **fallback
 * gracieux** table absente (42P01 → null, pas de 500).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { GET as getDescription } from '../[rang]/[cd_ref]/description/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => { mockQuery.mockReset() })

function callRoute(rang: string, cdRef: string) {
  const url = `http://localhost/api/taxons/${rang}/${cdRef}/description`
  return getDescription(new Request(url), {
    params: Promise.resolve({ rang, cd_ref: cdRef }),
  })
}

const dbRow = {
  description: 'Le lion est une espèce de félin.',
  source: 'wikipedia_fr',
  source_url: 'https://fr.wikipedia.org/wiki/Lion',
  nom_scientifique: 'Panthera leo',
  wikidata_qid: 'Q140',
  date_geo_ma: null,
  date_geo_ma_end: null,
  date_geo_label: null,
}

describe('GET /api/taxons/[rang]/[cd_ref]/description — validation', () => {
  it('refuse un rang non descriptible (genre) → 400, aucune requête', async () => {
    const res = await callRoute('genre', '60585')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('rang invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('accepte rang=espece (la table porte des lignes espèce)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [dbRow] } as never)
    const res = await callRoute('espece', '60585')
    expect(res.status).toBe(200)
  })

  it('refuse un cd_ref non numérique → 400, aucune requête', async () => {
    const res = await callRoute('famille', 'abc')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/description — serving', () => {
  it('description présente → 200 + payload mappé', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [dbRow] } as never)
    const res = await callRoute('espece', '60585')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({
      description: 'Le lion est une espèce de félin.',
      source: 'wikipedia_fr',
      source_url: 'https://fr.wikipedia.org/wiki/Lion',
      nom_scientifique: 'Panthera leo',
      wikidata_qid: 'Q140',
      date_geo_ma: null,
      date_geo_ma_end: null,
      date_geo_label: null,
    })
  })

  it('rang supra avec date géo : numeric pg (string) → number dans le payload (plage)', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ ...dbRow, nom_scientifique: 'Felidae', date_geo_ma: '56', date_geo_ma_end: '33.9', date_geo_label: 'Éocène' }],
    } as never)
    const res = await callRoute('famille', '186212')
    const body = await res.json()
    expect(body.date_geo_ma).toBe(56)
    expect(body.date_geo_ma_end).toBe(33.9)
    expect(body.date_geo_label).toBe('Éocène')
  })

  it('description absente (0 ligne) → 200 { description: null }', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const res = await callRoute('espece', '99999')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ description: null })
  })

  it('requête paramétrée : cd_ref $1 + rang $2, vm() multi-tenant, pas d\'interpolation', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [dbRow] } as never)
    await callRoute('famille', '60630')
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('web.taxon_descriptions')
    expect(sql).toContain('WHERE cd_ref = $1 AND rang = $2')
    expect(params).toEqual([60630, 'famille'])
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/description — fallback gracieux', () => {
  it('table absente (42P01 instance non seedée) → 200 { description: null }, pas de 500', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('relation "web.taxon_descriptions" does not exist'), { code: '42P01' })
    )
    const res = await callRoute('espece', '60585')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ description: null })
  })

  it('colonne absente (42703) → 200 { description: null } (schéma partiel)', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('column does not exist'), { code: '42703' })
    )
    const res = await callRoute('classe', '186')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ description: null })
  })

  it('erreur DB non-undefined → 500 générique sans fuite SQL', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('connection refused: secret-host:5432'), { code: '08006' })
    )
    const res = await callRoute('espece', '60585')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
