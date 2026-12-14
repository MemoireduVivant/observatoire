// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useGabarit } from '../useGabarit'
import { useMediaQuery } from '../useMediaQuery'
import { MOBILE_QUERY, WIDE_LAYOUT_QUERY, PETIT_MAX, LARGE_MIN } from '@/lib/responsive/breakpoints'

/**
 * Story 28-1.4 (AC2, AC4) — le hook de gabarit est TRI-ÉTAT.
 *
 * ⚠️ Mode d'échec que ce fichier existe pour attraper : écrire `useGabarit(): Gabarit`
 * avec un défaut `'moyen'` (ou `'petit'`) compile, passe un test de valeur, et fait
 * **remonter MapLibre une seconde fois** sur tout desktop après hydratation — la
 * régression corrigée par `backlog-perf-accueil-payload` F5, dont la trace vit dans la
 * docstring de `useMediaQuery.ts`. Le `null` n'est pas une commodité : c'est le contrat.
 *
 * Le mock `matchMedia` est repris de `useIsMobile.test.ts` (Map de listeners par query,
 * pour pouvoir compter les écouteurs des DEUX médias séparément).
 */

// `useMediaQuery` est mocké en délégant à l'implémentation réelle par défaut : les cas
// d'intégration ci-dessous testent la vraie composition, et seuls les cas « tri-état »
// forcent une valeur indéterminée (impossible à observer autrement, les effets étant
// exécutés synchroniquement par `renderHook`).
vi.mock('../useMediaQuery', async importOriginal => {
  const actual = await importOriginal<typeof import('../useMediaQuery')>()
  return { useMediaQuery: vi.fn(actual.useMediaQuery) }
})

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

/** Positionne les deux médias comme le ferait un viewport de `largeur` px. */
function viewport(largeur: number) {
  matchMediaMatches.set(MOBILE_QUERY, largeur <= PETIT_MAX)
  matchMediaMatches.set(WIDE_LAYOUT_QUERY, largeur >= LARGE_MIN)
}

function fireMediaChange(query: string, matches: boolean) {
  matchMediaMatches.set(query, matches)
  matchMediaListeners.get(query)?.forEach(handler => {
    handler({ matches, media: query } as MediaQueryListEvent)
  })
}

beforeEach(async () => {
  window.matchMedia = createMockMatchMedia()
  const actual = await vi.importActual<typeof import('../useMediaQuery')>('../useMediaQuery')
  vi.mocked(useMediaQuery).mockImplementation(actual.useMediaQuery)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('breakpoints — valeur des deux seuils', () => {
  // ⚠️ AC4 : sans ces deux asserts, la story remplacerait une constante PROUVÉE
  // (le littéral cité par `useIsMobile.test.ts`) par une constante libre.
  it('MOBILE_QUERY vaut exactement (max-width: 639px)', () => {
    expect(PETIT_MAX).toBe(639)
    expect(MOBILE_QUERY).toBe('(max-width: 639px)')
  })

  it('WIDE_LAYOUT_QUERY vaut exactement (min-width: 1024px)', () => {
    expect(LARGE_MIN).toBe(1024)
    expect(WIDE_LAYOUT_QUERY).toBe('(min-width: 1024px)')
  })
})

describe('useGabarit — les trois gabarits', () => {
  it("rend 'petit' à 639 px (dernier pixel du petit gabarit)", () => {
    viewport(639)
    const { result } = renderHook(() => useGabarit())
    expect(result.current).toBe('petit')
  })

  it("rend 'moyen' à 640 px (premier pixel du gabarit moyen)", () => {
    viewport(640)
    const { result } = renderHook(() => useGabarit())
    expect(result.current).toBe('moyen')
  })

  it("rend 'moyen' à 1023 px (dernier pixel du gabarit moyen)", () => {
    viewport(1023)
    const { result } = renderHook(() => useGabarit())
    expect(result.current).toBe('moyen')
  })

  it("rend 'large' à 1024 px (premier pixel du gabarit large)", () => {
    viewport(1024)
    const { result } = renderHook(() => useGabarit())
    expect(result.current).toBe('large')
  })

  it('suit un franchissement de seuil en direct', () => {
    viewport(1024)
    const { result } = renderHook(() => useGabarit())
    expect(result.current).toBe('large')

    act(() => {
      fireMediaChange(WIDE_LAYOUT_QUERY, false)
    })
    expect(result.current).toBe('moyen')

    act(() => {
      fireMediaChange(MOBILE_QUERY, true)
    })
    expect(result.current).toBe('petit')
  })
})

describe('useGabarit — tri-état (contrat de montage)', () => {
  it('rend null tant que le média « petit » est indéterminé', () => {
    vi.mocked(useMediaQuery).mockImplementation(q => (q === MOBILE_QUERY ? null : false))
    const { result } = renderHook(() => useGabarit())
    expect(result.current).toBeNull()
  })

  it('rend null tant que le média « large » est indéterminé', () => {
    // ⚠️ Cas mordant : `petit` est déjà tranché à `false`. Un hook qui écrirait
    // `petit ? 'petit' : large ? 'large' : 'moyen'` sans garde rendrait 'moyen' ici,
    // c'est-à-dire trancherait le layout avant de savoir.
    vi.mocked(useMediaQuery).mockImplementation(q => (q === WIDE_LAYOUT_QUERY ? null : false))
    const { result } = renderHook(() => useGabarit())
    expect(result.current).toBeNull()
  })

  it("rend null quand matchMedia n'existe pas (SSR)", () => {
    const original = window.matchMedia
    // @ts-expect-error - simulation d'un environnement sans matchMedia
    delete window.matchMedia

    const { result } = renderHook(() => useGabarit())
    expect(result.current).toBeNull()

    window.matchMedia = original
  })
})

describe('useGabarit — nettoyage', () => {
  it('retire les écouteurs des DEUX médias au démontage', () => {
    viewport(1024)
    const { unmount } = renderHook(() => useGabarit())

    // Assertion-témoin (rétro Epic 25, B2) : prouver la présence avant l'absence.
    expect(matchMediaListeners.get(MOBILE_QUERY)?.size).toBe(1)
    expect(matchMediaListeners.get(WIDE_LAYOUT_QUERY)?.size).toBe(1)

    unmount()

    expect(matchMediaListeners.get(MOBILE_QUERY)?.size).toBe(0)
    expect(matchMediaListeners.get(WIDE_LAYOUT_QUERY)?.size).toBe(0)
  })
})
