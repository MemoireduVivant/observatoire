// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn(), unstable_cache: (fn: () => unknown) => fn }))
// Story 14-4 — on espionne l'invalidation ciblée SANS remplacer le module : le reste
// doit rester réel, notamment `DEFAULT_BETA_FEATURES` que consomme adminConfig.
vi.mock('@/lib/betaFeatures', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/betaFeatures')>()),
  invalidateBetaFeaturesCache: vi.fn(),
}))

import { auth } from '@/auth'
import pool from '@/lib/db'
import { revalidateTag } from 'next/cache'
import { invalidateBetaFeaturesCache } from '@/lib/betaFeatures'
import { GET, POST } from '../config/route'

const mockAuth = vi.mocked(auth)
const mockQuery = vi.mocked(pool.query)
const mockRevalidateTag = vi.mocked(revalidateTag)
const mockInvalidateBeta = vi.mocked(invalidateBetaFeaturesCache)

const makeReq = (body?: unknown, withCsrf = true) =>
  new Request('http://localhost/api/admin/config', {
    method: body !== undefined ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(withCsrf ? { 'X-Requested-With': 'XMLHttpRequest' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

const validTheme = {
  primary_ramp: ['#2d5016'],
  background_ramp: ['#f3f4f6'],
  // 7 couleurs exactement depuis la story backlog-admin-07 (décision S2-D1, `length(7)`).
  chart_ramp: ['#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b'],
}

beforeEach(() => {
  mockAuth.mockReset()
  mockQuery.mockReset()
  mockRevalidateTag.mockReset()
  mockInvalidateBeta.mockReset()
})

// ─── GET /api/admin/config ───────────────────────────────────────────────────

describe('GET /api/admin/config', () => {
  it('retourne 401 sans session', async () => {
    mockAuth.mockResolvedValue(null)

    const res = await GET()

    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('Non autorisé')
  })

  it('retourne { config, updatedAt } pour un admin authentifié', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    // getAdminConfig (rows vides → DEFAULT) puis updatedAt query
    mockQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
      .mockResolvedValueOnce({ rows: [{ key: 'theme', updated_at: new Date('2026-01-01') }], rowCount: 1 } as any)

    const res = await GET()

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toHaveProperty('config')
    expect(body).toHaveProperty('updatedAt')
    expect(body.updatedAt).toHaveProperty('theme')
  })
})

// ─── POST /api/admin/config ──────────────────────────────────────────────────

describe('POST /api/admin/config', () => {
  it('retourne 403 sans header X-Requested-With (CSRF)', async () => {
    const res = await POST(makeReq({ key: 'theme', data: validTheme }, false))

    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.error).toBe('CSRF check failed')
  })

  it('retourne 401 sans session (header CSRF présent)', async () => {
    mockAuth.mockResolvedValue(null)

    const res = await POST(makeReq({ key: 'theme', data: validTheme }))

    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('Non autorisé')
  })

  it('retourne 400 si le body JSON est invalide', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    const req = new Request('http://localhost/api/admin/config', {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/json' },
      body: 'not-json',
    })

    const res = await POST(req)

    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('Invalid JSON')
  })

  it('retourne 400 si la clé est absente de la whitelist (admin_auth)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)

    const res = await POST(makeReq({ key: 'admin_auth', data: { hash: 'x' } }))

    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('Clé invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 422 sur des colonnes de Listes rouges portées par une autre stat que la liste patrimoniale', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    const item = { key: 'phenologie', label: 'Phénologie', enabled: true, visible_by_default: true, order: 0, colonnes_lr: ['LRN|TERFXFR'] }

    const res = await POST(makeReq({ key: 'stats_config', data: [item] }))

    expect(res.status).toBe(422)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 422 si la validation Zod échoue (type incorrect)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)

    // features.share doit être boolean, pas string
    const res = await POST(makeReq({ key: 'features', data: { share: 'oui', download: false, comparison: true } }))

    expect(res.status).toBe(422)
    const body = await res.json()
    expect(body.error).toContain('Validation failed')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 200 avec updated_at sur un save valide', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    const updatedAt = new Date('2026-04-11T12:00:00Z')
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: updatedAt }], rowCount: 1 } as any)

    const res = await POST(makeReq({ key: 'theme', data: validTheme }))

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toHaveProperty('updated_at')
    expect(mockRevalidateTag).toHaveBeenCalledWith('admin-config', { expire: 0 })
  })

  it('retourne 400 si key ou data sont absents du body', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)

    const res = await POST(makeReq({ key: 'theme' })) // data absent

    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('Missing key or data')
  })
})

// ─── POST share_config (story 14-5) ──────────────────────────────────────────

describe('POST /api/admin/config — share_config (story 14-5)', () => {
  const valid = {
    territoire: { tabs: ['partager', 'donnees'], options: { partager: ['qrcode'] } },
    fiche: { tabs: ['partager'], options: { partager: ['social'] } },
  }

  it('est autorisé par la whitelist d\'écriture — PAS de 400 « Clé invalide » (AC3)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    const res = await POST(makeReq({ key: 'share_config', data: valid }))

    expect(res.status).toBe(200)
    expect(mockRevalidateTag).toHaveBeenCalledWith('admin-config', { expire: 0 })
  })

  it('retourne 422 sur un id d\'onglet inconnu (validation Zod)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)

    const res = await POST(makeReq({
      key: 'share_config',
      data: { ...valid, territoire: { tabs: ['inexistant'], options: { partager: [] } } },
    }))

    expect(res.status).toBe(422)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('n\'invalide PAS le cache beta (share_config n\'est pas du cycle de vie — 14-4 D1)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    await POST(makeReq({ key: 'share_config', data: valid }))

    expect(mockInvalidateBeta).not.toHaveBeenCalled()
  })
})

// ─── POST beta_features (story 14-4) ─────────────────────────────────────────

describe('POST /api/admin/config — beta_features (story 14-4)', () => {
  it('retourne 200 et invalide le cache du résolveur beta (AC11)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    const res = await POST(makeReq({ key: 'beta_features', data: { pdf: true } }))

    expect(res.status).toBe(200)
    expect(mockRevalidateTag).toHaveBeenCalledWith('admin-config', { expire: 0 })
    // Sans cette invalidation, Léa active une beta et ne la voit qu'après le TTL (≤ 30 s) :
    // `beta_features` est servi côté public par un cache module-level, hors du cache taggé.
    expect(mockInvalidateBeta).toHaveBeenCalledTimes(1)
  })

  it('accepte un payload partiel (INV-E)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    const res = await POST(makeReq({ key: 'beta_features', data: {} }))

    expect(res.status).toBe(200)
  })

  it('retourne 422 sur un flag non-booléen', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)

    const res = await POST(makeReq({ key: 'beta_features', data: { pdf: 'oui' } }))

    expect(res.status).toBe(422)
  })

  it('n\'invalide PAS le cache beta quand une autre clé est écrite', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    await POST(makeReq({ key: 'theme', data: validTheme }))

    expect(mockInvalidateBeta).not.toHaveBeenCalled()
  })
})

// ─── POST representations_config (story 23-3) ────────────────────────────────
// Implication ciblée : la clé DOIT être dans ALLOWED_API_KEYS (écriture, ici) ET dans
// PUBLIC_CONFIG_KEYS (lecture, testé dans adminConfig.test.ts). On NE teste PAS l'égalité des
// deux sets (ils divergent légitimement : app_mode/default_world ∈ALLOWED mais ∉PUBLIC).

describe('POST /api/admin/config — representations_config (story 23-3)', () => {
  const valid = { available: ['tree', 'table'], default: 'tree' }

  it('est autorisé par la whitelist d\'écriture — PAS de 400 « Clé invalide » (AC5)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    const res = await POST(makeReq({ key: 'representations_config', data: valid }))

    expect(res.status).toBe(200)
    expect(mockRevalidateTag).toHaveBeenCalledWith('admin-config', { expire: 0 })
  })

  it('schéma FORME LÂCHE : accepte des ids inconnus (le gate est au READ, pas au write)', async () => {
    // §P4 « gate à la LECTURE, jamais réparer le store » : un id inconnu ne doit PAS faire
    // un 400 bruyant à l'écriture (contraste VOULU avec share_config qui rejette les ids inconnus).
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    const res = await POST(makeReq({ key: 'representations_config', data: { available: ['tree', 'sunburst'], default: 'sunburst' } }))

    expect(res.status).toBe(200)
  })

  it('retourne 422 sur une forme invalide (available non-tableau)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)

    const res = await POST(makeReq({ key: 'representations_config', data: { available: 'tree', default: 'tree' } }))

    expect(res.status).toBe(422)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('n\'invalide PAS le cache beta (composition, pas cycle de vie) et n\'appelle aucun cache dédié', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    await POST(makeReq({ key: 'representations_config', data: valid }))

    // Résolveur pur sans état → rien à invalider hormis le tag admin-config.
    expect(mockInvalidateBeta).not.toHaveBeenCalled()
  })
})
