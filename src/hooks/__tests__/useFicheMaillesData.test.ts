// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story 17-6 — hook `useFicheMaillesData`.
 *
 * Vérifie : debounce 300 ms (fake timers, N changements → 1 fetch) ; abort A/B→C
 * (seul C résout) ; URL sérialisée correcte ; dégradation gracieuse (42P01 /
 * features=[] / payload invalide) ; enabled=false → aucun fetch.
 *
 * AC-CARTE.1/2/7/8.
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useFicheMaillesData } from '../useFicheMaillesData'
import type { FicheFilterState } from '@/lib/fiches/types'

// Fetch global mocké
const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

const emptyFilters: FicheFilterState = { temporal: null, geographic: null }
const moisFilter: FicheFilterState = { temporal: [5, 6], geographic: null }

function makeGeojson(nb = 2) {
  return {
    type: 'FeatureCollection' as const,
    features: Array.from({ length: nb }, (_, i) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [2.5 + i, 49.8] },
      properties: { id: i },
    })),
  }
}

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

// ─── Debounce ────────────────────────────────────────────────────────────────

describe('useFicheMaillesData — debounce 300 ms', () => {
  it('AC-CARTE.1 : N changements rapides → 1 seul fetch après 300 ms', async () => {
    mockFetch.mockResolvedValue(makeResponse(makeGeojson()))

    const { rerender } = renderHook(
      ({ filters }: { filters: FicheFilterState }) =>
        useFicheMaillesData({ endpoint: '/api/especes/123/mailles', filters }),
      { initialProps: { filters: emptyFilters } },
    )

    // Changements rapides
    rerender({ filters: { temporal: [3], geographic: null } })
    rerender({ filters: { temporal: [3, 4], geographic: null } })
    rerender({ filters: moisFilter })

    // Avant 300 ms : aucun fetch
    expect(mockFetch).not.toHaveBeenCalled()

    // Après 300 ms : 1 seul fetch (le dernier état)
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })

    expect(mockFetch).toHaveBeenCalledTimes(1)
    const url = mockFetch.mock.calls[0]?.[0] as string
    const parsed = new URLSearchParams(url.split('?')[1] ?? '')
    expect(parsed.get('mois')).toBe('5,6')
  })

  it('premier montage + enabled=true → fetch après 300 ms', async () => {
    mockFetch.mockResolvedValue(makeResponse(makeGeojson()))

    renderHook(() =>
      useFicheMaillesData({ endpoint: '/api/especes/123/mailles', filters: emptyFilters }),
    )

    expect(mockFetch).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })

    expect(mockFetch).toHaveBeenCalledTimes(1)
  })
})

// ─── AbortController ─────────────────────────────────────────────────────────

describe('useFicheMaillesData — abort (AC-CARTE.2)', () => {
  it('séquence A→B→C : seul C résout (A et B abortés)', async () => {
    let resolveA: (v: Response) => void
    let resolveB: (v: Response) => void
    const promiseA = new Promise<Response>((res) => { resolveA = res })
    const promiseB = new Promise<Response>((res) => { resolveB = res })
    const geojsonC = makeGeojson(3)

    mockFetch
      .mockReturnValueOnce(promiseA)
      .mockReturnValueOnce(promiseB)
      .mockResolvedValue(makeResponse(geojsonC))

    const { result, rerender } = renderHook(
      ({ endpoint }: { endpoint: string }) =>
        useFicheMaillesData({ endpoint, filters: emptyFilters }),
      { initialProps: { endpoint: '/api/especes/123/mailles' } },
    )

    // Déclenchement A
    await act(async () => { vi.advanceTimersByTime(300) })
    expect(mockFetch).toHaveBeenCalledTimes(1)

    // Déclenchement B (avant que A résolve)
    rerender({ endpoint: '/api/especes/456/mailles' })
    await act(async () => { vi.advanceTimersByTime(300) })
    expect(mockFetch).toHaveBeenCalledTimes(2)

    // Déclenchement C
    rerender({ endpoint: '/api/especes/789/mailles' })
    await act(async () => { vi.advanceTimersByTime(300) })
    expect(mockFetch).toHaveBeenCalledTimes(3)

    // C résout
    await act(async () => { await Promise.resolve() })
    expect(result.current.geojson?.features).toHaveLength(3)

    // A et B résolvent APRÈS → ne doivent pas écraser le résultat de C
    await act(async () => {
      resolveA!(makeResponse(makeGeojson(99)))
      resolveB!(makeResponse(makeGeojson(99)))
      await Promise.resolve()
      await Promise.resolve()
    })
    // Résultat de C toujours présent
    expect(result.current.geojson?.features).toHaveLength(3)
  })
})

// ─── Sérialisation URL ───────────────────────────────────────────────────────

describe('useFicheMaillesData — URL sérialisée', () => {
  it('filtre vide → URL nue (AC-CARTE.10, non-régression)', async () => {
    mockFetch.mockResolvedValue(makeResponse(makeGeojson()))

    renderHook(() =>
      useFicheMaillesData({ endpoint: '/api/especes/123/mailles', filters: emptyFilters }),
    )

    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })

    expect(mockFetch.mock.calls[0]?.[0]).toBe('/api/especes/123/mailles')
  })

  it('mois filter → ?mois= dans l\'URL', async () => {
    mockFetch.mockResolvedValue(makeResponse(makeGeojson()))

    renderHook(() =>
      useFicheMaillesData({ endpoint: '/api/especes/123/mailles', filters: moisFilter }),
    )

    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })

    const url = mockFetch.mock.calls[0]?.[0] as string
    const parsed = new URLSearchParams(url.split('?')[1] ?? '')
    expect(parsed.get('mois')).toBe('5,6')
  })

  it('filtre complet → tous les params dans l\'URL', async () => {
    mockFetch.mockResolvedValue(makeResponse(makeGeojson()))
    const fullFilter: FicheFilterState = {
      temporal: [3],
      geographic: null,
      annee: { min: 2018, max: 2022 },
      selectedAnnees: [2019, 2021],
    }

    renderHook(() =>
      useFicheMaillesData({ endpoint: '/api/especes/123/mailles', filters: fullFilter }),
    )

    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })

    const url = mockFetch.mock.calls[0]?.[0] as string
    const parsed = new URLSearchParams(url.split('?')[1] ?? '')
    expect(parsed.get('mois')).toBe('3')
    expect(parsed.get('annee_min')).toBe('2018')
    expect(parsed.get('annee_max')).toBe('2022')
    expect(parsed.get('annees')).toBe('2019,2021')
  })
})

// ─── Dégradation gracieuse ───────────────────────────────────────────────────

describe('useFicheMaillesData — dégradation gracieuse (AC-CARTE.8)', () => {
  it('payload invalide (pas de features) → geojson vide, pas de crash', async () => {
    mockFetch.mockResolvedValue(makeResponse({ type: 'FeatureCollection' /* pas de features */ }))

    const { result } = renderHook(() =>
      useFicheMaillesData({ endpoint: '/api/especes/123/mailles', filters: emptyFilters }),
    )

    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })

    expect(result.current.geojson?.features).toEqual([])
    expect(result.current.isFetching).toBe(false)
  })

  it('erreur réseau → geojson vide propre, pas de crash', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockFetch.mockRejectedValue(new Error('Network error'))

    const { result } = renderHook(() =>
      useFicheMaillesData({ endpoint: '/api/especes/123/mailles', filters: emptyFilters }),
    )

    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })

    expect(result.current.geojson?.features).toEqual([])
    expect(result.current.isFetching).toBe(false)
    consoleError.mockRestore()
  })

  it('enabled=false → aucun fetch', async () => {
    renderHook(() =>
      useFicheMaillesData({ endpoint: '/api/especes/123/mailles', filters: emptyFilters, enabled: false }),
    )

    await act(async () => {
      vi.advanceTimersByTime(500)
      await Promise.resolve()
    })

    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('truncated=true dans meta → truncated exposé', async () => {
    const payload = {
      type: 'FeatureCollection',
      features: makeGeojson().features,
      meta: { truncated: true, returned: 25000, limit: 25000 },
    }
    mockFetch.mockResolvedValue(makeResponse(payload))

    const { result } = renderHook(() =>
      useFicheMaillesData({ endpoint: '/api/especes/123/points', filters: emptyFilters }),
    )

    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })

    expect(result.current.truncated).toBe(true)
  })
})
