// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-26-epaisseur-contours-accueil`, AC7 : la carte d'accueil trace le contour
 * des zones à l'épaisseur réglée par l'admin, et la sélection reste fixe.
 *
 * Carte factice des tuiles (`helpers/maplibreTuiles`) : on lit la spécification de chaque couche
 * posée et chaque `setPaintProperty`, c'est ce que MapLibre recevrait. Les couches sont celles de la
 * source vectorielle depuis le retrait du chemin GeoJSON (story `backlog-contours-7-retrait`).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'
import { carteTuiles } from './helpers/maplibreTuiles'
import { viderCacheTableContours } from '@/lib/data/tableContours'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))
vi.mock('maplibre-gl', () => import('./helpers/maplibreTuiles'))

let storeState: Record<string, unknown> = createMockStoreState()

vi.mock('@/store/useAppStore', () => {
  const hook = vi.fn((selector?: (s: unknown) => unknown) =>
    selector ? selector(storeState) : storeState,
  ) as unknown as { (s?: unknown): unknown; getState: () => unknown }
  hook.getState = () => storeState
  return { useAppStore: hook }
})

const TABLE = { v: '1-a', type: 'com', paliers: { min: 3, max: 12 }, emprise: null, zones: [{ id: 1, code: '80001', nom: 'Abbeville' }] }
const json = (corps: unknown) => new Response(JSON.stringify(corps), { status: 200, headers: { 'Content-Type': 'application/json' } })

const largeurDe = (id: string) => carteTuiles.carte?.getLayer(id)?.paint?.['line-width']
const peintures = () => carteTuiles.carte.appels('setPaintProperty').map(([, id, prop, valeur]) => [id, prop, valeur])

describe('Map : épaisseur des contours de l’accueil (AC7)', () => {
  beforeEach(() => {
    carteTuiles.reinitialiser()
    viderCacheTableContours()
    vi.stubGlobal('fetch', vi.fn(async () => json(TABLE)))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('création : `communes-line` au facteur du store, la sélection à sa valeur fixe', async () => {
    storeState = createMockStoreState({ activeTerritoireType: 'com', choroplethOutlineWidthFactor: 0.5 })
    const { default: Map } = await import('../Map')
    render(<Map versionTuiles="1-a" />)

    await waitFor(() => expect(largeurDe('communes-line')).toBeDefined())
    expect(largeurDe('communes-line')).toEqual(['interpolate', ['linear'], ['zoom'], 5, 0.5, 15, 1])
    expect(largeurDe('communes-line-selected')).toEqual(['interpolate', ['linear'], ['zoom'], 5, 2, 15, 4])
  })

  it('statu quo : au facteur 1, l’expression d’avant la story, choroplèthe éteint', async () => {
    storeState = createMockStoreState({ activeTerritoireType: 'com', choroplethEnabled: false })
    const { default: Map } = await import('../Map')
    render(<Map versionTuiles="1-a" />)

    await waitFor(() => expect(largeurDe('communes-line')).toBeDefined())
    expect(largeurDe('communes-line')).toEqual(['interpolate', ['linear'], ['zoom'], 5, 1, 15, 2])
  })

  it('changement de cran : `setPaintProperty` sur `communes-line`, sans reconstruire la couche', async () => {
    storeState = createMockStoreState({ activeTerritoireType: 'com', choroplethOutlineWidthFactor: 1 })
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map versionTuiles="1-a" />)
    await waitFor(() => expect(largeurDe('communes-line')).toBeDefined())
    const nbCouches = carteTuiles.carte.layers.length

    storeState = { ...storeState, choroplethOutlineWidthFactor: 1.5 }
    rerender(<Map versionTuiles="1-a" />)

    await waitFor(() =>
      expect(peintures()).toContainEqual(['communes-line', 'line-width', ['interpolate', ['linear'], ['zoom'], 5, 1.5, 15, 3]]),
    )
    expect(carteTuiles.carte.layers.length).toBe(nbCouches)
    // La sélection n'est jamais repeinte en épaisseur.
    expect(peintures().some(([id, prop]) => id === 'communes-line-selected' && prop === 'line-width')).toBe(false)
  })
})
