// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-1.4 (AC6) — le montage UNIQUE de la carte MapLibre survit à l'alignement du
 * seuil sur `lg:` (1024px).
 *
 * ⚠️ Mode d'échec que ce fichier existe pour attraper, et il est MUET : donner un défaut
 * tranché à `useGabarit`/`useMediaQuery` (par ex. `false` au lieu de `null`) monte la
 * variante étroite au premier rendu, puis REMONTE la variante large après hydratation sur
 * tout desktop — deux instances MapLibre au lieu d'une (parse + rendu WebGL du GeoJSON
 * overview payés deux fois). C'est la régression corrigée par `backlog-perf-accueil-payload`
 * (F5). Rien ne casse : la page s'affiche, les tests de rendu restent verts.
 *
 * ⛔ On assert donc un COMPTE de montages, jamais une présence : jsdom monte les DEUX
 * blocs de layout (`hidden lg:flex` et `flex lg:hidden`) puisqu'il n'applique aucune media
 * query — c'est la doctrine de comptage d'`EspecesPageClient.test.tsx`.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup, act } from '@testing-library/react'
import type { AdminConfig } from '@/lib/adminConfig'
import { WIDE_LAYOUT_QUERY } from '@/lib/responsive/breakpoints'

vi.mock('@/components/Map', () => ({ default: () => <div data-testid="mock-map" /> }))
vi.mock('@/components/Sidebar', () => ({ default: () => <div data-testid="mock-sidebar" /> }))
vi.mock('@/components/StatsPanel', () => ({ default: () => <div data-testid="mock-stats" /> }))
vi.mock('@/components/ToggleSwitch', () => ({ default: () => null }))
vi.mock('@/lib/data/home', () => ({
  loadGlobalStats: vi.fn(() => Promise.resolve({ totalObs: 0, totalEsp: 0 })),
}))

const mockState = {
  communeData: null,
  selectedCommune: null,
  setSelectedCommune: vi.fn(),
  showCommunes: false,
  setShowCommunes: vi.fn(),
  show3D: false,
  setShow3D: vi.fn(),
  mapStyle: 'streets',
  setMapStyle: vi.fn(),
  clickToNavigateMode: false,
  setClickToNavigateMode: vi.fn(),
  activeTerritoireType: 'com' as const,
  initPublicConfig: vi.fn(),
  // Story A3 (AC11) — setter de la mention de source des contours.
  setAttributionGeo: vi.fn(),
  adminBasemapsConfig: null,
}

vi.mock('@/store/useAppStore', () => ({
  useAppStore: <T,>(selector?: (s: typeof mockState) => T) =>
    selector ? selector(mockState) : mockState,
}))

import HomePageClient from '../HomePageClient'

const baseProps = {
  basemapsConfig: { predefined: ['streets'], custom: [], labels: {} } as unknown as AdminConfig['basemaps'],
  featuresConfig: {} as AdminConfig['features'],
  typesTerritoire: [],
  editorialConfig: {} as AdminConfig['editorial'],
  seoConfig: { title: 'obs', subtitle: 'obs' } as AdminConfig['seo'],
}

/** `matchMedia` déterministe : seul `WIDE_LAYOUT_QUERY` peut valoir `true`. */
function stubMatchMedia(large: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: query === WIDE_LAYOUT_QUERY ? large : false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
  })) as unknown as typeof window.matchMedia
}

const matchMediaOriginal = window.matchMedia

beforeEach(() => {
  try { sessionStorage.clear() } catch { /* ignore */ }
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
  window.matchMedia = matchMediaOriginal
})

describe('HomePageClient — montage unique de la carte (28-1.4 / AC6)', () => {
  it('ne monte AUCUNE carte tant que le média est indéterminé (SSR / avant hydratation)', () => {
    // @ts-expect-error - simulation d'un environnement sans matchMedia
    delete window.matchMedia
    render(<HomePageClient {...baseProps} />)
    expect(screen.queryAllByTestId('mock-map')).toHaveLength(0)
  })

  it("monte la carte UNE seule fois sur le gabarit large (≥ 1024px)", () => {
    stubMatchMedia(true)
    render(<HomePageClient {...baseProps} />)
    // Assertion-témoin de l'absence ci-dessus (rétro Epic 25, B2) : la carte EXISTE ici,
    // dans les mêmes conditions de rendu. Sans elle, « 0 carte » ne prouverait rien.
    expect(screen.queryAllByTestId('mock-map')).toHaveLength(1)
  })

  it("monte la carte UNE seule fois sous 1024px (variante étroite)", () => {
    stubMatchMedia(false)
    render(<HomePageClient {...baseProps} />)
    expect(screen.queryAllByTestId('mock-map')).toHaveLength(1)
  })

  it("interroge bien le seuil du module, pas un littéral local", async () => {
    const spy = vi.fn((query: string) => ({
      matches: false, media: query,
      addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
      onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
    }))
    window.matchMedia = spy as unknown as typeof window.matchMedia
    await act(async () => { render(<HomePageClient {...baseProps} />) })
    expect(spy.mock.calls.map(c => c[0])).toContain('(min-width: 1024px)')
    expect(spy.mock.calls.map(c => c[0])).not.toContain('(min-width: 1280px)')
  })
})
