// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route de la fréquentation : l'empreinte d'un visiteur n'est jamais salée par une constante du
 * code. Sans `ANALYTICS_HASH_SALT`, le sel vient d'`AUTH_SECRET` : il diffère d'une instance à
 * l'autre, et l'empreinte ne se retrouve pas en énumérant des adresses avec le code sous les yeux.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/dbSchema', () => ({ vm: (name: string) => `tenant_sentinelle.${name}` }))
vi.mock('@/lib/analyticsConfig', () => ({ getAnalyticsEnabled: vi.fn(async () => true) }))

import pool from '@/lib/db'
import { POST } from '../track/route'
import { visitorHash } from '@/lib/analytics/hash'

const mockQuery = vi.mocked(pool.query)
const IP = '203.0.113.42'
const UA = 'Mozilla/5.0 (X11; Linux x86_64) Firefox/130.0'
const SEL_D_AVANT = 'obs-analytics-fallback-salt'

/** Empreinte insérée par la route pour le visiteur d'essai, à l'instant fixé. */
async function empreinteInseree(): Promise<string> {
  mockQuery.mockReset()
  mockQuery.mockResolvedValue({ rows: [], rowCount: 0 } as never)
  const res = await POST(
    new Request('http://localhost/api/track', {
      method: 'POST',
      body: JSON.stringify({ event_type: 'fiche_view', target: '60585' }),
      headers: { 'content-type': 'application/json', 'user-agent': UA, 'x-forwarded-for': IP },
    }),
  )
  expect(res.status).toBe(204)
  return (mockQuery.mock.calls[0][1] as unknown[])[3] as string
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-31T10:00:00Z'))
  vi.stubEnv('ANALYTICS_HASH_SALT', '')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('sel de l’empreinte visiteur', () => {
  it('sans ANALYTICS_HASH_SALT : l’empreinte n’est pas celle que donne la constante d’avant', async () => {
    vi.stubEnv('AUTH_SECRET', 'secret-instance-a')
    const empreinte = await empreinteInseree()
    expect(empreinte).toMatch(/^[0-9a-f]{64}$/)
    expect(empreinte).not.toBe(visitorHash(IP, UA, '2026-10-31', SEL_D_AVANT))
    expect(empreinte).not.toBe(visitorHash(IP, UA, '2026-10-31', ''))
  })

  it('deux instances, deux secrets : deux empreintes pour le même visiteur', async () => {
    vi.stubEnv('AUTH_SECRET', 'secret-instance-a')
    const a = await empreinteInseree()
    vi.stubEnv('AUTH_SECRET', 'secret-instance-b')
    expect(await empreinteInseree()).not.toBe(a)
  })

  it('ANALYTICS_HASH_SALT posée : c’est elle qui sale', async () => {
    vi.stubEnv('AUTH_SECRET', 'secret-instance-a')
    vi.stubEnv('ANALYTICS_HASH_SALT', 'sel-de-l-instance')
    expect(await empreinteInseree()).toBe(visitorHash(IP, UA, '2026-10-31', 'sel-de-l-instance'))
  })
})
