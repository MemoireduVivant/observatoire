// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests route /api/taxons/[rang]/[cd_ref]/journalier — socle story 16-1, étendu 17-4.
 *
 * Miroir taxon de la route espèce. Story 17-4 : matière servie **VM-first →
 * fallback live** (`fetchJournalier`). Vérifie validation rang + cd_ref, résolution
 * serveur du lb_nom (call 0), lecture VM `observatoire_calendrier_densite`
 * (`WHERE famille = $1`, `SUM(nb_obs)`), repli sur la couche de diffusion (`obs_diffusion`,
 * `tref.famille = $1`, story `backlog-sensibilite-5b`) sur 42P01, fallback gracieux final et
 * couche absente nommée (503).
 *
 * Ordre des appels pool.query : [0] getTaxonLbNom, [1] journalier VM, [2] live.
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
import { GET as getJournalier, POST as postJournalier } from '../[rang]/[cd_ref]/journalier/route'

const mockQuery = vi.mocked(pool.query)

const pgUndefined = (code: string) => Object.assign(new Error(`undefined ${code}`), { code })

beforeEach(() => { mockQuery.mockReset() })

function callRoute(rang: string, cdRef: string) {
  return getJournalier(new Request(`http://localhost/api/taxons/${rang}/${cdRef}/journalier`), {
    params: Promise.resolve({ rang, cd_ref: cdRef }),
  })
}

function callPost(rang: string, cdRef: string, body: unknown) {
  return postJournalier(
    new Request(`http://localhost/api/taxons/${rang}/${cdRef}/journalier`, {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ rang, cd_ref: cdRef }) },
  )
}

describe('GET /api/taxons/[rang]/[cd_ref]/journalier — validation', () => {
  it('retourne 400 quand le rang n\'est pas supra whitelisté (genre)', async () => {
    const res = await callRoute('genre', '123')
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('rang invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 quand cd_ref est non numérique', async () => {
    const res = await callRoute('famille', 'abc')
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('cd_ref valide mais inexistant (lb_nom null) → 200 { journalier: [] }, 1 seul appel', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never) // getTaxonLbNom → null
    const res = await callRoute('famille', '9999999')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ journalier: [] })
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/journalier — VM-first (17-4)', () => {
  it('résout lb_nom serveur puis lit la VM densité : WHERE famille = $1, SUM(nb_obs)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
      .mockResolvedValueOnce({ rows: [{ date_iso: '2024-06-01', nb_obs: '7' }] } as never) // VM
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ journalier: [{ date_iso: '2024-06-01', nb_obs: 7 }] })
    expect(mockQuery).toHaveBeenCalledTimes(2)

    const [lbSql, lbParams] = mockQuery.mock.calls[0]
    expect(lbSql).toContain('taxonomie.taxref')
    expect(lbParams).toEqual([60630, 'FM'])

    const [vmSql, vmParams] = mockQuery.mock.calls[1]
    expect(vmSql).toContain('observatoire_calendrier_densite')
    expect(vmSql).toContain('WHERE famille = $1')
    expect(vmSql).toContain('SUM(nb_obs)')
    expect(vmSql).not.toContain('gn_synthese')
    expect(vmParams).toEqual(['Paridae'])
  })

  it('VM absente (42P01) → repli : tref.famille = $1 sur la couche de diffusion', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
      .mockRejectedValueOnce(pgUndefined('42P01')) // VM
      .mockResolvedValueOnce({ rows: [{ date_iso: '2024-06-01', nb_obs: '7' }] } as never) // live
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ journalier: [{ date_iso: '2024-06-01', nb_obs: 7 }] })
    expect(mockQuery).toHaveBeenCalledTimes(3)
    const [liveSql, liveParams] = mockQuery.mock.calls[2]
    expect(liveSql).toContain('diffusion.obs_diffusion o')
    expect(liveSql).not.toMatch(/gn_synthese/)
    expect(liveSql).toContain('tref.famille = $1')
    expect(liveParams).toEqual(['Paridae'])
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/journalier — fallback gracieux', () => {
  it('VM ET live absentes (42P01) → 200 { journalier: [] }', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
      .mockRejectedValueOnce(pgUndefined('42P01')) // VM
      .mockRejectedValueOnce(pgUndefined('42P01')) // live
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ journalier: [] })
  })

  it('VM absente puis couche absente (42501) → 503 diffusion_indisponible', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
      .mockRejectedValueOnce(pgUndefined('42P01')) // VM
      .mockRejectedValueOnce(Object.assign(new Error('permission denied for view obs_diffusion'), { code: '42501' }))
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'diffusion_indisponible' })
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

describe('POST /api/taxons/[rang]/[cd_ref]/journalier — re-query set (story 18-59)', () => {
  it('rang non supra (genre) → 400, aucune requête', async () => {
    const res = await callPost('genre', '123', { cdRefs: [1] })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('rang invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('cd_ref non numérique → 400', async () => {
    const res = await callPost('famille', 'abc', { cdRefs: [1] })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('body sans tableau cdRefs → 400', async () => {
    const res = await callPost('famille', '60630', { cdRefs: 'oops' })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('cdRefs invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('JSON invalide → 400', async () => {
    const res = await callPost('famille', '60630', '{ not json')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('corps au-delà de la borne : 413, avant toute analyse et toute requête', async () => {
    // Des millions d'identifiants tiendraient dans un corps de quelques mégaoctets, sérialisés
    // en un seul paramètre SQL : la borne tombe sur le texte reçu, avant JSON.parse.
    const res = await callPost('famille', '60630', `{"cdRefs":[${'1,'.repeat(600_000)}1]}`)
    expect(res.status).toBe(413)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('doublons, zéro et négatifs écartés : la requête reçoit chaque identifiant une fois', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const res = await callPost('famille', '60630', { cdRefs: [3764, 3764, 0, -5, 4001, 3764, 1.5, '12'] })
    expect(res.status).toBe(200)
    const params = mockQuery.mock.calls[1][1] as unknown[]
    expect(params.find(Array.isArray)).toEqual([3764, 4001])
  })

  it('identifiant au-delà de int4 écarté : le cast ::int[] de la requête ne lève jamais', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const res = await callPost('famille', '60630', { cdRefs: [3764, 2147483647, 2147483648, 1e12] })
    expect(res.status).toBe(200)
    const params = mockQuery.mock.calls[1][1] as unknown[]
    expect(params.find(Array.isArray)).toEqual([3764, 2147483647])
  })

  it('set vide → 200 { journalier: [] } (résout lb_nom mais aucune requête VM)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
    const res = await callPost('famille', '60630', { cdRefs: [] })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ journalier: [] })
    // lb_nom résolu (call 0), pas de requête VM (set vide court-circuité dans le service).
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('set valide → lit la VM densité : ANY($1::int[]), params [cdRefs, lbNom]', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
      .mockResolvedValueOnce({ rows: [{ date_iso: '2024-06-01', nb_obs: '7' }] } as never) // VM set
    const res = await callPost('famille', '60630', { cdRefs: [60630, 60585, 1.5, NaN] })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ journalier: [{ date_iso: '2024-06-01', nb_obs: 7 }] })
    expect(mockQuery).toHaveBeenCalledTimes(2)
    const [vmSql, vmParams] = mockQuery.mock.calls[1]
    expect(vmSql).toContain('observatoire_calendrier_densite')
    expect(vmSql).toContain('cd_ref = ANY($1::int[])')
    expect(vmSql).toContain('famille = $2')
    // Éléments non-entiers (1.5, NaN) filtrés → seul le set d'entiers atteint la requête.
    expect(vmParams).toEqual([[60630, 60585], 'Paridae'])
  })

  it('VM absente (42P01) → 200 { journalier: [] } (fallback gracieux, jamais 500)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
      .mockRejectedValueOnce(pgUndefined('42P01')) // VM set
    const res = await callPost('famille', '60630', { cdRefs: [60630] })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ journalier: [] })
  })
})
