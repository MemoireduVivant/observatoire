// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests route /api/especes/[cd_ref]/journalier — socle story 16-1, étendu 17-4.
 *
 * Story 17-4 : la matière est servie **VM-first → fallback live** (`fetchJournalier`).
 * Vérifie validation cd_ref, lecture VM (`observatoire_calendrier_densite`),
 * repli sur la couche de diffusion (`obs_diffusion`, `tref.cd_ref = $1`, story
 * `backlog-sensibilite-5b`) sur 42P01, parité VM ≡ repli (AC-4.3), fallback gracieux final
 * (VM + relation hors couche absentes → []) et couche absente nommée (503).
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
import { GET as getJournalier } from '../[cd_ref]/journalier/route'

const mockQuery = vi.mocked(pool.query)

const pgUndefined = (code: string) => Object.assign(new Error(`undefined ${code}`), { code })

beforeEach(() => { mockQuery.mockReset() })

function callRoute(cdRef: string) {
  return getJournalier(new Request(`http://localhost/api/especes/${cdRef}/journalier`), {
    params: Promise.resolve({ cd_ref: cdRef }),
  })
}

describe('GET /api/especes/[cd_ref]/journalier — validation', () => {
  it('retourne 400 quand cd_ref est non numérique', async () => {
    const res = await callRoute('abc')
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('GET /api/especes/[cd_ref]/journalier — VM-first (17-4)', () => {
  it('VM peuplée → 200 + { journalier } (nb_obs converti), une seule requête VM', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { date_iso: '2024-05-01', nb_obs: '4' },
        { date_iso: '2024-05-02', nb_obs: '12' },
      ],
    } as never)
    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      journalier: [
        { date_iso: '2024-05-01', nb_obs: 4 },
        { date_iso: '2024-05-02', nb_obs: 12 },
      ],
    })
    // VM-first : une seule requête, sur la VM densité (pas de lecture des observations).
    expect(mockQuery).toHaveBeenCalledTimes(1)
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('observatoire_calendrier_densite')
    expect(sql).toContain('WHERE cd_ref = $1')
    expect(sql).not.toContain('gn_synthese')
    expect(params).toEqual([60630])
  })

  it('VM absente (42P01) → repli sur la couche : double jointure TaxRef, tref.cd_ref = $1', async () => {
    mockQuery
      .mockRejectedValueOnce(pgUndefined('42P01'))
      .mockResolvedValueOnce({ rows: [{ date_iso: '2024-05-01', nb_obs: '4' }] } as never)
    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ journalier: [{ date_iso: '2024-05-01', nb_obs: 4 }] })
    expect(mockQuery).toHaveBeenCalledTimes(2)
    const [liveSql, liveParams] = mockQuery.mock.calls[1]
    expect(liveSql).toContain('diffusion.obs_diffusion o')
    expect(liveSql).not.toMatch(/gn_synthese/)
    expect(liveSql).toContain('JOIN taxonomie.taxref t')
    expect(liveSql).toContain('JOIN taxonomie.taxref tref')
    expect(liveSql).toContain('tref.cd_ref = $1')
    expect(liveSql).toContain("to_char(o.date_min, 'YYYY-MM-DD')")
    expect(liveParams).toEqual([60630])
  })

  it('parité VM ≡ live (AC-4.3) : même jeu de lignes → payload identique', async () => {
    const rows = [{ date_iso: '2020-03-15', nb_obs: '12' }, { date_iso: '2021-06-01', nb_obs: '3' }]
    mockQuery.mockResolvedValueOnce({ rows } as never)
    const fromVm = await (await callRoute('60630')).json()
    mockQuery.mockReset()
    mockQuery.mockRejectedValueOnce(pgUndefined('42703')).mockResolvedValueOnce({ rows } as never)
    const fromLive = await (await callRoute('60630')).json()
    expect(fromVm).toEqual(fromLive)
  })
})

describe('GET /api/especes/[cd_ref]/journalier — fallback gracieux', () => {
  it('VM ET live absentes (42P01) → 200 { journalier: [] } (pas de 500)', async () => {
    mockQuery
      .mockRejectedValueOnce(pgUndefined('42P01'))
      .mockRejectedValueOnce(pgUndefined('42P01'))
    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ journalier: [] })
  })

  it('VM absente puis couche absente → 503 diffusion_indisponible, no-store, jamais un repli vers la source', async () => {
    mockQuery
      .mockRejectedValueOnce(pgUndefined('42P01'))
      .mockRejectedValueOnce(Object.assign(new Error('relation "diffusion.obs_diffusion" does not exist'), { code: '42P01' }))
    const res = await callRoute('60630')
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(await res.json()).toEqual({ error: 'diffusion_indisponible' })
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('erreur DB non-undefined → 500 générique sans fuite', async () => {
    mockQuery.mockRejectedValueOnce(new Error('DB connection refused: secret-host:5432'))
    const res = await callRoute('60630')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
