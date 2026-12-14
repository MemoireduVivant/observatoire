// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-embed-sites-autorises, T2 (AC5) : le lecteur serveur de `embed_config`.
 * Cache de module TTL 30 s, une seule requête en vol, repli fermé sur toute erreur (D6).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { query } = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('@/lib/db', () => ({ default: { query } }))

import {
  EMBED_CONFIG_KEY,
  getEmbedConfig,
  getEmbedConfigStored,
  invalidateEmbedConfigCache,
} from '../embedConfig'
import { EMBED_CONFIG_DEFAUT } from '../embedConfigCore'

beforeEach(() => {
  query.mockReset()
  invalidateEmbedConfigCache()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('getEmbedConfig (AC5)', () => {
  it('la clé est embed_config, lue par requête paramétrée sur admin_config', async () => {
    query.mockResolvedValue({ rows: [] })
    await getEmbedConfig()
    expect(EMBED_CONFIG_KEY).toBe('embed_config')
    const [sql, params] = query.mock.calls[0]
    expect(sql).toMatch(/SELECT value FROM \S*admin_config WHERE key = \$1/)
    expect(params).toEqual(['embed_config'])
  })

  it('ligne absente : défaut fermé', async () => {
    query.mockResolvedValue({ rows: [] })
    expect(await getEmbedConfig()).toEqual(EMBED_CONFIG_DEFAUT)
  })

  it('ligne valide : résolue (normalisée)', async () => {
    query.mockResolvedValue({ rows: [{ value: { frame_ancestors: ['https://WWW.gon.fr/'] } }] })
    expect(await getEmbedConfig()).toEqual({ frame_ancestors: ['https://www.gon.fr'] })
  })

  it('ligne corrompue : défaut fermé, sans lever', async () => {
    query.mockResolvedValue({ rows: [{ value: 'https://gon.fr' }] })
    expect(await getEmbedConfig()).toEqual(EMBED_CONFIG_DEFAUT)
  })

  it('erreur pg (42P01, pool down) : défaut fermé, sans lever (D6)', async () => {
    query.mockRejectedValue(Object.assign(new Error('relation absente'), { code: '42P01' }))
    expect(await getEmbedConfig()).toEqual(EMBED_CONFIG_DEFAUT)
  })

  it('TTL 30 s : une seule lecture dans la fenêtre, une nouvelle après', async () => {
    vi.useFakeTimers()
    query.mockResolvedValue({ rows: [{ value: { frame_ancestors: ['https://a.fr'] } }] })
    await getEmbedConfig()
    await getEmbedConfig()
    expect(query).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(29_000)
    await getEmbedConfig()
    expect(query).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(2_000)
    query.mockResolvedValue({ rows: [{ value: { frame_ancestors: ['https://b.fr'] } }] })
    expect(await getEmbedConfig()).toEqual({ frame_ancestors: ['https://b.fr'] })
    expect(query).toHaveBeenCalledTimes(2)
  })

  it('une seule requête en vol : des appels simultanés partagent la même lecture', async () => {
    let resoudre!: (v: unknown) => void
    query.mockReturnValue(new Promise((r) => (resoudre = r)))
    const p1 = getEmbedConfig()
    const p2 = getEmbedConfig()
    const p3 = getEmbedConfigStored()
    resoudre({ rows: [{ value: { frame_ancestors: ['https://a.fr'] } }] })
    expect(await p1).toEqual({ frame_ancestors: ['https://a.fr'] })
    expect(await p2).toEqual({ frame_ancestors: ['https://a.fr'] })
    expect(await p3).toEqual({ frame_ancestors: ['https://a.fr'] })
    expect(query).toHaveBeenCalledTimes(1)
  })

  it("l'erreur est elle aussi mise en cache le temps du TTL (pas de rafale sur une base tombée)", async () => {
    query.mockRejectedValue(new Error('down'))
    await getEmbedConfig()
    await getEmbedConfig()
    expect(query).toHaveBeenCalledTimes(1)
  })

  it("invalidateEmbedConfigCache force une relecture", async () => {
    query.mockResolvedValue({ rows: [{ value: { frame_ancestors: ['https://a.fr'] } }] })
    await getEmbedConfig()
    invalidateEmbedConfigCache()
    query.mockResolvedValue({ rows: [{ value: { frame_ancestors: ['https://b.fr'] } }] })
    expect(await getEmbedConfig()).toEqual({ frame_ancestors: ['https://b.fr'] })
    expect(query).toHaveBeenCalledTimes(2)
  })
})

describe('getEmbedConfigStored (AC5)', () => {
  it('null si la clé n’a jamais été écrite', async () => {
    query.mockResolvedValue({ rows: [] })
    expect(await getEmbedConfigStored()).toBeNull()
  })

  it('null si la base ne répond pas (l’écran affiche le défaut)', async () => {
    query.mockRejectedValue(new Error('down'))
    expect(await getEmbedConfigStored()).toBeNull()
  })

  it('la valeur résolue sinon', async () => {
    query.mockResolvedValue({ rows: [{ value: { frame_ancestors: [] } }] })
    expect(await getEmbedConfigStored()).toEqual({ frame_ancestors: [] })
  })
})

describe('invaliderApresEcriture vide le cache du lecteur (AC5)', () => {
  it("écrire embed_config appelle invalidateEmbedConfigCache", async () => {
    vi.resetModules()
    const invalider = vi.fn()
    vi.doMock('@/lib/embed/embedConfig', async (orig) => ({
      ...(await orig<typeof import('../embedConfig')>()),
      invalidateEmbedConfigCache: invalider,
    }))
    vi.doMock('next/cache', () => ({
      revalidateTag: vi.fn(),
      revalidatePath: vi.fn(),
      unstable_cache: (fn: unknown) => fn,
    }))
    const { invaliderApresEcriture } = await import('@/lib/adminConfigEcriture')
    invaliderApresEcriture('theme')
    expect(invalider).not.toHaveBeenCalled()
    invaliderApresEcriture('embed_config')
    expect(invalider).toHaveBeenCalledTimes(1)
    vi.doUnmock('@/lib/embed/embedConfig')
    vi.doUnmock('next/cache')
  })
})
