// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC5/AC6 — résolveur serveur du on/off analytics (story analytics-1).
 *
 * Mock `pool.query` via `vi.mock('@/lib/db')` + `vm()` mocké en sentinelle (prouve le
 * passage par `vm()`, un `web.admin_config` hardcodé passerait inaperçu). Vérifie : défaut
 * OFF (clé absente) ; `{ enabled: true }` → ON ; **fail-safe OFF** sur throw DB / valeur
 * illisible ; cache TTL + invalidation.
 *
 * NB cache React : `cache()` est pass-through hors contexte de rendu (vitest) — c'est le
 * cache module-level TTL qui est exercé ici, exactement ce qu'on veut tester.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/dbSchema', () => ({ vm: (name: string) => `tenant_sentinelle.${name}` }))

import pool from '@/lib/db'
import {
  getAnalyticsConfig,
  getAnalyticsEnabled,
  invalidateAnalyticsConfigCache,
} from '../analyticsConfig'

const mockQuery = vi.mocked(pool.query)

/** Forme un résultat pg : `undefined` ⇒ 0 ligne (clé absente). */
function rows(value: unknown) {
  return { rows: value === undefined ? [] : [{ value }], rowCount: value === undefined ? 0 : 1 } as never
}

beforeEach(() => {
  mockQuery.mockReset()
  invalidateAnalyticsConfigCache()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('getAnalyticsConfig — cascade nominale', () => {
  it('clé absente (instance vierge) ⇒ OFF', async () => {
    mockQuery.mockResolvedValue(rows(undefined))
    await expect(getAnalyticsConfig()).resolves.toEqual({ enabled: false })
  })

  it('lit analytics_config via vm() en paramètre positionnel', async () => {
    mockQuery.mockResolvedValue(rows(undefined))
    await getAnalyticsConfig()
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('tenant_sentinelle.admin_config')
    expect(sql).toContain('$1')
    expect(params).toEqual(['analytics_config'])
  })

  it('{ enabled: true } en DB ⇒ ON', async () => {
    mockQuery.mockResolvedValue(rows({ enabled: true }))
    await expect(getAnalyticsConfig()).resolves.toEqual({ enabled: true })
    await expect(getAnalyticsEnabled()).resolves.toBe(true)
  })

  it('{ enabled: false } en DB ⇒ OFF', async () => {
    mockQuery.mockResolvedValue(rows({ enabled: false }))
    await expect(getAnalyticsEnabled()).resolves.toBe(false)
  })
})

describe('getAnalyticsConfig — fail-safe OFF, jamais un throw (AC5)', () => {
  it('DB down (pool rejette) ⇒ OFF', async () => {
    mockQuery.mockRejectedValue(new Error('ECONNREFUSED'))
    await expect(getAnalyticsConfig()).resolves.toEqual({ enabled: false })
  })

  it('42P01 (table admin absente, instance non bootstrappée) ⇒ OFF', async () => {
    mockQuery.mockRejectedValue(Object.assign(new Error('relation does not exist'), { code: '42P01' }))
    await expect(getAnalyticsEnabled()).resolves.toBe(false)
  })

  it('value null ⇒ OFF', async () => {
    mockQuery.mockResolvedValue(rows(null))
    await expect(getAnalyticsEnabled()).resolves.toBe(false)
  })

  it('value non-objet (string) ⇒ OFF', async () => {
    mockQuery.mockResolvedValue(rows('nope'))
    await expect(getAnalyticsEnabled()).resolves.toBe(false)
  })

  it('enabled non-booléen ("true", 1) ⇒ ignoré ⇒ OFF', async () => {
    mockQuery.mockResolvedValue(rows({ enabled: 'true' }))
    await expect(getAnalyticsEnabled()).resolves.toBe(false)
    invalidateAnalyticsConfigCache()
    mockQuery.mockResolvedValue(rows({ enabled: 1 }))
    await expect(getAnalyticsEnabled()).resolves.toBe(false)
  })

  it('objet vide {} ⇒ OFF (enabled absent → défaut)', async () => {
    mockQuery.mockResolvedValue(rows({}))
    await expect(getAnalyticsEnabled()).resolves.toBe(false)
  })
})

describe('getAnalyticsConfig — cache module-level TTL + invalidation', () => {
  it('deux appels rapprochés ⇒ une seule requête DB', async () => {
    mockQuery.mockResolvedValue(rows({ enabled: true }))
    await getAnalyticsConfig()
    await getAnalyticsConfig()
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('invalidateAnalyticsConfigCache() force une relecture DB', async () => {
    mockQuery.mockResolvedValue(rows({ enabled: true }))
    await getAnalyticsConfig()
    invalidateAnalyticsConfigCache()
    await getAnalyticsConfig()
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('le cache expire après le TTL (30 s)', async () => {
    vi.useFakeTimers()
    mockQuery.mockResolvedValue(rows({ enabled: true }))
    await getAnalyticsConfig()
    vi.advanceTimersByTime(31_000)
    await getAnalyticsConfig()
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })
})
