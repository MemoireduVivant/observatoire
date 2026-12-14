// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — route /api/territoires/geodata
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// Story BAS-1 — la route lit désormais la configuration par la PORTE UNIQUE
// (`getAdminConfigForRequest`), qui appelle `headers()`. Sous Vitest il n'existe aucun
// contexte de requête : Next lève, et c'est DÉLIBÉRÉ côté production (le `DynamicServerError`
// doit remonter, cf. `adminConfigEffective.ts`). On rebranche donc la porte sur la lecture
// LIVE que cette route faisait déjà — le chemin exercé ici est identique à celui d'avant.
vi.mock('@/lib/adminConfigEffective', async () => ({
  getAdminConfigForRequestFrais: async () =>
    (await vi.importActual<typeof import('@/lib/adminConfig')>('@/lib/adminConfig')).getAdminConfig(),
}))

vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  return { ...reel, default: { query: vi.fn() } }
})

import pool from '@/lib/db'
import { GET as getGeodata } from '../route'

const mockQuery = vi.mocked(pool.query)

const req = (params = '') =>
  new Request(`http://localhost/api/territoires/geodata${params}`)

beforeEach(() => {
  mockQuery.mockReset()
})

const geoRow = {
  code_zone: '80021',
  nom_zone: 'Abbeville',
  geometry: { type: 'Polygon', coordinates: [[[1.8, 50.1], [1.9, 50.1], [1.9, 50.2], [1.8, 50.2], [1.8, 50.1]]] },
}

const statsRow = {
  nb_obs: '12345',
  nb_especes: '287',
  an_obs_min: '2010',
  an_obs_max: '2024',
}

describe('GET /api/territoires/geodata', () => {
  it('retourne 400 si le paramètre code est manquant', async () => {
    const res = await getGeodata(req('?type=com'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('Paramètre code manquant')
  })

  it('retourne 400 si le type est inconnu', async () => {
    const res = await getGeodata(req('?type=xyz&code=80021'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toContain('Type de territoire inconnu')
    expect(body.error).toContain('xyz')
  })

  it('retourne 404 si le territoire est introuvable', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] })
    const res = await getGeodata(req('?type=com&code=99999'))
    expect(res.status).toBe(404)
    const body = await res.json()
    expect(body.error).toBe('Territoire introuvable')
  })

  it('retourne 200 avec un GeoJSON FeatureCollection pour type=com', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [geoRow] })
      .mockResolvedValueOnce({ rows: [statsRow] })

    const res = await getGeodata(req('?type=com&code=80021'))
    expect(res.status).toBe(200)

    const body = await res.json()
    expect(body.type).toBe('FeatureCollection')
    expect(body.features).toHaveLength(1)

    const feature = body.features[0]
    expect(feature.type).toBe('Feature')
    expect(feature.properties.code_zone).toBe('80021')
    expect(feature.properties.nom_zone).toBe('Abbeville')
    expect(feature.properties.nb_obs).toBe(12345)
    expect(feature.properties.nb_especes).toBe(287)
    expect(feature.properties.an_obs_min).toBe(2010)
    expect(feature.properties.an_obs_max).toBe(2024)
    // Story prep-postepic10-6 : la source est externalisée vers admin_config.seo.data_provider.
    // Ici la 3e requête (getAdminConfig) n'est pas mockée → fallback DEFAULT (data_provider 'GeoNature'),
    // jamais le nom d'un producteur en dur.
    expect(feature.properties.source).toBe('GeoNature')
    expect(feature.properties.export_date).toMatch(/^\d{2}-\d{2}-\d{4}$/)
  })

  it('externalise la source depuis admin_config.seo.data_provider (story prep-postepic10-6)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [geoRow] })
      .mockResolvedValueOnce({ rows: [statsRow] })
      // 3e appel = getAdminConfig : un tenant fournit son attribution de source
      .mockResolvedValueOnce({ rows: [{ key: 'seo', value: { data_provider: 'SINP AuRA' } }] })

    const res = await getGeodata(req('?type=com&code=80021'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.features[0].properties.source).toBe('SINP AuRA')
  })

  it('passe les bons paramètres SQL pour type=com', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [geoRow] })
      .mockResolvedValueOnce({ rows: [statsRow] })

    await getGeodata(req('?type=com&code=80021'))

    // Première requête : géométrie avec areaTypeCode = 'COM' et code = '80021'
    expect(mockQuery).toHaveBeenNthCalledWith(1, expect.any(String), ['COM', '80021'])
    // Deuxième requête : stats avec code = '80021'
    expect(mockQuery).toHaveBeenNthCalledWith(2, expect.any(String), ['80021'])
  })

  it('applique le filtre typeVal en paramètre positionnel pour type=pnr', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ ...geoRow, code_zone: 'PNR01', nom_zone: 'Parc Test' }] })
      .mockResolvedValueOnce({ rows: [statsRow] })

    await getGeodata(req('?type=pnr&code=PNR01'))

    // Deuxième requête : stats avec code ET typeVal='PNR' en paramètre positionnel
    expect(mockQuery).toHaveBeenNthCalledWith(2, expect.any(String), ['PNR01', 'PNR'])
  })
})
