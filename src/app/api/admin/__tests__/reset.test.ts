// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: () => unknown) => fn }))
vi.mock('@/lib/adminConfig', async () => {
  const actual = await vi.importActual<typeof import('@/lib/adminConfig')>('@/lib/adminConfig')
  return {
    ...actual,
    saveAdminSection: vi.fn(actual.saveAdminSection),
  }
})

import { auth } from '@/auth'
import pool from '@/lib/db'
import { revalidateTag } from 'next/cache'
import { DEFAULT_ADMIN_CONFIG, saveAdminSection } from '@/lib/adminConfig'
import { resolveLayoutConfig } from '@/lib/layoutConfig'
import { POST } from '../reset/route'

const mockAuth = vi.mocked(auth)
const mockQuery = vi.mocked(pool.query)
const mockRevalidateTag = vi.mocked(revalidateTag)
const mockSaveAdminSection = vi.mocked(saveAdminSection)

const RESET_KEYS = [
  'theme', 'stats_config', 'territories_config', 'basemaps',
  'features', 'filters_config', 'editorial', 'logo', 'favicon', 'og_image', 'seo',
]

// Helper pour créer une Request avec ou sans header CSRF
const makeReq = (withCsrf = true) =>
  new Request('http://localhost/api/admin/reset', {
    method: 'POST',
    headers: withCsrf ? { 'X-Requested-With': 'XMLHttpRequest' } : {},
  })

beforeEach(() => {
  mockAuth.mockReset()
  mockQuery.mockReset()
  mockRevalidateTag.mockReset()
})

describe('POST /api/admin/reset', () => {
  it('retourne 403 sans header X-Requested-With', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    const res = await POST(makeReq(false))
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.error).toBe('CSRF check failed')
  })

  it('retourne 401 sans session (header CSRF présent)', async () => {
    mockAuth.mockResolvedValue(null)
    const res = await POST(makeReq())
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('Non autorisé')
  })

  it('réinitialise les 11 clés et retourne { ok: true }', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as ReturnType<typeof auth> extends Promise<infer T> ? T : never)
    mockQuery.mockResolvedValue({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    const res = await POST(makeReq())

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)

    // Vérifie que saveAdminSection a été appelé pour chaque clé, plus le `DELETE` de `layout_config`
    expect(mockQuery).toHaveBeenCalledTimes(RESET_KEYS.length + 1)
    for (const key of RESET_KEYS) {
      const call = mockQuery.mock.calls.find(([_sql, params]) => (params as unknown[])[0] === key)
      expect(call, `saveAdminSection('${key}') non appelé`).toBeDefined()
      // Vérifie que la valeur passée est le JSON de la valeur par défaut
      const expectedValue = JSON.stringify(DEFAULT_ADMIN_CONFIG[key as keyof typeof DEFAULT_ADMIN_CONFIG])
      expect((call![1] as unknown[])[1]).toBe(expectedValue)
    }
  })

  it("préserve admin_auth — la clé n'est pas dans RESET_KEYS", async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as ReturnType<typeof auth> extends Promise<infer T> ? T : never)
    mockQuery.mockResolvedValue({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    await POST(makeReq())

    const authCall = mockQuery.mock.calls.find(([_sql, params]) => (params as unknown[])[0] === 'admin_auth')
    expect(authCall).toBeUndefined()
  })

  it('appelle revalidateTag("admin-config") après le reset', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as ReturnType<typeof auth> extends Promise<infer T> ? T : never)
    mockQuery.mockResolvedValue({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    await POST(makeReq())

    expect(mockRevalidateTag).toHaveBeenCalledOnce()
    expect(mockRevalidateTag).toHaveBeenCalledWith('admin-config', { expire: 0 })
  })

  it('retourne 500 avec "Erreur de sauvegarde" si saveAdminSection échoue (R4 AC2)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as ReturnType<typeof auth> extends Promise<infer T> ? T : never)
    // Override le 1er appel à saveAdminSection (clé 'theme') pour simuler un échec côté DB
    mockSaveAdminSection.mockResolvedValueOnce({ success: false, error: 'mock SQL error' })
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const res = await POST(makeReq())

    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur de sauvegarde')
    // Vérifie que le détail technique est préservé en log serveur (pas dans la réponse)
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      '[admin/reset] saveAdminSection failed',
      expect.objectContaining({ key: 'theme', error: 'mock SQL error' }),
    )
    // Vérifie le short-circuit : revalidateTag n'a PAS été appelé après échec
    expect(mockRevalidateTag).not.toHaveBeenCalled()

    consoleErrorSpy.mockRestore()
  })

  // Story `backlog-sommaire-5-ecriture-layout-par-monde` (AC14) : « Réinitialiser » efface la ligne
  // `layout_config`, les deux mondes ; l'absence vaut la dérivation. Geste explicite, le refus
  // d'écraser un monde illisible ne s'y applique pas.
  it('efface la ligne `layout_config` par un DELETE paramétré', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as ReturnType<typeof auth> extends Promise<infer T> ? T : never)
    mockQuery.mockResolvedValue({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    const res = await POST(makeReq())

    expect(res.status).toBe(200)
    const suppression = mockQuery.mock.calls.find(([sql]) => /^\s*DELETE FROM/.test(String(sql)))
    expect(suppression, 'DELETE de layout_config non émis').toBeDefined()
    expect(String(suppression![0])).toMatch(/DELETE FROM \S*admin_config WHERE key = \$1/)
    expect(suppression![1]).toEqual(['layout_config'])
  })

  it('une ligne `layout_config` absente se lit dérivée, pour les deux mondes', () => {
    const historique = { stats_config: undefined, visu_config: undefined }
    expect(resolveLayoutConfig('territoire', undefined, historique).origine).toBe('derivee')
    expect(resolveLayoutConfig('espece', undefined, historique).origine).toBe('derivee')
  })
})
