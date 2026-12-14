// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story 16-1 — route /api/taxons/[rang]/[cd_ref]/points.
 *
 * Miroir strict de /api/especes/[cd_ref]/points : seule la clause WHERE change
 * (`tref.${RANG_COL[rang]} = $1` au lieu de `tref.cd_ref = $1`). Vérifie
 * validation, résolution serveur du lb_nom, GeoJSON + sentinelle truncation
 * (LIMIT MAX_POINTS+1) + header no-store, et fallback gracieux 42P01 → features:[].
 *
 * Ordre des appels pool.query : [0] getTaxonLbNom, [1] points.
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


import pool from '@/lib/db'
import { GET as getPoints } from '../[rang]/[cd_ref]/points/route'

const mockQuery = vi.mocked(pool.query)

// Story `backlog-sensibilite-5a` : après `getTaxonLbNom`, la route joue DEUX lectures de la
// couche, les points puis le compteur des observations diffusées non dessinées (0 par défaut).
beforeEach(() => {
  mockQuery.mockReset()
  mockQuery.mockResolvedValue({ rows: [{ n: 0 }] } as never)
})

const pointRow = (id: number, lon = 2.34, lat = 50.12, an = 2024, mois = 5) => ({
  id_synthese: id,
  lon,
  lat,
  an,
  mois,
})

function callRoute(rang: string, cdRef: string) {
  return getPoints(new Request(`http://localhost/api/taxons/${rang}/${cdRef}/points`), {
    params: Promise.resolve({ rang, cd_ref: cdRef }),
  })
}

describe('GET /api/taxons/[rang]/[cd_ref]/points — validation', () => {
  it('retourne 400 quand le rang n\'est pas supra whitelisté', async () => {
    const res = await callRoute('genre', '123')
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('rang invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 quand cd_ref est non numérique', async () => {
    const res = await callRoute('famille', 'abc')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('cd_ref valide mais inexistant (lb_nom null) → 200 FeatureCollection vide, 1 appel', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never) // getTaxonLbNom → null
    const res = await callRoute('famille', '9999999')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.type).toBe('FeatureCollection')
    expect(body.features).toEqual([])
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/points — payload GeoJSON + périmètre', () => {
  it('résout lb_nom serveur puis WHERE tref.famille = $1, features compactes id/a/m', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
      .mockResolvedValueOnce({ rows: [pointRow(1, 2.5, 50.1)] } as never)
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.features[0]).toEqual({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [2.5, 50.1] },
      properties: { id: 1, a: 2024, m: 5 },
    })

    const [pSql, pParams] = mockQuery.mock.calls[1]
    expect(pSql).toContain('FROM diffusion.obs_diffusion o')
    expect(pSql).not.toContain('gn_synthese')
    expect(pSql).toContain("o.sensi_grain = 'precis'")
    expect(pSql).toContain('JOIN taxonomie.taxref tref')
    expect(pSql).toContain('tref.famille = $1')
    expect(pSql).toContain('LIMIT $2')
    expect(pParams).toEqual(['Paridae', 25001])
  })

  it('meta { truncated: false, returned, limit: 25000 } quand count <= MAX_POINTS', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never)
      .mockResolvedValueOnce({ rows: [pointRow(1)] } as never)
    const res = await callRoute('famille', '60630')
    const body = await res.json()
    expect(body.meta).toEqual({ truncated: false, returned: 1, limit: 25000, nb_non_ponctuelles: 0 })
    const cacheControl = res.headers.get('Cache-Control')
    expect(cacheControl).toContain('public')
  })

  it('truncated=true + header no-store quand count > MAX_POINTS (sentinelle 25001)', async () => {
    const rows = Array.from({ length: 25001 }, (_, i) => pointRow(i + 1))
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Animalia' }] } as never)
      .mockResolvedValueOnce({ rows } as never)
    const res = await callRoute('regne', '183716')
    const body = await res.json()
    expect(body.meta.truncated).toBe(true)
    expect(body.meta.returned).toBe(25000)
    expect(body.features).toHaveLength(25000)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/points — fallback gracieux', () => {
  it('colonne absente (42703) → 200 features:[] (pas de 500)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never)
      .mockRejectedValueOnce(Object.assign(new Error('column does not exist'), { code: '42703' }))
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.type).toBe('FeatureCollection')
    expect(body.features).toEqual([])
  })

  // Story `backlog-sensibilite-5a` (B7) : la couche absente n'est pas une VM absente.
  it('couche absente (42P01) → 503 diffusion_indisponible, jamais une collection vide', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never)
      .mockRejectedValueOnce(Object.assign(new Error('relation "diffusion.obs_diffusion" does not exist'), { code: '42P01' }))
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'diffusion_indisponible' })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('erreur DB non-undefined → 500 générique sans fuite', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never)
      .mockRejectedValueOnce(new Error('DB connection refused: secret-host:5432'))
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
