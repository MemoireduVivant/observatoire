// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fetchApi, fetchSilent } from '../_fetchApi'

describe('fetchApi', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('parse JSON sur 200 OK', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ foo: 'bar' }),
    } as unknown as Response)
    await expect(fetchApi('/api/x')).resolves.toEqual({ foo: 'bar' })
  })

  it('throw avec message contenant path + status + body sur !ok', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: () => Promise.resolve('boom'),
    } as unknown as Response)
    await expect(fetchApi('/api/y')).rejects.toThrow(/Erreur API \/api\/y: 500 — boom/)
  })

  it('passe le signal à fetch quand fourni', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({}),
    } as unknown as Response)
    const controller = new AbortController()
    await fetchApi('/api/z', controller.signal)
    expect(mockFetch).toHaveBeenCalledWith('/api/z', { signal: controller.signal })
  })

  it('appelle fetch sans options quand signal est undefined', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({}),
    } as unknown as Response)
    await fetchApi('/api/w')
    const [url] = mockFetch.mock.calls[0]
    expect(url).toBe('/api/w')
  })

  it('fetchSilent retourne la Response brute (ok ou !ok), propage signal', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    const fakeOk = { ok: true, status: 200 } as unknown as Response
    const fakeKo = { ok: false, status: 500 } as unknown as Response
    mockFetch.mockResolvedValueOnce(fakeOk)
    mockFetch.mockResolvedValueOnce(fakeKo)

    const controller = new AbortController()
    await expect(fetchSilent('/api/silent-ok', controller.signal)).resolves.toBe(fakeOk)
    expect(mockFetch).toHaveBeenLastCalledWith('/api/silent-ok', { signal: controller.signal })

    await expect(fetchSilent('/api/silent-ko')).resolves.toBe(fakeKo)
    expect(mockFetch).toHaveBeenLastCalledWith('/api/silent-ko', undefined)
  })

  it('propage l\'AbortError natif sans le wrapper en `Erreur API ...`', async () => {
    // Contrat consommé par le helper `isAbort` de `ChoroplethTaxoSearch.tsx` (hérité de
    // l'ex-panneau du choroplèthe) : `e instanceof Error && e.name === 'AbortError'`.
    // Si _fetchApi wrappe l'AbortError dans `new Error('Erreur API ...')`, le check perd `name === 'AbortError'`.
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    const abortErr =
      typeof DOMException !== 'undefined'
        ? new DOMException('aborted', 'AbortError')
        : Object.assign(new Error('aborted'), { name: 'AbortError' })
    mockFetch.mockRejectedValueOnce(abortErr)
    const controller = new AbortController()
    // Identité référentielle (verrou anti-wrap) + message préservé : si quelqu'un wrappe
    // l'AbortError dans `new Error('Erreur API ...')` en copiant juste `name`, ces deux
    // assertions échoueraient (Object identity break + message différent).
    const err = await fetchApi('/api/abort', controller.signal).catch((e) => e as Error)
    expect(err).toBe(abortErr)
    expect(err.name).toBe('AbortError')
    expect(err.message).toBe('aborted')
  })
})
