// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La source d'altitude posée par la carte, et son remplacement (story
 * `backlog-fonds-libres-8-relief-sans-cle`, AC4, AC5).
 *
 * La config tenant arrive APRÈS le chargement de la carte : le relief peut être posé sur le
 * défaut d'usine (MapTiler, la clé étant posée), puis le choix de l'admin (Mapterhorn) arrive.
 * L'ancienne source doit être démontée dans l'ordre (ombrage, terrain, source) avant la pose de
 * la nouvelle : un `addSource` sur un id existant jette.
 *
 * Pas de WebGL en jsdom : on vérifie les déclarations passées à MapLibre, pas le drapage.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'
import {
  ESTOMPAGE_LAYER_ID,
  ESTOMPAGE_OPACITE,
  ESTOMPAGE_SOURCE_ID,
  HILLSHADE_LAYER_ID,
  TERRAIN_SOURCE_ID,
} from '@/lib/terrainSource'
import type { ResolvedLayersConfig } from '@/lib/layersConfig'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))

const maptiler = vi.hoisted(() => ({ apiKey: 'test-key' }))
vi.mock('@/config/maptiler', () => ({ MAPTILER_CONFIG: maptiler }))

/** Journal des gestes de la fausse carte sur le relief, dans l'ordre. */
const journal: string[] = []
const sources = new Map<string, Record<string, unknown>>()
const couches = new Set<string>()
/** Déclarations des couches posées, par id. */
const specsCouches = new Map<string, Record<string, unknown>>()
let terrain: unknown = null
let nbSetStyle = 0
/** Tous les appels à `setTerrain` avec une source (un `setTerrain(null)` n'en est pas un). */
const terrainsPoses: unknown[] = []

vi.mock('maplibre-gl', () => {
  class MockMap {
    on(event: string, a: unknown, b?: unknown) {
      const handler = (typeof a === 'function' ? a : b) as (() => void) | undefined
      if (handler && event === 'load') setTimeout(() => handler(), 0)
      return this
    }
    // `styledata` aussi : c'est lui qui abaisse le drapeau de changement de style (`swapStyleRef`),
    // sans quoi `applyTerrain` ne pose jamais rien.
    once(_event: string, handler: () => void) {
      if (handler) setTimeout(() => handler(), 0)
      return this
    }
    off() { return this }
    getContainer() { return document.createElement('div') }
    addControl() { return this }
    addSource(id: string, spec: Record<string, unknown>) {
      if (sources.has(id)) throw new Error(`source ${id} déjà présente`)
      sources.set(id, spec)
      if (id === 'terrain-dem') journal.push(`addSource:${String(spec.url)}`)
      if (id === 'relief-estompage') journal.push('addSource:estompage')
      return this
    }
    getSource(id: string) { return sources.get(id) }
    removeSource(id: string) {
      if (id === 'terrain-dem') {
        if (couches.has('terrain-hillshade') || terrain) throw new Error('source encore référencée')
        journal.push('removeSource')
      }
      if (id === 'relief-estompage') {
        if (couches.has('relief-estompage')) throw new Error('source encore référencée')
        journal.push('removeSource:estompage')
      }
      sources.delete(id)
      return this
    }
    addLayer(l: { id: string } & Record<string, unknown>) { couches.add(l.id); specsCouches.set(l.id, l); return this }
    getLayer(id: string) { return couches.has(id) ? { id } : undefined }
    removeLayer(id: string) { couches.delete(id); return this }
    setLayoutProperty() { /* noop */ }
    setPaintProperty() { /* noop */ }
    setFilter() { /* noop */ }
    // `setStyle` détruit sources, couches et terrain, comme le vrai : c'est ce que la
    // ré-hydratation (`applyTerrain` dans le `once('styledata')`) doit réparer.
    setStyle() {
      sources.clear(); couches.clear(); terrain = null
      nbSetStyle++
    }
    isStyleLoaded() { return true }
    getZoom() { return 5 }
    getBounds() {
      return { getWest: () => 1, getSouth: () => 2, getEast: () => 3, getNorth: () => 4 }
    }
    getCanvas() { return { style: {} } }
    getTerrain() { return terrain }
    setTerrain(t: unknown) { terrain = t; if (t) terrainsPoses.push(t) }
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


const storeState = createMockStoreState({ terrain3d: false })

vi.mock('@/store/useAppStore', () => {
  const hook = vi.fn((selector?: (s: unknown) => unknown) =>
    selector ? selector(storeState) : storeState
  ) as unknown as { (s?: unknown): unknown; getState: () => unknown }
  hook.getState = () => storeState
  return { useAppStore: hook }
})

const layers = (relief: ResolvedLayersConfig['relief']): ResolvedLayersConfig => ({
  enabled: true,
  blocks: ['terrain3d'],
  defaults: { buildings3d: false, terrain3d: false },
  relief,
})

const URL_MAPTILER = 'https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=test-key'
const URL_MAPTERHORN = 'https://tiles.mapterhorn.com/tilejson.json'

describe('Map : la source d\'altitude suit le choix de l\'admin', () => {
  beforeEach(() => {
    journal.length = 0
    sources.clear()
    couches.clear()
    specsCouches.clear()
    terrain = null
    terrainsPoses.length = 0
    storeState.choroplethEnabled = false
    maptiler.apiKey = 'test-key'
    storeState.terrain3d = false
    storeState.layersConfig = null
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('AC5 : le choix de l\'admin arrive relief posé, l\'ancienne source est démontée puis la nouvelle posée', async () => {
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)

    // Défaut d'usine, clé posée : MapTiler.
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(journal).toEqual([`addSource:${URL_MAPTILER}`]))

    // La config tenant arrive : Mapterhorn.
    storeState.layersConfig = layers('mapterhorn')
    rerender(<Map />)
    await waitFor(() =>
      expect(journal).toEqual([`addSource:${URL_MAPTILER}`, 'removeSource', `addSource:${URL_MAPTERHORN}`]),
    )
    expect(sources.get(TERRAIN_SOURCE_ID)).toMatchObject({ type: 'raster-dem', encoding: 'terrarium', maxzoom: 17 })
    expect(couches.has(HILLSHADE_LAYER_ID)).toBe(true)
    expect(terrain).toMatchObject({ source: TERRAIN_SOURCE_ID })
  })

  it('AC4 : sans clé, `mapterhorn` pose la source terrarium, aucune requête MapTiler', async () => {
    maptiler.apiKey = ''
    storeState.layersConfig = layers('mapterhorn')
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(journal).toEqual([`addSource:${URL_MAPTERHORN}`]))
    const spec = sources.get(TERRAIN_SOURCE_ID)
    expect(spec).not.toHaveProperty('tileSize')
    expect(String(spec?.attribution)).toContain('© Mapterhorn')
  })

  it('`aucune` choisi relief posé : tout est démonté, rien n\'est reposé', async () => {
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(journal).toEqual([`addSource:${URL_MAPTILER}`]))

    storeState.layersConfig = layers('aucune')
    rerender(<Map />)
    await waitFor(() => expect(journal).toEqual([`addSource:${URL_MAPTILER}`, 'removeSource']))
    expect(sources.has(TERRAIN_SOURCE_ID)).toBe(false)
    expect(terrain).toBeNull()
  })

  it('même source re-servie (nouvel objet `layersConfig`) : aucun remplacement', async () => {
    storeState.layersConfig = layers('mapterhorn')
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(journal).toEqual([`addSource:${URL_MAPTERHORN}`]))

    storeState.layersConfig = layers('mapterhorn')
    rerender(<Map />)
    await new Promise((r) => setTimeout(r, 20))
    expect(journal).toEqual([`addSource:${URL_MAPTERHORN}`])
  })

  // ─── L'estompage IGN, un relief à plat (story backlog-fonds-libres-9-estompage-ign) ──────────

  it('AC4 : l\'estompage pose une source `raster` et une couche semi-transparente, sans terrain ni ombrage', async () => {
    maptiler.apiKey = ''
    storeState.layersConfig = layers('ign-estompage')
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(journal).toEqual(['addSource:estompage']))
    expect(sources.get(ESTOMPAGE_SOURCE_ID)).toMatchObject({ type: 'raster', tileSize: 256, maxzoom: 15 })
    expect(String(sources.get(ESTOMPAGE_SOURCE_ID)?.attribution)).toContain('© IGN, estompage')
    expect(specsCouches.get(ESTOMPAGE_LAYER_ID)).toMatchObject({
      type: 'raster',
      source: ESTOMPAGE_SOURCE_ID,
      paint: { 'raster-opacity': ESTOMPAGE_OPACITE },
    })
    expect(terrainsPoses).toEqual([])
    expect(couches.has(HILLSHADE_LAYER_ID)).toBe(false)
    expect(sources.has(TERRAIN_SOURCE_ID)).toBe(false)
  })

  it('AC5 : sous une analyse active, la couche d\'estompage n\'est jamais posée ; la source reste', async () => {
    storeState.layersConfig = layers('ign-estompage')
    storeState.choroplethEnabled = true
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(journal).toEqual(['addSource:estompage']))
    expect(couches.has(ESTOMPAGE_LAYER_ID)).toBe(false)

    // L'analyse s'arrête : l'estompage revient, sans re-poser la source.
    storeState.choroplethEnabled = false
    rerender(<Map />)
    await waitFor(() => expect(couches.has(ESTOMPAGE_LAYER_ID)).toBe(true))
    expect(journal).toEqual(['addSource:estompage'])
  })

  it('AC7 : de Mapterhorn à l\'estompage relief allumé, puis retour : démontage dans l\'ordre, aucun doublon', async () => {
    storeState.layersConfig = layers('mapterhorn')
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(journal).toEqual([`addSource:${URL_MAPTERHORN}`]))

    storeState.layersConfig = layers('ign-estompage')
    rerender(<Map />)
    await waitFor(() =>
      expect(journal).toEqual([`addSource:${URL_MAPTERHORN}`, 'removeSource', 'addSource:estompage']),
    )
    expect(terrain).toBeNull()
    expect(couches.has(HILLSHADE_LAYER_ID)).toBe(false)
    expect(couches.has(ESTOMPAGE_LAYER_ID)).toBe(true)

    storeState.layersConfig = layers('mapterhorn')
    rerender(<Map />)
    await waitFor(() =>
      expect(journal).toEqual([
        `addSource:${URL_MAPTERHORN}`, 'removeSource', 'addSource:estompage',
        'removeSource:estompage', `addSource:${URL_MAPTERHORN}`,
      ]),
    )
    expect(couches.has(ESTOMPAGE_LAYER_ID)).toBe(false)
    expect(terrain).toMatchObject({ source: TERRAIN_SOURCE_ID })
  })

  it('décocher le relief démonte l\'estompage', async () => {
    storeState.layersConfig = layers('ign-estompage')
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(journal).toEqual(['addSource:estompage']))

    storeState.terrain3d = false
    rerender(<Map />)
    await waitFor(() => expect(journal).toEqual(['addSource:estompage', 'removeSource:estompage']))
    expect(couches.has(ESTOMPAGE_LAYER_ID)).toBe(false)
  })

  it('AC7 : un changement de fond de plan relief allumé ré-hydrate l\'estompage', async () => {
    storeState.layersConfig = layers('ign-estompage')
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(couches.has(ESTOMPAGE_LAYER_ID)).toBe(true))
    const avant = journal.length
    const swapsAvant = nbSetStyle

    storeState.mapStyle = 'autre-fond'
    rerender(<Map />)
    await waitFor(() => expect(nbSetStyle).toBe(swapsAvant + 1))
    await waitFor(() => expect(journal.slice(avant)).toEqual(['addSource:estompage']))
    await waitFor(() => expect(couches.has(ESTOMPAGE_LAYER_ID)).toBe(true))
    expect(sources.get(ESTOMPAGE_SOURCE_ID)).toMatchObject({ type: 'raster' })
    storeState.mapStyle = ''
  })
})
