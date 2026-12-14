// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — /api/admin/choropleth-config (GET + PUT)
 *
 * Stratégie : mock de pool.query et de @/auth, appel direct des handlers.
 * Couvre : GET retourne les lignes, GET sans auth → 401,
 *          PUT met à jour, PUT sans auth → 401.
 * Note : le middleware Next.js est bypassé ici (tests unitaires, non Edge).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/csrf', () => ({
  requireCsrfHeader: vi.fn().mockReturnValue(null),
}))

import pool from '@/lib/db'
import { auth } from '@/auth'
import { GET, PUT } from '../admin/choropleth-config/route'

const mockQuery = vi.mocked(pool.query)
const mockAuth  = vi.mocked(auth)

const mockSession = { user: { name: 'admin' } }

const putReq = (body: object) =>
  new Request('http://localhost/api/admin/choropleth-config', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(body),
  })

beforeEach(() => {
  mockQuery.mockReset()
  mockAuth.mockReset()
})

// ─── GET ───────────────────────────────────────────────────────────────────

describe('GET /api/admin/choropleth-config', () => {
  it('retourne 401 si non authentifié', async () => {
    mockAuth.mockResolvedValue(null as any)
    const res = await GET()
    expect(res.status).toBe(401)
  })

  it('retourne les lignes de config (dont ramp/fill_opacity/contours) si authentifié', async () => {
    mockAuth.mockResolvedValue(mockSession as any)
    // Fixture : hardcodé intentionnellement (ne pas importer DEFAULT_CHOROPLETH_CONFIG
    // pour garder le test indépendant — un test qui importe la constante testée
    // devient une tautologie A === A).
    mockQuery.mockResolvedValue({
      rows: [
        { metric: 'obs',     color_start: '#edf8e9', color_end: '#006d2c', ramp: ['#edf8e9', '#006d2c'], fill_opacity: 1, outline_color_light: null, outline_color_dark: null },
        { metric: 'species', color_start: '#eff3ff', color_end: '#084594', ramp: ['#eff3ff', '#084594'], fill_opacity: 0.8, outline_color_light: '#123456', outline_color_dark: '#abcdef' },
      ],
    } as any)
    const res = await GET()
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toHaveLength(2)
    expect(data[0].metric).toBe('obs')
    expect(data[1].metric).toBe('species')
    // Story E — la SELECT relit bien les colonnes de style enrichies.
    expect(data[1].fill_opacity).toBe(0.8)
    expect(data[1].outline_color_light).toBe('#123456')
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).toContain('ramp')
    expect(sql).toContain('fill_opacity')
    expect(sql).toContain('outline_color_light')
    expect(sql).toContain('outline_color_dark')
  })

  it('retourne les defaults si table absente (42P01)', async () => {
    mockAuth.mockResolvedValue(mockSession as any)
    mockQuery.mockRejectedValue(Object.assign(new Error('table missing'), { code: '42P01' }))
    const res = await GET()
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toHaveLength(2)
    expect(data[0].metric).toBe('obs')
  })

  it('retourne 500 si erreur DB inattendue', async () => {
    mockAuth.mockResolvedValue(mockSession as any)
    mockQuery.mockRejectedValue(new Error('DB down'))
    const res = await GET()
    expect(res.status).toBe(500)
  })
})

// ─── PUT ───────────────────────────────────────────────────────────────────

describe('PUT /api/admin/choropleth-config', () => {
  // Payload de style valide (story E) : `ramp` = source de vérité multi-stop.
  const validPayload = {
    metric: 'obs',
    ramp: ['#111111', '#222222', '#333333', '#444444', '#555555'],
    fill_opacity: 0.7,
    outline_color_light: '#123456',
    outline_color_dark: null,
  }

  it('retourne 401 si non authentifié', async () => {
    mockAuth.mockResolvedValue(null as any)
    const res = await PUT(putReq(validPayload))
    expect(res.status).toBe(401)
  })

  it('retourne 400 si metric inconnue', async () => {
    mockAuth.mockResolvedValue(mockSession as any)
    const res = await PUT(putReq({ ...validPayload, metric: 'unknown' }))
    expect(res.status).toBe(400)
  })

  // ─── AC6 — le schéma refuse tout style invalide (400 bruyant) ───────────────
  it('AC6 — retourne 400 si ramp < 2 stops', async () => {
    mockAuth.mockResolvedValue(mockSession as any)
    const res = await PUT(putReq({ ...validPayload, ramp: ['#111111'] }))
    expect(res.status).toBe(400)
  })

  it('AC6 — retourne 400 si un stop de ramp est un hex invalide', async () => {
    mockAuth.mockResolvedValue(mockSession as any)
    const res = await PUT(putReq({ ...validPayload, ramp: ['#111111', 'rouge'] }))
    expect(res.status).toBe(400)
  })

  it('AC6 — retourne 400 si fill_opacity hors [0,1]', async () => {
    mockAuth.mockResolvedValue(mockSession as any)
    expect((await PUT(putReq({ ...validPayload, fill_opacity: 1.5 }))).status).toBe(400)
    expect((await PUT(putReq({ ...validPayload, fill_opacity: -0.2 }))).status).toBe(400)
  })

  it('AC6 — retourne 400 si outline_color non-hex-et-non-null', async () => {
    mockAuth.mockResolvedValue(mockSession as any)
    const res = await PUT(putReq({ ...validPayload, outline_color_light: 'bleu' }))
    expect(res.status).toBe(400)
  })

  it('accepte outline_color null (repli sur le contour global theme)', async () => {
    mockAuth.mockResolvedValue(mockSession as any)
    mockQuery.mockResolvedValue({ rows: [] } as any)
    const res = await PUT(putReq({ ...validPayload, outline_color_light: null, outline_color_dark: null }))
    expect(res.status).toBe(200)
  })

  it('met à jour la config, recalcule color_start/end depuis ramp, et retourne 200', async () => {
    mockAuth.mockResolvedValue(mockSession as any)
    mockQuery.mockResolvedValue({ rows: [] } as any)
    const res = await PUT(putReq(validPayload))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    // E2 : color_start/end recalculés SERVEUR depuis ramp[0]/ramp[last] (jamais du client).
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO web.choropleth_config'),
      ['obs', '#111111', '#555555', JSON.stringify(validPayload.ramp), 0.7, '#123456', null],
    )
  })

  it('retourne 500 si erreur DB', async () => {
    mockAuth.mockResolvedValue(mockSession as any)
    mockQuery.mockRejectedValue(new Error('DB down'))
    const res = await PUT(putReq({ ...validPayload, metric: 'species' }))
    expect(res.status).toBe(500)
  })
})
