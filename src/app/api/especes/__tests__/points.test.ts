// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC12 — route /api/especes/[cd_ref]/points (Story 8-7).
 *
 * Vérifie validation cd_ref, double jointure synonymes TaxRef, structure
 * GeoJSON FeatureCollection, mécanisme de truncation `meta.truncated`, et
 * headers `Cache-Control: no-store` quand truncated / `CACHE_AGGREGATES` sinon.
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
import { GET as getPoints } from '../[cd_ref]/points/route'

const mockQuery = vi.mocked(pool.query)

// Story `backlog-sensibilite-5a` : la route joue DEUX lectures de la couche, les points puis le
// compteur des observations diffusées non dessinées. Le compteur rend 0 par défaut.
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

function callRoute(cdRef: string) {
  return getPoints(new Request(`http://localhost/api/especes/${cdRef}/points`), {
    params: Promise.resolve({ cd_ref: cdRef }),
  })
}

describe('GET /api/especes/[cd_ref]/points — validation', () => {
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

describe('GET /api/especes/[cd_ref]/points — payload GeoJSON', () => {
  it('retourne 200 avec FeatureCollection structurée', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [pointRow(1, 2.5, 50.1), pointRow(2, 2.6, 50.2, 2023, 8)],
    } as never)

    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.type).toBe('FeatureCollection')
    expect(body.features).toHaveLength(2)
    expect(body.features[0]).toEqual({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [2.5, 50.1] },
      properties: { id: 1, a: 2024, m: 5 },
    })
  })

  it('retourne meta { truncated: false, returned, limit: 25000 } quand count <= MAX_POINTS', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [pointRow(1)] } as never)
    const res = await callRoute('60630')
    const body = await res.json()
    expect(body.meta).toEqual({ truncated: false, returned: 1, limit: 25000, nb_non_ponctuelles: 0 })
  })

  it('meta.nb_non_ponctuelles : le compteur de la seconde lecture (story backlog-sensibilite-5a)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [pointRow(1)] } as never)
      .mockResolvedValueOnce({ rows: [{ n: 7 }] } as never)
    const body = await (await callRoute('60630')).json()
    expect(body.meta.nb_non_ponctuelles).toBe(7)
    const [sqlCompteur, paramsCompteur] = mockQuery.mock.calls[1]
    expect(sqlCompteur).toContain("AND NOT (o.sensi_grain = 'precis' AND o.geom_point IS NOT NULL)")
    expect(paramsCompteur).toEqual([60630])
  })

  it('retourne FeatureCollection vide quand cd_ref valide mais 0 obs', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.features).toEqual([])
    expect(body.meta.truncated).toBe(false)
  })
})

describe('GET /api/especes/[cd_ref]/points — truncation espèces ubiquistes', () => {
  it('truncated=true quand count > MAX_POINTS (25001 rows en sortie SQL)', async () => {
    // Simule 25001 rows (le SQL LIMIT MAX_POINTS+1 atteint le seuil sentinelle)
    const rows = Array.from({ length: 25001 }, (_, i) => pointRow(i + 1))
    mockQuery.mockResolvedValueOnce({ rows } as never)

    const res = await callRoute('3403')
    const body = await res.json()
    expect(body.meta.truncated).toBe(true)
    expect(body.meta.returned).toBe(25000)
    expect(body.features).toHaveLength(25000)
  })

  it('header Cache-Control no-store quand truncated (AC1)', async () => {
    const rows = Array.from({ length: 25001 }, (_, i) => pointRow(i + 1))
    mockQuery.mockResolvedValueOnce({ rows } as never)

    const res = await callRoute('3403')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('header CACHE_AGGREGATES (public, max-age=86400, …) quand non truncated', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [pointRow(1)] } as never)
    const res = await callRoute('60630')
    const cacheControl = res.headers.get('Cache-Control')
    expect(cacheControl).toContain('public')
    expect(cacheControl).toContain('max-age=86400')
  })
})

describe('GET /api/especes/[cd_ref]/points — SQL double jointure synonymes', () => {
  it('contient la double jointure taxref → tref.cd_ref = $1 (docs/sql-geonature.md)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    await callRoute('60630')
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('JOIN taxonomie.taxref t')
    expect(sql).toContain('JOIN taxonomie.taxref tref')
    expect(sql).toContain('tref.cd_nom = t.cd_ref')
    expect(sql).toContain('tref.cd_ref = $1')
    expect(params).toEqual([60630, 25001])
  })

  it('couche de diffusion, grain precis seul, date non nulle + ORDER BY date_min DESC (story backlog-sensibilite-5a)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    await callRoute('60630')
    const [sql] = mockQuery.mock.calls[0]
    expect(sql).toContain('FROM diffusion.obs_diffusion o')
    expect(sql).not.toContain('gn_synthese')
    expect(sql).toContain("AND o.sensi_grain = 'precis' AND o.geom_point IS NOT NULL")
    expect(sql).toContain('AND o.date_min IS NOT NULL')
    expect(sql).toContain('ORDER BY o.date_min DESC')
  })

  it('LIMIT $2 = MAX_POINTS + 1 (sentinelle truncation)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    await callRoute('60630')
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('LIMIT $2')
    expect((params as unknown[])[1]).toBe(25001)
  })
})

describe('GET /api/especes/[cd_ref]/points — erreurs', () => {
  it.each(['42P01', '42501'])('couche absente (%s) : 503 nommé, no-store, aucune lecture de la source (B7)', async (code) => {
    mockQuery.mockRejectedValue(Object.assign(new Error('relation "diffusion.obs_diffusion" does not exist'), { code }))
    const res = await callRoute('60630')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'diffusion_indisponible' })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    for (const [sql] of mockQuery.mock.calls) expect(String(sql)).not.toContain('gn_synthese')
  })

  it('retourne 500 générique sans fuiter le détail SQL', async () => {
    mockQuery.mockRejectedValue(new Error('DB connection refused: secret-host:5432'))
    const res = await callRoute('60630')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
