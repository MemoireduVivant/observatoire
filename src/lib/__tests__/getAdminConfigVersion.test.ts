// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-10 : le jeton de version d'une clé, lu côté serveur pour Fréquentation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const query = vi.fn()
vi.mock('@/lib/db', () => ({ default: { query: (...a: unknown[]) => query(...a) } }))

import { getAdminConfigVersion } from '@/lib/adminConfig'

beforeEach(() => query.mockReset())

describe('getAdminConfigVersion', () => {
  it('rend le texte PostgreSQL d’`updated_at`, requête paramétrée', async () => {
    query.mockResolvedValue({ rows: [{ version: '2026-10-03 10:00:00.123456+00' }] })
    expect(await getAdminConfigVersion('analytics_config')).toBe('2026-10-03 10:00:00.123456+00')
    const [sql, params] = query.mock.calls[0]
    expect(sql).toMatch(/updated_at::text AS version/)
    expect(sql).toMatch(/WHERE key = \$1/)
    expect(params).toEqual(['analytics_config'])
  })

  it('ligne absente : `null` (le lot affirmera qu’elle n’existait pas)', async () => {
    query.mockResolvedValue({ rows: [] })
    expect(await getAdminConfigVersion('analytics_config')).toBeNull()
  })

  it('base injoignable : `undefined`, rien à contrôler, jamais un throw', async () => {
    query.mockRejectedValueOnce(new Error('ECONNREFUSED'))
    expect(await getAdminConfigVersion('analytics_config')).toBeUndefined()
  })
})
