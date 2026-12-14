// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useIsMobile } from '../useIsMobile'

// Mock matchMedia
let matchMediaListeners: Map<string, Set<(e: MediaQueryListEvent) => void>>
let matchMediaMatches: Map<string, boolean>

function createMockMatchMedia() {
  matchMediaListeners = new Map()
  matchMediaMatches = new Map()

  return vi.fn((query: string) => {
    if (!matchMediaListeners.has(query)) {
      matchMediaListeners.set(query, new Set())
    }
    if (!matchMediaMatches.has(query)) {
      matchMediaMatches.set(query, false)
    }

    return {
      matches: matchMediaMatches.get(query)!,
      media: query,
      addEventListener: vi.fn((event: string, handler: (e: MediaQueryListEvent) => void) => {
        if (event === 'change') {
          matchMediaListeners.get(query)!.add(handler)
        }
      }),
      removeEventListener: vi.fn((event: string, handler: (e: MediaQueryListEvent) => void) => {
        if (event === 'change') {
          matchMediaListeners.get(query)!.delete(handler)
        }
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
  const listeners = matchMediaListeners.get(query)
  if (listeners) {
    listeners.forEach(handler => {
      handler({ matches, media: query } as MediaQueryListEvent)
    })
  }
}

beforeEach(() => {
  window.matchMedia = createMockMatchMedia()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useIsMobile', () => {
  it('retourne false par defaut (SSR-safe)', () => {
    // matchMedia retourne matches: false
    const { result } = renderHook(() => useIsMobile())
    expect(result.current).toBe(false)
  })

  it('retourne true quand matchMedia matches est true', () => {
    matchMediaMatches.set('(max-width: 639px)', true)
    const { result } = renderHook(() => useIsMobile())
    expect(result.current).toBe(true)
  })

  it('toggle quand le listener change fire', () => {
    const { result } = renderHook(() => useIsMobile())

    expect(result.current).toBe(false)

    act(() => {
      fireMediaChange('(max-width: 639px)', true)
    })

    expect(result.current).toBe(true)

    act(() => {
      fireMediaChange('(max-width: 639px)', false)
    })

    expect(result.current).toBe(false)
  })

  it('cleanup du listener au unmount', () => {
    const { unmount } = renderHook(() => useIsMobile())

    const listeners = matchMediaListeners.get('(max-width: 639px)')
    expect(listeners?.size).toBe(1)

    unmount()

    expect(listeners?.size).toBe(0)
  })

  it('retourne false si matchMedia n\'est pas disponible (SSR)', () => {
    // Simuler un environnement SSR sans matchMedia
    const originalMatchMedia = window.matchMedia
    // @ts-expect-error - testing SSR scenario
    delete window.matchMedia

    const { result } = renderHook(() => useIsMobile())
    expect(result.current).toBe(false)

    window.matchMedia = originalMatchMedia
  })
})
