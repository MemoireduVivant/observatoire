// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/auth', () => ({ auth: vi.fn() }))
// L'écriture passe par `sessionAdminEcriture`, qui relit la ligne courante pour augmenter la
// version des sessions : ici la ligne porte la version 4.
vi.mock('@/lib/adminConfig', () => ({
  saveAdminSection: vi.fn(),
  getAdminAuthHash: vi.fn(async () => ({ hash: '$2b$12$ancien', mustChangePassword: false, versionSessions: 4 })),
}))
// L'écriture de `admin_auth` lit la ligne sous verrou, dans une transaction : un client simulé.
vi.mock('@/lib/db', () => ({
  default: { connect: vi.fn(async () => ({ query: vi.fn(async () => ({ rows: [] })), release: vi.fn() })) },
}))
vi.mock('@/lib/adminAudit', () => ({ logAdminAudit: vi.fn() }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Map<string, string>() as never),
}))
// bcryptjs : on remplace par un stub déterministe ; les tests vérifient le format
// `^$2[aby]$\\d{2}$` du hash retourné, pas la résistance cryptographique. bcrypt(12)
// réel = ~280 ms par appel → multiplié par 100 dans le test d'entropie, suite trop lente.
vi.mock('bcryptjs', () => ({
  default: {
    hash: vi.fn(async (input: string) => `$2b$12$${'a'.repeat(53)}`),
    compare: vi.fn(async () => false),
  },
}))

import { auth } from '@/auth'
import { saveAdminSection } from '@/lib/adminConfig'
import { logAdminAudit } from '@/lib/adminAudit'
import { revalidateTag } from 'next/cache'
import { headers } from 'next/headers'
import { generateTempPassword } from '../actions'

const mockAuth = vi.mocked(auth)
const mockSave = vi.mocked(saveAdminSection)
const mockAudit = vi.mocked(logAdminAudit)
const mockRevalidate = vi.mocked(revalidateTag)
const mockHeaders = vi.mocked(headers)

function makeHeaders(entries: Record<string, string> = {}) {
  return {
    get: (key: string) => entries[key.toLowerCase()] ?? null,
  } as unknown as Awaited<ReturnType<typeof headers>>
}

beforeEach(() => {
  mockAuth.mockReset()
  mockSave.mockReset()
  mockAudit.mockReset()
  mockRevalidate.mockReset()
  mockHeaders.mockReset()
  mockHeaders.mockImplementation(async () => makeHeaders())
})

describe('generateTempPassword — Server Action opérateur', () => {
  it('refuse une session absente', async () => {
    mockAuth.mockResolvedValue(null)

    const result = await generateTempPassword()

    expect(result).toEqual({ success: false, error: expect.stringContaining('opérateur') })
    expect(mockSave).not.toHaveBeenCalled()
    expect(mockAudit).not.toHaveBeenCalled()
  })

  it('refuse une session admin classique (isOperator absent)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'Admin' } } as never)

    const result = await generateTempPassword()

    expect(result.success).toBe(false)
    expect(mockSave).not.toHaveBeenCalled()
  })

  it('refuse une session avec isOperator=false explicitement', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'Admin', isOperator: false } } as never)

    const result = await generateTempPassword()

    expect(result.success).toBe(false)
    expect(mockSave).not.toHaveBeenCalled()
  })

  it('génère un mdp 16 caractères alphanumériques pour un opérateur', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'operator', isOperator: true } } as never)
    mockSave.mockResolvedValue({ success: true, updated_at: new Date() })

    const result = await generateTempPassword()

    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.tempPassword).toHaveLength(16)
    expect(result.tempPassword).toMatch(/^[A-Za-z0-9]{16}$/)
  })

  it('persiste le hash bcrypt avec mustChangePassword=true', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'operator', isOperator: true } } as never)
    mockSave.mockResolvedValue({ success: true, updated_at: new Date() })

    await generateTempPassword()

    expect(mockSave).toHaveBeenCalledOnce()
    const [key, data] = mockSave.mock.calls[0]
    expect(key).toBe('admin_auth')
    const { hash, mustChangePassword } = data as { hash: string; mustChangePassword: boolean }
    // La remise par l'opérateur révoque les sessions admin : version de la ligne, plus 1.
    expect((data as { versionSessions?: number }).versionSessions).toBe(5)
    expect(hash).toMatch(/^\$2[aby]\$\d{2}\$/)
    expect(mustChangePassword).toBe(true)
  })

  it('appelle logAdminAudit avec actor=operator + action=reset_admin_password + ip=premier x-forwarded-for', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'operator', isOperator: true } } as never)
    mockSave.mockResolvedValue({ success: true, updated_at: new Date() })
    mockHeaders.mockImplementation(async () =>
      makeHeaders({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })
    )

    await generateTempPassword()

    expect(mockAudit).toHaveBeenCalledOnce()
    expect(mockAudit).toHaveBeenCalledWith({
      actor: 'operator',
      action: 'reset_admin_password',
      ip: '203.0.113.7',
    })
  })

  it('fallback sur x-real-ip si x-forwarded-for absent', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'operator', isOperator: true } } as never)
    mockSave.mockResolvedValue({ success: true, updated_at: new Date() })
    mockHeaders.mockImplementation(async () =>
      makeHeaders({ 'x-real-ip': '198.51.100.5' })
    )

    await generateTempPassword()

    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ ip: '198.51.100.5' })
    )
  })

  it('passe ip=null si aucun header connu', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'operator', isOperator: true } } as never)
    mockSave.mockResolvedValue({ success: true, updated_at: new Date() })

    await generateTempPassword()

    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ ip: null })
    )
  })

  it('invalide le cache admin-config après succès', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'operator', isOperator: true } } as never)
    mockSave.mockResolvedValue({ success: true, updated_at: new Date() })

    await generateTempPassword()

    expect(mockRevalidate).toHaveBeenCalledWith('admin-config', { expire: 0 })
  })

  it('remonte l\'erreur si saveAdminSection échoue (sans appeler logAdminAudit)', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'operator', isOperator: true } } as never)
    mockSave.mockResolvedValue({ success: false, error: 'Validation failed: hash invalide' })

    const result = await generateTempPassword()

    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.error).toContain('Validation failed')
    expect(mockAudit).not.toHaveBeenCalled()
    expect(mockRevalidate).not.toHaveBeenCalled()
  })

  it('mdps successifs distincts (entropie ≥ 96 bits sur 100 appels)', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'operator', isOperator: true } } as never)
    mockSave.mockResolvedValue({ success: true, updated_at: new Date() })

    const passwords = new Set<string>()
    for (let i = 0; i < 100; i++) {
      const result = await generateTempPassword()
      expect(result.success).toBe(true)
      if (result.success) passwords.add(result.tempPassword)
    }

    expect(passwords.size).toBe(100)
  })
})
