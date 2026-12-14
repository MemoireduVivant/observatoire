// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les bâtiments 3D survivent à un changement de fond (story
 * `backlog-fonds-libres-10-ecran-admin-familles`, AC5 ; différé
 * BATIMENTS-3D-PERDUS-AU-CHANGEMENT-DE-FOND, relevé le 2026-10-13 : case cochée, Positron puis
 * Liberty, aucune couche `building-3d` après le changement).
 *
 * `setStyle` détruit toutes les couches ; la ré-hydratation du `once('styledata')` remettait les
 * territoires et le relief, jamais les bâtiments. Banc repris de `Map.reliefSource.test.tsx`, plus
 * un `getStyle` qui expose une couche `source-layer: 'building'` (schéma OpenMapTiles).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))

vi.mock('@/config/maptiler', () => ({ MAPTILER_CONFIG: { apiKey: '' } }))

const couches = new Set<string>()
let nbSetStyle = 0
/** Le style courant porte-t-il une couche `building` ? Faux : un fond IGN ou raster. */
let styleAvecBatiments = true

vi.mock('maplibre-gl', () => {
  class MockMap {
    on(event: string, a: unknown, b?: unknown) {
      const handler = (typeof a === 'function' ? a : b) as (() => void) | undefined
      if (handler && event === 'load') setTimeout(() => handler(), 0)
      return this
    }
    once(_event: string, handler: () => void) {
      if (handler) setTimeout(() => handler(), 0)
      return this
    }
    off() { return this }
    getContainer() { return document.createElement('div') }
    addControl() { return this }
    addSource() { return this }
    getSource() { return undefined }
    removeSource() { return this }
    addLayer(l: { id: string }) {
      if (couches.has(l.id)) throw new Error(`couche ${l.id} déjà présente`)
      couches.add(l.id)
      return this
    }
    getLayer(id: string) { return couches.has(id) ? { id } : undefined }
    removeLayer(id: string) { couches.delete(id); return this }
    getStyle() {
      return { layers: styleAvecBatiments ? [{ id: 'building', source: 'openmaptiles', 'source-layer': 'building' }] : [] }
    }
    setLayoutProperty() { /* noop */ }
    setPaintProperty() { /* noop */ }
    setFilter() { /* noop */ }
    setStyle() { couches.clear(); nbSetStyle++ }
    isStyleLoaded() { return true }
    getZoom() { return 5 }
    getBounds() {
      return { getWest: () => 1, getSouth: () => 2, getEast: () => 3, getNorth: () => 4 }
    }
    getCanvas() { return { style: {} } }
    getTerrain() { return null }
    setTerrain() { /* noop */ }
    getPitch() { return 0 }
    easeTo() { /* noop */ }
    jumpTo() { /* noop */ }
    fitBounds() { /* noop */ }
    remove() { /* noop */ }
  }
  const stub = class { }
  return {
    default: { Map: MockMap, AttributionControl: stub, NavigationControl: stub, Marker: stub },
    Map: MockMap,
    AttributionControl: stub,
    NavigationControl: stub,
    Marker: stub,
    setWorkerUrl: () => {},
  }
})


const storeState = createMockStoreState({ show3D: false, mapStyle: 'positron' })

vi.mock('@/store/useAppStore', () => {
  const hook = vi.fn((selector?: (s: unknown) => unknown) =>
    selector ? selector(storeState) : storeState
  ) as unknown as { (s?: unknown): unknown; getState: () => unknown }
  hook.getState = () => storeState
  return { useAppStore: hook }
})

describe('Map : les bâtiments 3D suivent un changement de fond', () => {
  beforeEach(() => {
    couches.clear()
    styleAvecBatiments = true
    storeState.show3D = false
    storeState.mapStyle = 'positron'
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('case cochée, Positron puis Liberty : la couche `building-3d` est remise', async () => {
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)
    storeState.show3D = true
    rerender(<Map />)
    await waitFor(() => expect(couches.has('building-3d')).toBe(true))
    const swapsAvant = nbSetStyle

    storeState.mapStyle = 'liberty'
    rerender(<Map />)
    await waitFor(() => expect(nbSetStyle).toBe(swapsAvant + 1))
    await waitFor(() => expect(couches.has('building-3d')).toBe(true))
  })

  it('case décochée : rien n’est remis au changement de fond', async () => {
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)
    await new Promise((r) => setTimeout(r, 20))
    const swapsAvant = nbSetStyle

    storeState.mapStyle = 'liberty'
    rerender(<Map />)
    await waitFor(() => expect(nbSetStyle).toBe(swapsAvant + 1))
    await new Promise((r) => setTimeout(r, 150))
    expect(couches.has('building-3d')).toBe(false)
  })

  it('vers un fond sans couche `building` : rien n’est posé, sans erreur', async () => {
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)
    storeState.show3D = true
    rerender(<Map />)
    await waitFor(() => expect(couches.has('building-3d')).toBe(true))
    const swapsAvant = nbSetStyle

    styleAvecBatiments = false
    storeState.mapStyle = 'ign'
    rerender(<Map />)
    await waitFor(() => expect(nbSetStyle).toBe(swapsAvant + 1))
    await new Promise((r) => setTimeout(r, 150))
    expect(couches.has('building-3d')).toBe(false)
  })
})
