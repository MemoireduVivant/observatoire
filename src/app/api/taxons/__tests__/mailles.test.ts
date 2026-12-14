// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC8 — route /api/taxons/[rang]/[cd_ref]/mailles (Story 9-4).
 *
 * Miroir des tests Epic 8 mailles : JOIN geom_simplified area_type_code='M10',
 * `vm()` multi-tenant, clause de périmètre `${whereCol} = $1`, gating
 * USE_GEOM_SIMPLIFIED=false → 501, et fallback gracieux VM absente (42P01).
 *
 * Ordre des appels pool.query : [0] getTaxonLbNom, [1] mailles.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

// Story backlog-perimetre-regnes-admin — périmètre LIBRE (= instance sans ligne
// `admin_config['perimetre_regnes']`, le cas nominal). Mocké ICI plutôt que laissé
// au vrai résolveur parce que celui-ci lit `admin_config` VIA `pool.query` : sans ce
// mock il consommerait le premier `mockResolvedValueOnce` du fichier et décalerait
// l'ordre des appels que ces tests vérifient explicitement. Le câblage réel est
// couvert par `src/lib/__tests__/perimetreRegnesCablage.test.ts` (garde statique).
vi.mock('@/lib/perimetreRegnes', () => ({
  getPerimetreRegnes: async () => ({ regnes: [] }),
  getPerimetreRegnesStored: async () => null,
  estPerimetreRestreint: () => false,
  estRegneInclus: () => true,
  sqlFiltreRegne: () => ({ clause: '', params: [] }),
  sqlPerimetreRegne: () => ({ joins: '', clause: '', params: [] }),
  invalidatePerimetreRegnesCache: () => {},
  PERIMETRE_REGNES_DEFAUT: { regnes: [] },
}))

vi.mock('@/lib/dbSchema', () => ({
  vm: (name: string) => `web.${name}`,
  // Story `backlog-sensibilite-5a` : `getTaxonLbNom` lit l'existence dans la couche.
  diffusion: (name: string) => `diffusion.${name}`,
  USE_GEOM_SIMPLIFIED: true,
}))

import pool from '@/lib/db'
import { GET as getMailles } from '../[rang]/[cd_ref]/mailles/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => { mockQuery.mockReset() })

function sampleGeom(): GeoJSON.Polygon {
  return {
    type: 'Polygon',
    coordinates: [[[2.0, 50.0], [2.1, 50.0], [2.1, 50.1], [2.0, 50.1], [2.0, 50.0]]],
  }
}

const mailleRow = (code: string, nb: number, polygon = sampleGeom()) => ({
  code_zone: code,
  nb_obs: nb,
  geometry: polygon,
})

function callRoute(rang: string, cdRef: string, qs = '') {
  const url = qs
    ? `http://localhost/api/taxons/${rang}/${cdRef}/mailles?${qs}`
    : `http://localhost/api/taxons/${rang}/${cdRef}/mailles`
  return getMailles(new Request(url), {
    params: Promise.resolve({ rang, cd_ref: cdRef }),
  })
}

/** lb_nom résolu (call 0) puis lignes mailles (call 1). */
function mockResolveAndMailles(rows: unknown[], lbNom = 'Paridae') {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ lb_nom: lbNom }] } as never)
    .mockResolvedValueOnce({ rows } as never)
}

describe('GET /api/taxons/[rang]/[cd_ref]/mailles — validation', () => {
  it('retourne 400 sur rang invalide', async () => {
    const res = await callRoute('genre', '60630')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 sur cd_ref invalide', async () => {
    const res = await callRoute('famille', 'abc')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('FeatureCollection vide quand cd_ref inexistant (lb_nom null)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const res = await callRoute('famille', '9999999')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({ type: 'FeatureCollection', features: [] })
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/mailles — payload GeoJSON', () => {
  it('retourne 200 FeatureCollection structurée', async () => {
    mockResolveAndMailles([mailleRow('M10E03N42', 42), mailleRow('M10E04N42', 17)])
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.type).toBe('FeatureCollection')
    expect(body.features).toHaveLength(2)
    expect(body.features[0].properties).toEqual({ code: 'M10E03N42', nb_obs: 42 })
    expect(body.features[0].geometry.type).toBe('Polygon')
  })

  it('filtre les lignes sans géométrie', async () => {
    mockResolveAndMailles([
      mailleRow('M10E03N42', 42),
      { code_zone: 'M10E04N42', nb_obs: 17, geometry: null },
    ])
    const res = await callRoute('famille', '60630')
    const body = await res.json()
    expect(body.features).toHaveLength(1)
    expect(body.features[0].properties.code).toBe('M10E03N42')
  })

  it('header Cache-Control CACHE_AGGREGATES', async () => {
    mockResolveAndMailles([])
    const res = await callRoute('famille', '60630')
    const cacheControl = res.headers.get('Cache-Control')
    expect(cacheControl).toContain('public')
    expect(cacheControl).toContain('max-age=86400')
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/mailles — SQL multi-tenant', () => {
  it('utilise vm() pour observatoire_mailles ET geom_simplified, périmètre $1', async () => {
    mockResolveAndMailles([])
    await callRoute('famille', '60630')
    const [sql, params] = mockQuery.mock.calls[1]
    expect(sql).toContain('web.observatoire_mailles')
    expect(sql).toContain('web.geom_simplified')
    expect(sql).toContain('famille = $1')
    expect(params).toEqual(['Paridae'])
  })

  it("JOIN geom_simplified contraint sur area_type_code = 'M10'", async () => {
    mockResolveAndMailles([])
    await callRoute('famille', '60630')
    const [sql] = mockQuery.mock.calls[1]
    expect(sql).toContain("g.area_type_code = 'M10'")
    expect(sql).toContain('g.area_code = agg.code_zone')
  })
})

// Story 18-37 — filtre cd_refs (option B spike)
describe('GET /api/taxons/[rang]/[cd_ref]/mailles — cd_refs (story 18-37)', () => {
  it('sans ?cd_refs= : SQL et params byte-identiques à 17-6 (invariant non-régression)', async () => {
    mockResolveAndMailles([])
    await callRoute('famille', '60630')
    const [sql, params] = mockQuery.mock.calls[1]
    expect(sql).not.toContain('cd_ref = ANY')
    expect(params).toEqual(['Paridae'])
  })

  it('?cd_refs=1,2,3 : SQL contient AND cd_ref = ANY($N::int[]) avec [1,2,3] en param', async () => {
    mockResolveAndMailles([])
    await callRoute('famille', '60630', 'cd_refs=1,2,3')
    const [sql, params] = mockQuery.mock.calls[1]
    expect(sql).toContain('cd_ref = ANY(')
    expect(sql).toContain('::int[])')
    // params = [lbNom, [1, 2, 3]]
    expect(params).toHaveLength(2)
    expect(params[0]).toBe('Paridae')
    expect(params[1]).toEqual([1, 2, 3])
  })

  it('?cd_refs= vide (set filtré client vide) → clause ANY([]) ⇒ carte vide honnête (§63/AC1)', async () => {
    mockResolveAndMailles([])
    await callRoute('famille', '60630', 'cd_refs=')
    const [sql, params] = mockQuery.mock.calls[1]
    // Param PRÉSENT mais vide ⇒ clause appliquée avec [] (PAS de repli silencieux vers carte pleine).
    expect(sql).toContain('cd_ref = ANY(')
    expect(params).toEqual(['Paridae', []])
  })

  it('?cd_refs=abc,xyz (présent, tout invalide) → clause ANY([]) (carte vide honnête, pas repli plein)', async () => {
    mockResolveAndMailles([])
    await callRoute('famille', '60630', 'cd_refs=abc,xyz')
    const [sql, params] = mockQuery.mock.calls[1]
    expect(sql).toContain('cd_ref = ANY(')
    expect(params).toEqual(['Paridae', []])
  })

  it('?cd_refs avec valeurs partiellement valides : seules les entiers positifs conservés', async () => {
    mockResolveAndMailles([])
    await callRoute('famille', '60630', 'cd_refs=10,abc,20,-5,30')
    const [sql, params] = mockQuery.mock.calls[1]
    expect(sql).toContain('cd_ref = ANY(')
    expect(params[1]).toEqual([10, 20, 30])
  })

  it('ETag varie entre requête filtrée et non filtrée (pas de collision de cache)', async () => {
    mockResolveAndMailles([mailleRow('M10E03N42', 42)])
    const res1 = await callRoute('famille', '60630')
    const etag1 = res1.headers.get('ETag')

    mockQuery.mockReset()
    mockResolveAndMailles([mailleRow('M10E03N42', 42)])
    const res2 = await callRoute('famille', '60630', 'cd_refs=60585,60630')
    const etag2 = res2.headers.get('ETag')

    expect(etag1).toBeTruthy()
    expect(etag2).toBeTruthy()
    expect(etag1).not.toBe(etag2)
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/mailles — fallback multi-tenant', () => {
  it('VM absente (42P01) → 200 features=[] gracieux', async () => {
    const pgError = Object.assign(new Error('relation "web.observatoire_mailles" does not exist'), {
      code: '42P01',
    })
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never)
      .mockRejectedValueOnce(pgError)
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({ type: 'FeatureCollection', features: [] })
  })

  it('colonne absente (42703) → 200 features=[] gracieux', async () => {
    const pgError = Object.assign(new Error('column "famille" does not exist'), { code: '42703' })
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never)
      .mockRejectedValueOnce(pgError)
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.features).toEqual([])
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/mailles — erreurs', () => {
  it('retourne 500 générique (erreur non liée à VM absente)', async () => {
    mockQuery.mockRejectedValue(new Error('DB connection refused: secret-host:5432'))
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})

// USE_GEOM_SIMPLIFIED=false → 501 (avant toute requête)
describe('GET /api/taxons/[rang]/[cd_ref]/mailles — USE_GEOM_SIMPLIFIED gating', () => {
  it('retourne 501 quand USE_GEOM_SIMPLIFIED=false', async () => {
    vi.resetModules()
    vi.doMock('@/lib/db', () => ({ default: { query: vi.fn() } }))
    vi.doMock('@/lib/dbSchema', () => ({
      vm: (name: string) => `web.${name}`,
      diffusion: (name: string) => `diffusion.${name}`,
      USE_GEOM_SIMPLIFIED: false,
    }))
    const { GET } = await import('../[rang]/[cd_ref]/mailles/route')
    const res = await GET(new Request('http://localhost/api/taxons/famille/60630/mailles'), {
      params: Promise.resolve({ rang: 'famille', cd_ref: '60630' }),
    })
    expect(res.status).toBe(501)
    const body = await res.json()
    expect(body.error).toMatch(/USE_GEOM_SIMPLIFIED/)
    vi.doUnmock('@/lib/dbSchema')
    vi.doUnmock('@/lib/db')
  })
})
