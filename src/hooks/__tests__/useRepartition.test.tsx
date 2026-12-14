// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — hook `useRepartition` + helper pur `repartitionUrl` (story 13-4, AC6).
 *
 * Mock global `fetch` via `vi.stubGlobal`. Couvre : repos (cible null), fetch
 * espèce vs taxon (bonne route), dérivation `nbPays`, payload `[]` → état vide,
 * abort au unmount, route en erreur → état error.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useRepartition, repartitionUrl, type RepartitionTarget } from '../useRepartition'

function jsonResponse(body: unknown, ok = true, status = 200) {
  return Promise.resolve({
    ok,
    status,
    json: () => Promise.resolve(body),
  } as Response)
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('repartitionUrl — pure', () => {
  it('route espèce', () => {
    expect(repartitionUrl({ kind: 'espece', cdRef: 60585 })).toBe('/api/especes/60585/repartition/')
  })
  it('route taxon supra', () => {
    expect(repartitionUrl({ kind: 'taxon', rang: 'famille', cdRef: 99 })).toBe(
      '/api/taxons/famille/99/repartition/'
    )
  })
})

describe('useRepartition — repos', () => {
  it('ne fetch pas et reste au repos quand la cible est null', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useRepartition(null))
    expect(result.current.loading).toBe(false)
    expect(result.current.pays).toEqual([])
    expect(result.current.nbPays).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('useRepartition — fetch', () => {
  it('charge la répartition espèce et dérive nbPays', async () => {
    const fetchMock = vi.fn(() =>
      jsonResponse({ pays: [{ country_code: 'FR', nb_occ: 70 }, { country_code: 'BE', nb_occ: 12 }], nb_pays: 2 })
    )
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useRepartition({ kind: 'espece', cdRef: 60585 }))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(fetchMock).toHaveBeenCalledWith('/api/especes/60585/repartition/', expect.anything())
    expect(result.current.nbPays).toBe(2)
    expect(result.current.pays[0]).toEqual({ country_code: 'FR', nb_occ: 70 })
    expect(result.current.error).toBeNull()
  })

  it('charge la répartition taxon supra (route agrégée)', async () => {
    const fetchMock = vi.fn(() => jsonResponse({ pays: [{ country_code: 'ES', nb_occ: 5 }], nb_pays: 1 }))
    vi.stubGlobal('fetch', fetchMock)

    const target: RepartitionTarget = { kind: 'taxon', rang: 'classe', cdRef: 200 }
    const { result } = renderHook(() => useRepartition(target))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(fetchMock).toHaveBeenCalledWith('/api/taxons/classe/200/repartition/', expect.anything())
    expect(result.current.nbPays).toBe(1)
  })

  it('payload vide → état vide non crashant (AC3)', async () => {
    const fetchMock = vi.fn(() => jsonResponse({ pays: [], nb_pays: 0 }))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useRepartition({ kind: 'espece', cdRef: 1 }))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.pays).toEqual([])
    expect(result.current.nbPays).toBe(0)
    expect(result.current.error).toBeNull()
  })

  it('route en erreur → état error', async () => {
    const fetchMock = vi.fn(() => jsonResponse({ error: 'boom' }, false, 500))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useRepartition({ kind: 'espece', cdRef: 1 }))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).not.toBeNull()
    expect(result.current.pays).toEqual([])
  })

  it('abort au unmount (pas de setState après démontage)', async () => {
    let abortSignal: AbortSignal | undefined
    const fetchMock = vi.fn((_url: string, opts: { signal: AbortSignal }) => {
      abortSignal = opts.signal
      return new Promise<Response>(() => {}) // jamais résolu
    })
    vi.stubGlobal('fetch', fetchMock)

    const { unmount } = renderHook(() => useRepartition({ kind: 'espece', cdRef: 1 }))
    expect(abortSignal?.aborted).toBe(false)
    unmount()
    expect(abortSignal?.aborted).toBe(true)
  })
})
