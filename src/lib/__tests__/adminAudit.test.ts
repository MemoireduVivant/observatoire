// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { vi, describe, it, expect, beforeEach } from 'vitest'
import { createHmac } from 'crypto'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

const TEST_AUTH_SECRET = 'test-auth-secret-for-vitest'

import pool from '@/lib/db'
import { logAdminAudit } from '../adminAudit'

const mockQuery = vi.mocked(pool.query)

describe('logAdminAudit — helper d\'audit administratif', () => {
  beforeEach(() => {
    mockQuery.mockReset()
    vi.stubEnv('AUTH_SECRET', TEST_AUTH_SECRET)
  })

  it('INSERT avec actor / action / details / ip_hash dans web.admin_audit_log', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 } as never)

    await logAdminAudit({
      actor: 'operator',
      action: 'login',
      details: { source: 'test' },
      ip: '198.51.100.4',
    })

    expect(mockQuery).toHaveBeenCalledTimes(1)
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('web.admin_audit_log')
    expect(sql).toContain('INSERT INTO')
    expect(params[0]).toBe('operator')
    expect(params[1]).toBe('login')
    expect(params[2]).toBe(JSON.stringify({ source: 'test' }))
    // ip_hash = HMAC-SHA256(AUTH_SECRET, ip) — jamais l'IP en clair
    const expectedIpHash = createHmac('sha256', TEST_AUTH_SECRET).update('198.51.100.4').digest('hex')
    expect(params[3]).toBe(expectedIpHash)
    expect((params[3] as string).length).toBe(64)
  })

  it('hash IP = HMAC-SHA256 hex (64 chars), jamais l\'IP en clair', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 } as never)

    await logAdminAudit({
      actor: 'admin',
      action: 'change_password',
      ip: '192.168.1.42',
    })

    const params = mockQuery.mock.calls[0]?.[1] as unknown[]
    const ipHash = params[3] as string
    expect(ipHash).toMatch(/^[a-f0-9]{64}$/)
    expect(ipHash).not.toContain('192.168.1.42')
  })

  it('ip_hash null si aucune IP fournie', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 } as never)

    await logAdminAudit({ actor: 'operator', action: 'reset_admin_password' })

    const params = mockQuery.mock.calls[0]?.[1] as unknown[]
    expect(params[3]).toBeNull()
  })

  it('ip_hash null si AUTH_SECRET absent', async () => {
    vi.stubEnv('AUTH_SECRET', undefined as unknown as string)
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 } as never)

    await logAdminAudit({ actor: 'operator', action: 'login', ip: '198.51.100.4' })

    const params = mockQuery.mock.calls[0]?.[1] as unknown[]
    expect(params[3]).toBeNull()
  })

  it('details JSON null par défaut quand non fourni', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 } as never)

    await logAdminAudit({ actor: 'admin', action: 'login' })

    const params = mockQuery.mock.calls[0]?.[1] as unknown[]
    expect(params[2]).toBeNull()
  })

  it('fail-soft : ne lève pas si la DB rejette l\'INSERT (table absente, etc.)', async () => {
    mockQuery.mockRejectedValueOnce(new Error('relation "web.admin_audit_log" does not exist'))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    await expect(
      logAdminAudit({ actor: 'operator', action: 'login', ip: '198.51.100.4' })
    ).resolves.toBeUndefined()

    expect(errorSpy).toHaveBeenCalledOnce()
    errorSpy.mockRestore()
  })
})
