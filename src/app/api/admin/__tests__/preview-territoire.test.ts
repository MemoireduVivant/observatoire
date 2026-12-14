// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import { auth } from '@/auth'
import { GET } from '../preview-territoire/route'

const mockAuth = vi.mocked(auth)

beforeEach(() => { mockAuth.mockReset() })

describe('GET /api/admin/preview-territoire', () => {
  it('retourne 401 sans session', async () => {
    mockAuth.mockResolvedValue(null)
    const res = await GET()
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('Non autorisé')
  })
})
