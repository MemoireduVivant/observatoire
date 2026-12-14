// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { usePrefersReducedMotion } from '../usePrefersReducedMotion'

// Mock matchMedia — pattern aligné sur src/hooks/__tests__/useIsMobile.test.ts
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

describe('usePrefersReducedMotion', () => {
  it('retourne false par défaut (SSR-safe)', () => {
    const { result } = renderHook(() => usePrefersReducedMotion())
    expect(result.current).toBe(false)
  })

  it('retourne true quand matchMedia matches est true', () => {
    matchMediaMatches.set('(prefers-reduced-motion: reduce)', true)
    const { result } = renderHook(() => usePrefersReducedMotion())
    expect(result.current).toBe(true)
  })

  it('réagit aux changements (utilisateur active/désactive en cours de session)', () => {
    const { result } = renderHook(() => usePrefersReducedMotion())
    expect(result.current).toBe(false)

    act(() => {
      fireMediaChange('(prefers-reduced-motion: reduce)', true)
    })
    expect(result.current).toBe(true)

    act(() => {
      fireMediaChange('(prefers-reduced-motion: reduce)', false)
    })
    expect(result.current).toBe(false)
  })

  it('cleanup du listener au unmount', () => {
    const { unmount } = renderHook(() => usePrefersReducedMotion())

    const listeners = matchMediaListeners.get('(prefers-reduced-motion: reduce)')
    expect(listeners?.size).toBe(1)

    unmount()

    expect(listeners?.size).toBe(0)
  })

  it('retourne false si matchMedia n\'est pas disponible (SSR)', () => {
    const originalMatchMedia = window.matchMedia
    // @ts-expect-error - testing SSR scenario
    delete window.matchMedia

    const { result } = renderHook(() => usePrefersReducedMotion())
    expect(result.current).toBe(false)

    window.matchMedia = originalMatchMedia
  })
})
