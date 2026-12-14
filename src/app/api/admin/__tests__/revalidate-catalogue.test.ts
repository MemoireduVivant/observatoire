// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — route POST /api/admin/revalidate-catalogue
 * (Story backlog-robustesse-fallback-catalogue, T2).
 *
 * Invalide le cache `unstable_cache` du catalogue (tag `especes-catalogue`) après
 * un REFRESH de la VM. Sécurité identique aux autres mutations admin : CSRF + auth.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))

import { auth } from '@/auth'
import { revalidateTag } from 'next/cache'
import { CATALOGUE_CACHE_TAG } from '@/lib/cacheTags'
import { POST } from '../revalidate-catalogue/route'

const mockAuth = vi.mocked(auth)
const mockRevalidateTag = vi.mocked(revalidateTag)

const makeReq = (withCsrf = true) =>
  new Request('http://localhost/api/admin/revalidate-catalogue', {
    method: 'POST',
    headers: withCsrf ? { 'X-Requested-With': 'XMLHttpRequest' } : {},
  })

beforeEach(() => {
  mockAuth.mockReset()
  mockRevalidateTag.mockReset()
})

describe('POST /api/admin/revalidate-catalogue', () => {
  it('retourne 403 sans header X-Requested-With', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as never)
    const res = await POST(makeReq(false))
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.error).toBe('CSRF check failed')
    // Short-circuit CSRF : pas d'invalidation déclenchée.
    expect(mockRevalidateTag).not.toHaveBeenCalled()
  })

  it('retourne 401 sans session (header CSRF présent)', async () => {
    mockAuth.mockResolvedValue(null)
    const res = await POST(makeReq())
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('Non autorisé')
    expect(mockRevalidateTag).not.toHaveBeenCalled()
  })

  it('invalide le tag especes-catalogue et retourne { ok: true } (session OK)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as never)
    const res = await POST(makeReq())
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.tag).toBe('especes-catalogue')
    expect(mockRevalidateTag).toHaveBeenCalledOnce()
    expect(mockRevalidateTag).toHaveBeenCalledWith(CATALOGUE_CACHE_TAG, { expire: 0 })
  })
})
