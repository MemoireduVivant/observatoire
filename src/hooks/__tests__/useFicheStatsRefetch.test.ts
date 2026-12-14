// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story 17-7 — hook `useFicheStatsRefetch`.
 *
 * Vérifie : gating dégradé+filtré (`enabled`, AC-7.1) ; debounce 300 ms (AC-7.2) ;
 * abort A→B→C (seul C résout, AC-7.3) ; URL sérialisée incluant lieu/type_lieu
 * (AC-7.5) ; double fetch stats+statuts ; dégradation gracieuse (AC-7.9).
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useFicheStatsRefetch } from '../useFicheStatsRefetch'
import type { FicheFilterState } from '@/lib/fiches/types'

const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

const moisFilter: FicheFilterState = { temporal: [5, 6], geographic: null }

function makeResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as unknown as Response
}

const STATS_BODY = { kpi: { nb_obs: 42 }, pheno: [], annuel: [], anMois: [] }

beforeEach(() => {
  mockFetch.mockReset()
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

// ─── Gating dégradé + filtré (AC-7.1) ────────────────────────────────────────

describe('useFicheStatsRefetch — gating (AC-7.1)', () => {
  it('enabled=false → aucun fetch (sous le seuil OU aucun filtre)', async () => {
    mockFetch.mockResolvedValue(makeResponse(STATS_BODY))
    renderHook(() =>
      useFicheStatsRefetch({
        endpointStats: '/api/taxons/classe/123/stats',
        filters: moisFilter,
        lieu: null,
        enabled: false,
      }),
    )
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('enabled=true → fetch après 300 ms', async () => {
    mockFetch.mockResolvedValue(makeResponse(STATS_BODY))
    const { result } = renderHook(() =>
      useFicheStatsRefetch({
        endpointStats: '/api/taxons/classe/123/stats',
        filters: moisFilter,
        lieu: null,
        enabled: true,
      }),
    )
    expect(mockFetch).not.toHaveBeenCalled()
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(result.current.stats).toEqual(STATS_BODY)
  })

  it('enabled true→false → abort + reset à null (retour aux totaux de montage)', async () => {
    mockFetch.mockResolvedValue(makeResponse(STATS_BODY))
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useFicheStatsRefetch({
          endpointStats: '/api/taxons/classe/123/stats',
          filters: moisFilter,
          lieu: null,
          enabled,
        }),
      { initialProps: { enabled: true } },
    )
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current.stats).toEqual(STATS_BODY)
    rerender({ enabled: false })
    await act(async () => { await Promise.resolve() })
    expect(result.current.stats).toBeNull()
  })
})

// ─── Debounce (AC-7.2) ───────────────────────────────────────────────────────

describe('useFicheStatsRefetch — debounce 300 ms (AC-7.2)', () => {
  it('N changements rapides → 1 seul fetch', async () => {
    mockFetch.mockResolvedValue(makeResponse(STATS_BODY))
    const { rerender } = renderHook(
      ({ filters }: { filters: FicheFilterState }) =>
        useFicheStatsRefetch({
          endpointStats: '/api/taxons/classe/123/stats',
          filters,
          lieu: null,
          enabled: true,
        }),
      { initialProps: { filters: { temporal: [3], geographic: null } as FicheFilterState } },
    )
    rerender({ filters: { temporal: [3, 4], geographic: null } })
    rerender({ filters: moisFilter })
    expect(mockFetch).not.toHaveBeenCalled()
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })
    expect(mockFetch).toHaveBeenCalledTimes(1)
    const url = mockFetch.mock.calls[0]?.[0] as string
    expect(new URLSearchParams(url.split('?')[1] ?? '').get('mois')).toBe('5,6')
  })
})

// ─── Abort A→B→C (AC-7.3) ────────────────────────────────────────────────────

describe('useFicheStatsRefetch — abort (AC-7.3)', () => {
  it('A→B→C : seul C résout (A et B abortés)', async () => {
    let resolveA: (v: Response) => void
    let resolveB: (v: Response) => void
    const promiseA = new Promise<Response>((res) => { resolveA = res })
    const promiseB = new Promise<Response>((res) => { resolveB = res })

    mockFetch
      .mockReturnValueOnce(promiseA)
      .mockReturnValueOnce(promiseB)
      .mockResolvedValue(makeResponse({ ...STATS_BODY, kpi: { nb_obs: 999 } }))

    const { result, rerender } = renderHook(
      ({ endpoint }: { endpoint: string }) =>
        useFicheStatsRefetch({ endpointStats: endpoint, filters: moisFilter, lieu: null, enabled: true }),
      { initialProps: { endpoint: '/api/taxons/classe/1/stats' } },
    )
    await act(async () => { vi.advanceTimersByTime(300) })
    rerender({ endpoint: '/api/taxons/classe/2/stats' })
    await act(async () => { vi.advanceTimersByTime(300) })
    rerender({ endpoint: '/api/taxons/classe/3/stats' })
    await act(async () => { vi.advanceTimersByTime(300) })
    await act(async () => { await Promise.resolve(); await Promise.resolve() })
    expect(result.current.stats).toEqual({ ...STATS_BODY, kpi: { nb_obs: 999 } })

    // A et B résolvent APRÈS → ne doivent pas écraser C.
    await act(async () => {
      resolveA!(makeResponse({ ...STATS_BODY, kpi: { nb_obs: 1 } }))
      resolveB!(makeResponse({ ...STATS_BODY, kpi: { nb_obs: 2 } }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current.stats).toEqual({ ...STATS_BODY, kpi: { nb_obs: 999 } })
  })
})

// ─── Sérialisation URL avec lieu (AC-7.5) ────────────────────────────────────

describe('useFicheStatsRefetch — URL sérialisée (AC-7.5)', () => {
  it('lieu résolu → ?lieu=&type_lieu= dans l\'URL', async () => {
    mockFetch.mockResolvedValue(makeResponse(STATS_BODY))
    renderHook(() =>
      useFicheStatsRefetch({
        endpointStats: '/api/taxons/classe/123/stats',
        filters: moisFilter,
        lieu: { type: 'epci', codes: ['200000172'] },
        enabled: true,
      }),
    )
    await act(async () => { vi.advanceTimersByTime(300); await Promise.resolve() })
    const url = mockFetch.mock.calls[0]?.[0] as string
    const parsed = new URLSearchParams(url.split('?')[1] ?? '')
    expect(parsed.get('mois')).toBe('5,6')
    expect(parsed.get('lieu')).toBe('200000172')
    expect(parsed.get('type_lieu')).toBe('epci')
  })

  it('story filtres-especes-8 : plusieurs lieux → CSV de codes + un type ; changer de lieux relance un seul fetch', async () => {
    mockFetch.mockResolvedValue(makeResponse(STATS_BODY))
    const { rerender } = renderHook(
      ({ codes }: { codes: string[] }) =>
        useFicheStatsRefetch({
          endpointStats: '/api/especes/123/stats',
          filters: moisFilter,
          lieu: { type: 'com', codes },
          enabled: true,
        }),
      { initialProps: { codes: ['80021', '80100'] } },
    )
    await act(async () => { vi.advanceTimersByTime(300); await Promise.resolve() })
    const parsed = new URLSearchParams((mockFetch.mock.calls[0]?.[0] as string).split('?')[1] ?? '')
    expect(parsed.get('lieu')).toBe('80021,80100')
    expect(parsed.get('type_lieu')).toBe('com')
    // Même valeur, nouvel objet : aucun fetch de plus ; nouveau code : un fetch.
    rerender({ codes: ['80021', '80100'] })
    await act(async () => { vi.advanceTimersByTime(300); await Promise.resolve() })
    expect(mockFetch).toHaveBeenCalledTimes(1)
    rerender({ codes: ['80021', '80100', '80001'] })
    await act(async () => { vi.advanceTimersByTime(300); await Promise.resolve() })
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it('endpointStatuts fourni → double fetch (stats + statuts) sous 1 déclenchement', async () => {
    mockFetch.mockResolvedValue(makeResponse(STATS_BODY))
    const { result } = renderHook(() =>
      useFicheStatsRefetch({
        endpointStats: '/api/taxons/classe/123/stats',
        endpointStatuts: '/api/taxons/classe/123/statuts',
        filters: moisFilter,
        lieu: null,
        enabled: true,
      }),
    )
    await act(async () => { vi.advanceTimersByTime(300); await Promise.resolve(); await Promise.resolve() })
    expect(mockFetch).toHaveBeenCalledTimes(2)
    const urls = mockFetch.mock.calls.map((c) => c[0] as string)
    expect(urls.some((u) => u.includes('/stats?'))).toBe(true)
    expect(urls.some((u) => u.includes('/statuts?'))).toBe(true)
    expect(result.current.statutsCube).toEqual(STATS_BODY) // mock renvoie le même body
  })
})

// ─── Dégradation gracieuse (AC-7.9) ──────────────────────────────────────────

describe('useFicheStatsRefetch — dégradation gracieuse (AC-7.9)', () => {
  it('HTTP error → stats null, pas de crash', async () => {
    mockFetch.mockResolvedValue(makeResponse({ error: 'boom' }, 500))
    const { result } = renderHook(() =>
      useFicheStatsRefetch({
        endpointStats: '/api/taxons/classe/123/stats',
        filters: moisFilter,
        lieu: null,
        enabled: true,
      }),
    )
    await act(async () => { vi.advanceTimersByTime(300); await Promise.resolve(); await Promise.resolve() })
    expect(result.current.stats).toBeNull()
    expect(result.current.isFetching).toBe(false)
  })
})
