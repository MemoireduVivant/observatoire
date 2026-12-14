// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13a (AC5) : le `GET /api/admin/config` formate « Modifié le » par le
 * formateur unique, fuseau `Europe/Paris` fixé, quel que soit le fuseau du serveur.
 */
import { vi, describe, it, expect, beforeEach, afterAll } from 'vitest'

// Le poste de dev est à l'heure de Paris : sans ce réglage, un formateur sans fuseau passerait.
// Un conteneur de production tourne en UTC. ⚠️ Posé AVANT les imports (`vi.hoisted`) : le
// formateur construit ses `Intl.DateTimeFormat` au chargement du module, qui figent le fuseau du
// processus à cet instant. Un `beforeAll` arriverait trop tard et le test resterait vert.
const tzAvant = vi.hoisted(() => {
  const avant = process.env.TZ
  process.env.TZ = 'UTC'
  return avant
})
afterAll(() => {
  // `process.env.TZ = undefined` écrirait la chaîne « undefined », un fuseau invalide.
  if (tzAvant === undefined) delete process.env.TZ
  else process.env.TZ = tzAvant
})

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/auth', () => ({ auth: vi.fn(async () => ({ user: { name: 'admin' } })) }))
vi.mock('@/lib/adminConfig', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfig')>()),
  getAdminConfig: vi.fn(async () => ({})),
}))

import pool from '@/lib/db'
import { GET } from '../admin/config/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
})

describe('GET /api/admin/config : « Modifié le »', () => {
  it('rend l’heure de Paris (12:05 UTC en octobre ⇒ 14:05)', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { key: 'seo', updated_at: new Date('2026-10-02T12:05:00Z'), version: '2026-10-02 12:05:00.123456+00' },
        { key: 'logo', updated_at: null, version: null },
      ],
    } as never)

    const res = await GET()
    const corps = await res.json()

    expect(corps.updatedAt.seo).toBe('02/10/2026 à 14:05')
    expect(corps.updatedAt.logo).toBeNull()
    expect(corps.versions.seo).toBe('2026-10-02 12:05:00.123456+00')
  })
})
