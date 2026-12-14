// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story 18-59 — hook `useFicheJournalierBySet` (re-query POST du calendrier par set de cd_ref).
 *
 * Vérifie : veille `cdRefs=null` (aucun fetch, journalier null) ; POST debouncé (body `{ cdRefs }`,
 * méthode POST, set en BODY jamais en query) ; set `[]` → POST → journalier [] ; debounce 300 ms
 * (N changements → 1 fetch) ; dégradation gracieuse (HTTP 500 / réseau → [] sans crash).
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useFicheJournalierBySet } from '../useFicheJournalierBySet'

const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

function makeResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as unknown as Response
}

beforeEach(() => {
  mockFetch.mockReset()
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

const ENDPOINT = '/api/taxons/classe/123/journalier'

describe('useFicheJournalierBySet — veille', () => {
  it('cdRefs=null → aucun fetch, journalier null', async () => {
    const { result } = renderHook(() => useFicheJournalierBySet({ endpoint: ENDPOINT, cdRefs: null }))
    await act(async () => {
      vi.advanceTimersByTime(500)
      await Promise.resolve()
    })
    expect(mockFetch).not.toHaveBeenCalled()
    expect(result.current.journalier).toBeNull()
  })
})

describe('useFicheJournalierBySet — POST debouncé', () => {
  it('set valide → 1 POST après 300 ms, body { cdRefs } (jamais en query string)', async () => {
    mockFetch.mockResolvedValue(makeResponse({ journalier: [{ date_iso: '2024-06-01', nb_obs: 7 }] }))
    const { result } = renderHook(() =>
      useFicheJournalierBySet({ endpoint: ENDPOINT, cdRefs: [60630, 60585] }),
    )
    expect(mockFetch).not.toHaveBeenCalled()
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mockFetch).toHaveBeenCalledTimes(1)
    const [url, init] = mockFetch.mock.calls[0]
    expect(url).toBe(ENDPOINT) // set en BODY, jamais en query → endpoint nu (cache GET préservé).
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({ cdRefs: [60630, 60585] })
    expect(result.current.journalier).toEqual([{ date_iso: '2024-06-01', nb_obs: 7 }])
  })

  it('set [] → POST → journalier [] (set passant vide, calendrier vide honnête)', async () => {
    mockFetch.mockResolvedValue(makeResponse({ journalier: [] }))
    const { result } = renderHook(() => useFicheJournalierBySet({ endpoint: ENDPOINT, cdRefs: [] }))
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({ cdRefs: [] })
    expect(result.current.journalier).toEqual([])
  })

  it('N changements de set rapides → 1 seul POST (debounce), contenu égal ne re-POSTe pas', async () => {
    mockFetch.mockResolvedValue(makeResponse({ journalier: [] }))
    const { rerender } = renderHook(
      ({ cdRefs }: { cdRefs: number[] }) => useFicheJournalierBySet({ endpoint: ENDPOINT, cdRefs }),
      { initialProps: { cdRefs: [1] } },
    )
    rerender({ cdRefs: [1, 2] })
    rerender({ cdRefs: [1, 2, 3] })
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })
    expect(mockFetch).toHaveBeenCalledTimes(1)
    // Nouveau tableau, MÊME contenu → pas de re-POST (clé stable join()).
    rerender({ cdRefs: [1, 2, 3] })
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })
})

describe('useFicheJournalierBySet — abort des requêtes périmées', () => {
  it('POST en vol puis retour veille (cdRefs=null) → la résolution périmée n’écrase pas (cleanup abort)', async () => {
    // fetch contrôlable : reste en vol jusqu’à résolution manuelle.
    let resolveFetch: (r: Response) => void = () => {}
    mockFetch.mockImplementation(
      () =>
        new Promise<Response>((r) => {
          resolveFetch = r
        }),
    )
    const { result, rerender } = renderHook(
      ({ cdRefs }: { cdRefs: number[] | null }) =>
        useFicheJournalierBySet({ endpoint: ENDPOINT, cdRefs }),
      { initialProps: { cdRefs: [1] as number[] | null } },
    )
    // POST du set [1] part et reste en vol.
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })
    expect(mockFetch).toHaveBeenCalledTimes(1)

    // Retour en veille → cleanup doit abort le contrôleur en vol + branche null.
    rerender({ cdRefs: null })
    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.journalier).toBeNull()

    // La requête périmée résout APRÈS → guard `aborted` doit court-circuiter (pas d’écrasement).
    await act(async () => {
      resolveFetch(makeResponse({ journalier: [{ date_iso: '2024-01-01', nb_obs: 99 }] }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current.journalier).toBeNull()
  })
})

describe('useFicheJournalierBySet — dégradation gracieuse', () => {
  it('HTTP 500 → journalier [] propre, pas de crash', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockFetch.mockResolvedValue(makeResponse({ error: 'boom' }, 500))
    const { result } = renderHook(() => useFicheJournalierBySet({ endpoint: ENDPOINT, cdRefs: [1] }))
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current.journalier).toEqual([])
    expect(result.current.isFetching).toBe(false)
    consoleError.mockRestore()
  })

  it('erreur réseau → journalier [] propre', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockFetch.mockRejectedValue(new Error('Network error'))
    const { result } = renderHook(() => useFicheJournalierBySet({ endpoint: ENDPOINT, cdRefs: [1] }))
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current.journalier).toEqual([])
    consoleError.mockRestore()
  })
})
