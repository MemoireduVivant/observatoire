// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — clé `app_mode` côté config admin (story 12-1, AC1 / AC4 INV-A).
 *
 * - Schéma Zod `ADMIN_SCHEMAS.app_mode` : whitelist stricte 3 valeurs.
 * - INV-A : `saveAdminSection('app_mode', …)` n'écrit QUE la ligne `app_mode`
 *   (UPSERT mono-clé) — aucune autre clé `admin_config` n'est touchée.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('next/cache', () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidateTag: vi.fn(),
}))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { saveAdminSection } from '../adminConfig'
import { ADMIN_SCHEMAS } from '../adminSchemas'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
})

describe('ADMIN_SCHEMAS.app_mode — whitelist stricte', () => {
  const schema = ADMIN_SCHEMAS.app_mode

  it('accepte les 3 valeurs valides', () => {
    for (const mode of ['territoire', 'espece', 'dual']) {
      expect(schema.safeParse({ mode }).success).toBe(true)
    }
  })

  it('rejette une valeur inconnue', () => {
    expect(schema.safeParse({ mode: 'galaxie' }).success).toBe(false)
  })

  it('rejette un objet sans mode', () => {
    expect(schema.safeParse({}).success).toBe(false)
  })
})

describe('saveAdminSection(app_mode) — INV-A (mono-clé)', () => {
  it('écrit UNE seule ligne, ciblant la clé app_mode', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)

    const result = await saveAdminSection('app_mode', { mode: 'espece' })

    expect(result.success).toBe(true)
    expect(mockQuery).toHaveBeenCalledTimes(1)
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    // UPSERT mono-clé : ON CONFLICT (key) — aucune autre clé n'est affectée.
    expect(sql).toMatch(/ON CONFLICT \(key\)/)
    expect(params[0]).toBe('app_mode')
    expect(JSON.parse(params[1] as string)).toEqual({ mode: 'espece' })
  })

  it('rejette un mode invalide AVANT toute écriture', async () => {
    const result = await saveAdminSection('app_mode', { mode: 'nope' })
    expect(result.success).toBe(false)
    expect(mockQuery).not.toHaveBeenCalled()
  })
})
