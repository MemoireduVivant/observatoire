// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useMediaQuery } from '../useMediaQuery'

// Mock matchMedia (même pattern que useIsMobile.test.ts)
let matchMediaListeners: Map<string, Set<(e: MediaQueryListEvent) => void>>
let matchMediaMatches: Map<string, boolean>

function createMockMatchMedia() {
  matchMediaListeners = new Map()
  matchMediaMatches = new Map()

  return vi.fn((query: string) => {
    if (!matchMediaListeners.has(query)) matchMediaListeners.set(query, new Set())
    if (!matchMediaMatches.has(query)) matchMediaMatches.set(query, false)

    return {
      matches: matchMediaMatches.get(query)!,
      media: query,
      addEventListener: vi.fn((event: string, handler: (e: MediaQueryListEvent) => void) => {
        if (event === 'change') matchMediaListeners.get(query)!.add(handler)
      }),
      removeEventListener: vi.fn((event: string, handler: (e: MediaQueryListEvent) => void) => {
        if (event === 'change') matchMediaListeners.get(query)!.delete(handler)
      }),
      dispatchEvent: vi.fn(),
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
    } as unknown as MediaQueryList
  })
}

function fireMediaChange(query: string, matches: boolean) {
  matchMediaMatches.set(query, matches)
  matchMediaListeners.get(query)?.forEach(handler => {
    handler({ matches, media: query } as MediaQueryListEvent)
  })
}

const WIDE = '(min-width: 1280px)'

beforeEach(() => {
  window.matchMedia = createMockMatchMedia()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useMediaQuery', () => {
  it('résout false quand le média ne correspond pas (jamais bloqué sur null après effet)', () => {
    const { result } = renderHook(() => useMediaQuery(WIDE))
    // L'effet a couru → valeur déterminée
    expect(result.current).toBe(false)
  })

  it('résout true quand matchMedia matches est true', () => {
    matchMediaMatches.set(WIDE, true)
    const { result } = renderHook(() => useMediaQuery(WIDE))
    expect(result.current).toBe(true)
  })

  it('toggle quand le listener change fire', () => {
    const { result } = renderHook(() => useMediaQuery(WIDE))
    expect(result.current).toBe(false)

    act(() => { fireMediaChange(WIDE, true) })
    expect(result.current).toBe(true)

    act(() => { fireMediaChange(WIDE, false) })
    expect(result.current).toBe(false)
  })

  it('cleanup du listener au unmount', () => {
    const { unmount } = renderHook(() => useMediaQuery(WIDE))
    expect(matchMediaListeners.get(WIDE)?.size).toBe(1)
    unmount()
    expect(matchMediaListeners.get(WIDE)?.size).toBe(0)
  })

  it('reste null si matchMedia n\'est pas disponible (SSR) — l\'appelant diffère le montage', () => {
    const original = window.matchMedia
    // @ts-expect-error - simulation environnement SSR
    delete window.matchMedia

    const { result } = renderHook(() => useMediaQuery(WIDE))
    expect(result.current).toBeNull()

    window.matchMedia = original
  })
})
