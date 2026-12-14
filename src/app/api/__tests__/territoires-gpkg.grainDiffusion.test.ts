// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-sensibilite-7 (AC8, AC10) : la table des espèces du GeoPackage porte
 * `grain_diffusion` ; une VM sans les colonnes de dilution (`42703`) se relit avec `precis`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  return { ...reel, default: { query: vi.fn() } }
})
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  getAdminConfigForRequestFrais: async () => ({ seo: { data_provider: '' } }),
}))
vi.mock('@/lib/gpkgBuilder', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/gpkgBuilder')>()),
  buildGpkg: vi.fn(async () => Buffer.from('gpkg')),
}))

import pool from '@/lib/db'
import { buildGpkg } from '@/lib/gpkgBuilder'
import { GET } from '../territoires/gpkg/route'

const query = vi.mocked(pool.query)
const geo = { rows: [{ code_zone: '80021', nom_zone: 'Amiens', geom_wkb: Buffer.from('') }] }
const stats = { rows: [{ nb_obs: '10', nb_especes: '2', an_obs_min: '2000', an_obs_max: '2024' }] }
const req = () => new Request('http://localhost/api/territoires/gpkg?type=com&code=80021')

beforeEach(() => {
  query.mockReset()
  vi.mocked(buildGpkg).mockClear()
})

describe('GeoPackage : grain_diffusion', () => {
  it('la requête des espèces calcule la colonne sur la VM, dans l’ordre des grains', async () => {
    query
      .mockResolvedValueOnce(geo as never)
      .mockResolvedValueOnce(stats as never)
      .mockResolvedValueOnce({ rows: [{ cd_ref: '1', nb_obs: 3, grain_diffusion: 'maille10' }] } as never)
    const res = await GET(req())
    expect(res.status).toBe(200)
    const sql = query.mock.calls[2][0] as unknown as string
    expect(sql).toContain('AS grain_diffusion')
    expect(sql).toMatch(/MIN\(array_position\(/)
    expect(vi.mocked(buildGpkg).mock.calls[0][1]).toEqual([{ cd_ref: '1', nb_obs: 3, grain_diffusion: 'maille10' }])
  })

  it('VM de la story 4 (nb_obs_diluees sans grain_dilue, 42703) : `mixte` dès qu’une observation est diluée, jamais `precis`', async () => {
    query
      .mockResolvedValueOnce(geo as never)
      .mockResolvedValueOnce(stats as never)
      .mockRejectedValueOnce(Object.assign(new Error('column "grain_dilue" does not exist'), { code: '42703' }))
      .mockResolvedValueOnce({ rows: [{ cd_ref: '1', nb_obs: 3, grain_diffusion: 'mixte' }] } as never)
    const res = await GET(req())
    expect(res.status).toBe(200)
    const sql = query.mock.calls[3][0] as unknown as string
    expect(sql).toContain("WHEN SUM(nb_obs_diluees) = 0 THEN 'precis' ELSE 'mixte'")
    expect(sql).not.toContain('grain_dilue')
    // 4 requêtes de la route, plus la lecture des homonymes (story backlog-communes-homonymes-departement).
    expect(query).toHaveBeenCalledTimes(5)
  })

  it('VM sans aucune colonne de dilution (42703 deux fois) : relue avec `precis`, jamais une colonne vide ni un 500', async () => {
    const absente = () => Object.assign(new Error('column does not exist'), { code: '42703' })
    query
      .mockResolvedValueOnce(geo as never)
      .mockResolvedValueOnce(stats as never)
      .mockRejectedValueOnce(absente())
      .mockRejectedValueOnce(absente())
      .mockResolvedValueOnce({ rows: [{ cd_ref: '1', nb_obs: 3, grain_diffusion: 'precis' }] } as never)
    const res = await GET(req())
    expect(res.status).toBe(200)
    expect(query.mock.calls[4][0] as unknown as string).toContain("'precis'::text AS grain_diffusion")
    expect(query.mock.calls[4][0] as unknown as string).not.toContain('nb_obs_diluees')
  })
})
