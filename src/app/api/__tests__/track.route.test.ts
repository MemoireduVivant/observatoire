// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC2/AC6 — route pixel `POST /api/track` (story analytics-1). Aucune DB (mock
 * `pool.query`) + gate on/off mocké. Patron `media.test.ts`.
 *
 * Vérifie le contrat **dégradable** : (a) analytics OFF → 204, aucun INSERT ; (b) ON + type
 * valide → 204 + INSERT paramétré `vm()` une fois (5 params), SANS IP/UA en clair ; (c)
 * `event_type` inconnu → 204, aucun INSERT ; (d) DB throw (pool saturé / 42P01) → 204, pas de
 * 500 ; (e) body JSON illisible → 204 ; (f) réponse toujours vide (aucune PII).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/dbSchema', () => ({ vm: (name: string) => `tenant_sentinelle.${name}` }))
vi.mock('@/lib/analyticsConfig', () => ({ getAnalyticsEnabled: vi.fn() }))

import pool from '@/lib/db'
import { getAnalyticsEnabled } from '@/lib/analyticsConfig'
import { POST } from '../track/route'

const mockQuery = vi.mocked(pool.query)
const mockEnabled = vi.mocked(getAnalyticsEnabled)

const IP = '203.0.113.42'
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1'

beforeEach(() => {
  mockQuery.mockReset()
  mockQuery.mockResolvedValue({ rows: [], rowCount: 0 } as never)
  mockEnabled.mockReset()
  mockEnabled.mockResolvedValue(true) // ON par défaut ; les cas OFF le surchargent
})

function post(bodyRaw: string | object, headers: Record<string, string> = {}) {
  const body = typeof bodyRaw === 'string' ? bodyRaw : JSON.stringify(bodyRaw)
  return POST(
    new Request('http://localhost/api/track', {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json', ...headers },
    }),
  )
}

describe('POST /api/track — contrat dégradable', () => {
  it('(a) analytics OFF ⇒ 204, aucun INSERT', async () => {
    mockEnabled.mockResolvedValue(false)
    const res = await post({ event_type: 'page_view' })
    expect(res.status).toBe(204)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('(b) ON + type valide ⇒ 204 + INSERT paramétré vm() une fois, sans IP/UA en clair', async () => {
    const res = await post({ event_type: 'fiche_view', target: '60585' }, {
      'user-agent': UA,
      'x-forwarded-for': IP,
    })
    expect(res.status).toBe(204)
    expect(mockQuery).toHaveBeenCalledTimes(1)

    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('INSERT INTO tenant_sentinelle.analytics_events')
    expect(sql).toContain('$1')
    expect(sql).toContain('$5')
    // params = [event_type, target, meta, visitor_hash, device]
    expect(params).toHaveLength(5)
    expect(params![0]).toBe('fiche_view')
    expect(params![1]).toBe('60585')
    expect(params![2]).toBeNull() // pas de meta fourni
    expect(params![3]).toMatch(/^[0-9a-f]{64}$/) // hash, pas l'IP/UA
    expect(['mobile', 'desktop', 'bot']).toContain(params![4])

    // Aucune fuite d'IP ni de UA brut dans les paramètres INSÉRÉS.
    const serialized = JSON.stringify(params)
    expect(serialized).not.toContain(IP)
    expect(serialized).not.toContain('iPhone')
  })

  it('(b bis) device dérivé mobile pour un UA iPhone', async () => {
    await post({ event_type: 'page_view' }, { 'user-agent': UA })
    expect(mockQuery.mock.calls[0][1]![4]).toBe('mobile')
  })

  it('(b ter) page_view sans target ⇒ target null', async () => {
    await post({ event_type: 'page_view' })
    expect(mockQuery.mock.calls[0][1]![1]).toBeNull()
  })

  it('(c) event_type inconnu ⇒ 204, aucun INSERT', async () => {
    const res = await post({ event_type: 'evil_injection' })
    expect(res.status).toBe(204)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('(c bis) event_type absent ⇒ 204, aucun INSERT', async () => {
    const res = await post({ target: '123' })
    expect(res.status).toBe(204)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('(d) DB throw (pool saturé) ⇒ 204, pas de 500', async () => {
    mockQuery.mockReset()
    mockQuery.mockRejectedValue(new Error('sorry, too many clients already'))
    const res = await post({ event_type: 'share_click', target: 'qrcode' })
    expect(res.status).toBe(204)
  })

  it('(d bis) table absente (42P01, instance non seedée) ⇒ 204, pas de 500', async () => {
    mockQuery.mockReset()
    mockQuery.mockRejectedValue(
      Object.assign(new Error('relation "analytics_events" does not exist'), { code: '42P01' }),
    )
    const res = await post({ event_type: 'page_view' })
    expect(res.status).toBe(204)
  })

  it('(d ter) pool.query throw SYNCHRONE (pool détruit) ⇒ 204, pas de 500', async () => {
    // Le `.catch()` sur la promesse ne couvre que le rejet ASYNC ; un throw synchrone doit
    // aussi retomber sur 204 (contrat AC2 « 204 dans TOUS les cas »).
    mockQuery.mockReset()
    mockQuery.mockImplementation(() => {
      throw new Error('Cannot use a pool after calling end on the pool')
    })
    const res = await post({ event_type: 'page_view' })
    expect(res.status).toBe(204)
  })

  it('(e) body JSON illisible ⇒ 204, aucun INSERT', async () => {
    const res = await post('not-json{{{')
    expect(res.status).toBe(204)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('(f) réponse toujours vide (aucune PII exposée)', async () => {
    const res = await post({ event_type: 'page_view' }, { 'user-agent': UA, 'x-forwarded-for': IP })
    expect(res.status).toBe(204)
    const text = await res.text()
    expect(text).toBe('')
  })
})

// ─── Extension analytics-3 (AC1) — grammaire d'INGESTION + jour parisien ──────
//
// Ce bloc est ce qui donne à INV-006 une application RUNTIME : jusqu'ici l'invariant n'était
// tenu que par l'analyse statique de `src/**` (ancre-test `noPiiInTrackPayload.test.ts`),
// donc réfutable par un `curl` ou par un bundle JS périmé encore en cache.

describe('POST /api/track — grammaire de target appliquée à l’ingestion (analytics-3, AC1)', () => {
  it('target hors grammaire (PII forgée au curl) ⇒ 204 SANS INSERT', async () => {
    const res = await post({ event_type: 'share_click', target: 'jean.dupont@example.fr' })
    expect(res.status).toBe(204)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('target avec du HTML / un espace ⇒ 204 SANS INSERT', async () => {
    expect((await post({ event_type: 'share_click', target: '<img src=x>' })).status).toBe(204)
    expect((await post({ event_type: 'filter_apply', target: 'rendez-vous chez moi' })).status).toBe(204)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('target trop long (> 120) ⇒ 204 SANS INSERT', async () => {
    const res = await post({ event_type: 'share_click', target: 'a'.repeat(121) })
    expect(res.status).toBe(204)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('page_view sur un chemin EXCLU (/admin) forgé à la main ⇒ 204 SANS INSERT', async () => {
    // La véracité de la vitrine ne dépend plus de la bonne volonté de l'émetteur.
    const res = await post({ event_type: 'page_view', target: '/admin/analytics' })
    expect(res.status).toBe(204)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('page_view : le target est INSÉRÉ normalisé (slash final coupé — cardinalité du rollup)', async () => {
    await post({ event_type: 'page_view', target: '/especes/' })
    expect(mockQuery).toHaveBeenCalledTimes(1)
    expect(mockQuery.mock.calls[0][1]![1]).toBe('/especes')
  })

  it('meta avec une clé inconnue ⇒ INSERT avec meta NETTOYÉ (event amputé, pas perdu)', async () => {
    await post({
      event_type: 'fiche_view',
      target: '60585',
      meta: { rang: 'espece', apercu: 'texte rédigé par un utilisateur' },
    })
    expect(mockQuery).toHaveBeenCalledTimes(1)
    expect(mockQuery.mock.calls[0][1]![2]).toEqual({ rang: 'espece' })
  })

  it('meta entièrement hors whitelist ⇒ INSERT avec meta null', async () => {
    await post({ event_type: 'fiche_view', target: '60585', meta: { url: 'https://x.fr/?meta=coucou' } })
    expect(mockQuery.mock.calls[0][1]![2]).toBeNull()
  })

  it('la garde de grammaire ne consulte JAMAIS le gate on/off (aucun accès DB inutile)', async () => {
    // Le refus est la garde la moins chère : elle tombe avant `getAnalyticsEnabled()`.
    mockEnabled.mockReset()
    mockEnabled.mockResolvedValue(true)
    await post({ event_type: 'share_click', target: 'jean.dupont@example.fr' })
    expect(mockEnabled).not.toHaveBeenCalled()
  })
})

describe('POST /api/track — jour de hash aligné sur Europe/Paris (analytics-3, §Décision 3)', () => {
  it('deux instants encadrant minuit UTC mais dans la même journée parisienne ⇒ MÊME hash', async () => {
    // 2026-07-14 23:30 UTC et 2026-07-15 00:30 UTC sont tous deux le 15 juillet à Paris.
    // Sous l'ancien `dayISO` UTC, le sel tournait entre les deux ⇒ deux hash ⇒ un visiteur
    // compté deux fois le même jour parisien.
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-07-14T23:30:00Z'))
      await post({ event_type: 'page_view' }, { 'user-agent': UA, 'x-forwarded-for': IP })
      const avant = mockQuery.mock.calls[0][1]![3]

      mockQuery.mockClear()
      vi.setSystemTime(new Date('2026-07-15T00:30:00Z'))
      await post({ event_type: 'page_view' }, { 'user-agent': UA, 'x-forwarded-for': IP })
      const apres = mockQuery.mock.calls[0][1]![3]

      expect(apres).toBe(avant)
    } finally {
      vi.useRealTimers()
    }
  })

  it('deux instants de part et d’autre de MINUIT PARISIEN ⇒ hash DIFFÉRENTS (le sel tourne bien)', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-07-14T21:30:00Z')) // 23:30 à Paris, le 14
      await post({ event_type: 'page_view' }, { 'user-agent': UA, 'x-forwarded-for': IP })
      const avant = mockQuery.mock.calls[0][1]![3]

      mockQuery.mockClear()
      vi.setSystemTime(new Date('2026-07-14T22:30:00Z')) // 00:30 à Paris, le 15
      await post({ event_type: 'page_view' }, { 'user-agent': UA, 'x-forwarded-for': IP })
      const apres = mockQuery.mock.calls[0][1]![3]

      expect(apres).not.toBe(avant)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('POST /api/track — correctif de revue : type du `target` (2026-07-25)', () => {
  it('`target` d’un AUTRE type ⇒ 204 SANS INSERT (refusé, pas effacé)', async () => {
    // Avant : `typeof body.target === 'string' ? … : null` écrasait le type fautif en `null`,
    // que `isAcceptableTarget` accepte (« l'absence n'est pas une violation ») ⇒ la ligne était
    // ÉCRITE avec `target NULL`, roulée sous `''`, gonflant la sentinelle sans jamais pouvoir
    // être attribuée — l'inverse exact du contrat annoncé (« hors grammaire ⇒ 204 sans INSERT »).
    for (const target of [60585, { a: 1 }, ['x'], true]) {
      mockQuery.mockClear()
      const res = await post({ event_type: 'fiche_view', target })
      expect(res.status).toBe(204)
      expect(mockQuery).not.toHaveBeenCalled()
    }
  })

  it('`target` ABSENT reste légitime (204 AVEC insert) — la règle n’a pas été durcie par erreur', async () => {
    mockQuery.mockClear()
    const res = await post({ event_type: 'page_view', target: '/especes' })
    expect(res.status).toBe(204)
    expect(mockQuery).toHaveBeenCalled()
  })
})
