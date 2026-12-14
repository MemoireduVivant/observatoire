// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC8 de backlog-acces-instance-privee-1 : les robots montrent le badge, et un refus de la
 * barrière se nomme (jamais un faux écart).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { entetesBadge, estRefusBarriere, MESSAGE_BARRIERE } from '../badgeAcces'
import { getHttp } from '../concordance/infra'
import { Indetermine } from '../concordance/types'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function refus() {
  return new Response(JSON.stringify({ error: 'site_access_required' }), { status: 401 })
}

describe('badge des robots', () => {
  it('entetesBadge : Bearer quand la variable est posée, rien sinon', () => {
    expect(entetesBadge({ SITE_ACCESS_SERVICE_TOKEN: 'abc' })).toEqual({ authorization: 'Bearer abc' })
    expect(entetesBadge({})).toEqual({})
  })

  it('estRefusBarriere distingue le 401 de la barrière d’un autre 401', async () => {
    expect(await estRefusBarriere(refus())).toBe(true)
    expect(await estRefusBarriere(new Response('{"error":"Non autorisé"}', { status: 401 }))).toBe(false)
    expect(await estRefusBarriere(new Response('pas du json', { status: 401 }))).toBe(false)
  })

  it('concordance : getHttp envoie le badge', async () => {
    vi.stubEnv('SITE_ACCESS_SERVICE_TOKEN', 'badge-de-test')
    const f = vi.fn(async () => new Response('{"ok":true}', { status: 200 }))
    vi.stubGlobal('fetch', f)
    await getHttp('http://localhost:3000/api/x')
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer badge-de-test')
  })

  it('concordance : un 401 de la barrière est INDÉTERMINÉ et nomme la variable, sans le badge', async () => {
    vi.stubEnv('SITE_ACCESS_SERVICE_TOKEN', 'badge-secret-qui-ne-doit-pas-fuir')
    vi.stubGlobal('fetch', vi.fn(async () => refus()))
    const err = await getHttp('http://localhost:3000/api/x').catch((e) => e)
    expect(err).toBeInstanceOf(Indetermine)
    expect(err.message).toContain(MESSAGE_BARRIERE)
    expect(err.message).not.toContain('badge-secret')
  })
})
