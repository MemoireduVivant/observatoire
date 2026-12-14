// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC12 — route /api/especes/[cd_ref]/mailles (Story 8-7).
 *
 * Vérifie validation cd_ref, JOIN geom_simplified area_type_code='M10', usage
 * de `vm()` (multi-tenant), gating `USE_GEOM_SIMPLIFIED=false`, et fallback
 * gracieux quand la VM mailles est absente (instance sans mailles).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

// Default mock — USE_GEOM_SIMPLIFIED=true (cas nominal). Le test 501 ré-mocke.
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/dbSchema', () => ({
  vm: (name: string) => `web.${name}`,
  USE_GEOM_SIMPLIFIED: true,
}))

import pool from '@/lib/db'
import { GET as getMailles } from '../[cd_ref]/mailles/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => { mockQuery.mockReset() })

const mailleRow = (code: string, nb: number, polygon = sampleGeom()) => ({
  code_zone: code,
  nb_obs: nb,
  geometry: polygon,
})

function sampleGeom(): GeoJSON.Polygon {
  return {
    type: 'Polygon',
    coordinates: [[[2.0, 50.0], [2.1, 50.0], [2.1, 50.1], [2.0, 50.1], [2.0, 50.0]]],
  }
}

function callRoute(cdRef: string) {
  return getMailles(new Request(`http://localhost/api/especes/${cdRef}/mailles`), {
    params: Promise.resolve({ cd_ref: cdRef }),
  })
}

describe('GET /api/especes/[cd_ref]/mailles — validation', () => {
  it('retourne 400 quand cd_ref est non numérique', async () => {
    const res = await callRoute('abc')
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 quand cd_ref dépasse la borne haute', async () => {
    const res = await callRoute('10000000')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('GET /api/especes/[cd_ref]/mailles — payload GeoJSON', () => {
  it('retourne 200 avec FeatureCollection structurée', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [mailleRow('M10E03N42', 42), mailleRow('M10E04N42', 17)],
    } as never)

    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.type).toBe('FeatureCollection')
    expect(body.features).toHaveLength(2)
    expect(body.features[0].properties).toEqual({ code: 'M10E03N42', nb_obs: 42 })
    expect(body.features[0].geometry.type).toBe('Polygon')
  })

  it('convertit nb_obs string→number (SUM::bigint renvoyé en string par pg)', async () => {
    // node-postgres renvoie les colonnes ::bigint (int8) en string. La route
    // doit les convertir via toNumber() sinon properties.nb_obs reste une string
    // et casse l'expression MapLibre `['step', ['get','nb_obs'], …]`.
    mockQuery.mockResolvedValueOnce({
      rows: [{ code_zone: 'M10E03N42', nb_obs: '4200', geometry: sampleGeom() }],
    } as never)
    const res = await callRoute('60630')
    const body = await res.json()
    expect(body.features[0].properties.nb_obs).toBe(4200)
    expect(typeof body.features[0].properties.nb_obs).toBe('number')
  })

  it('FeatureCollection vide quand cd_ref valide mais 0 maille', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.features).toEqual([])
  })

  it('filtre les lignes sans géométrie', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        mailleRow('M10E03N42', 42),
        { code_zone: 'M10E04N42', nb_obs: 17, geometry: null },
      ],
    } as never)
    const res = await callRoute('60630')
    const body = await res.json()
    expect(body.features).toHaveLength(1)
    expect(body.features[0].properties.code).toBe('M10E03N42')
  })

  it('header Cache-Control CACHE_AGGREGATES (public + max-age=86400)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const res = await callRoute('60630')
    const cacheControl = res.headers.get('Cache-Control')
    expect(cacheControl).toContain('public')
    expect(cacheControl).toContain('max-age=86400')
  })
})

describe('GET /api/especes/[cd_ref]/mailles — SQL multi-tenant', () => {
  it('utilise vm() pour observatoire_mailles ET geom_simplified', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    await callRoute('60630')
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('web.observatoire_mailles')
    expect(sql).toContain('web.geom_simplified')
    expect(params).toEqual([60630])
  })

  it("JOIN geom_simplified contraint sur area_type_code = 'M10'", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    await callRoute('60630')
    const [sql] = mockQuery.mock.calls[0]
    expect(sql).toContain("g.area_type_code = 'M10'")
    expect(sql).toContain('g.area_code = agg.code_zone')
  })

  it('paramétrage cd_ref via $1 + GROUP BY + ORDER BY nb_obs DESC', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    await callRoute('60630')
    const [sql] = mockQuery.mock.calls[0]
    expect(sql).toContain('cd_ref = $1')
    expect(sql).toContain('GROUP BY')
    expect(sql).toContain('ORDER BY')
  })
})

describe('GET /api/especes/[cd_ref]/mailles — fallback multi-tenant gracieux', () => {
  it('VM observatoire_mailles absente (code 42P01) → 200 features=[] gracieux', async () => {
    const pgError = Object.assign(new Error('relation "web.observatoire_mailles" does not exist'), {
      code: '42P01',
    })
    mockQuery.mockRejectedValueOnce(pgError)

    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.type).toBe('FeatureCollection')
    expect(body.features).toEqual([])
  })

  it('VM geom_simplified absente (code 42P01) → 200 features=[] gracieux', async () => {
    const pgError = Object.assign(new Error('relation "web.geom_simplified" does not exist'), {
      code: '42P01',
    })
    mockQuery.mockRejectedValueOnce(pgError)

    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.features).toEqual([])
  })
})

describe('GET /api/especes/[cd_ref]/mailles — erreurs', () => {
  it('retourne 500 générique sans fuiter le détail SQL (erreur non liée à VM absente)', async () => {
    mockQuery.mockRejectedValue(new Error('DB connection refused: secret-host:5432'))
    const res = await callRoute('60630')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})

// AC2 — USE_GEOM_SIMPLIFIED=false → 501
// Le const est lu au module load via le mock ci-dessus. On utilise vi.doMock
// + dynamic import pour isoler ce scénario sans casser les autres tests.
describe('GET /api/especes/[cd_ref]/mailles — USE_GEOM_SIMPLIFIED gating', () => {
  it('retourne 501 quand USE_GEOM_SIMPLIFIED=false', async () => {
    vi.resetModules()
    vi.doMock('@/lib/db', () => ({ default: { query: vi.fn() } }))
    vi.doMock('@/lib/dbSchema', () => ({
      vm: (name: string) => `web.${name}`,
      USE_GEOM_SIMPLIFIED: false,
    }))
    const { GET } = await import('../[cd_ref]/mailles/route')
    const res = await GET(new Request('http://localhost/api/especes/60630/mailles'), {
      params: Promise.resolve({ cd_ref: '60630' }),
    })
    expect(res.status).toBe(501)
    const body = await res.json()
    expect(body.error).toMatch(/USE_GEOM_SIMPLIFIED/)
    vi.doUnmock('@/lib/dbSchema')
    vi.doUnmock('@/lib/db')
  })
})
