// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-27-epaisseur-contours-partout` (AC4) : sur la page territoire, les mailles
 * suivent l'épaisseur des contours réglée par l'admin ; le contour du territoire de la page reste
 * fixe.
 *
 * Story `backlog-admin-28` (AC2) : les mailles et le contour du territoire suivent la couleur du
 * thème selon le fond.
 *
 * Depuis la story `backlog-contours-7-retrait` (D7-2, AC4), le contour du territoire n'a plus qu'un
 * chemin, les tuiles : plus de `zone-boundary` posée vide au `load`. Le `fetch` mocké sert donc la
 * table à un code (identifiant 42) et la bbox ; `zone-fill` et `zone-line` sont posées sur la source
 * `zone-contours` par `poserContourZone`, avec la couleur courante. Le comportement sans contour et
 * la pose tardive sont prouvés par `ObsMap.contoursTuiles.test.tsx`.
 *
 * Mock de `ObsMap.mode.test.tsx`, à une différence près : les sources sont tenues, pour que la
 * branche « première création » des mailles s'exécute (le mock de `mode` rend toujours une source,
 * et les couches n'y sont jamais créées).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, act } from '@testing-library/react'
import type { ReactNode } from 'react'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }))
vi.mock('@/utils/csvLoader', () => ({
  loadTerritoirePoints: vi.fn().mockResolvedValue({ type: 'FeatureCollection', features: [], meta: {} }),
}))

const couches: Array<{ id: string; source?: string; paint?: Record<string, unknown> }> = []
const peintures: Array<[string, string, unknown]> = []

vi.mock('maplibre-gl', () => {
  class MockBounds {
    extend = vi.fn()
    isEmpty = () => true
  }
  class MockMap {
    sources = new Map<string, { setData: () => void }>()
    on(event: string, handlerOrLayer: unknown, maybeHandler?: unknown) {
      const handler = (typeof handlerOrLayer === 'function' ? handlerOrLayer : maybeHandler) as
        | ((...a: unknown[]) => void)
        | undefined
      if (event === 'load' && handler) setTimeout(() => handler(), 0)
      return this
    }
    once(_e: string, handler: (...a: unknown[]) => void) {
      if (handler) setTimeout(() => handler(), 0)
      return this
    }
    off() { return this }
    // `chargerStyleFond` charge le fond par `setStyle` (backlog-fonds-libres-4).
    setStyle() { return this }
    getContainer() { return document.createElement('div') }
    isStyleLoaded() { return true }
    addControl() { return this }
    addSource(id: string) { this.sources.set(id, { setData: vi.fn() }); return this }
    addLayer(couche: { id: string; source?: string; paint?: Record<string, unknown> }) { couches.push(couche); return this }
    getSource(id: string) { return this.sources.get(id) }
    getLayer(id: string) { return couches.find((c) => c.id === id) }
    getMaxZoom() { return 18 }
    getZoom() { return 10 }
    getCenter() { return { lng: 0, lat: 0 } }
    getCanvas() { return { style: {} } }
    getBounds() { return { contains: () => true } }
    querySourceFeatures() { return [] }
    queryRenderedFeatures() { return [] }
    setLayoutProperty() {}
    setPaintProperty(id: string, prop: string, valeur: unknown) { peintures.push([id, prop, valeur]) }
    setMinZoom() {}
    fitBounds() {}
    easeTo() {}
    remove() {}
  }
  const lib = {
    Map: MockMap,
    LngLatBounds: MockBounds,
    Marker: class { setLngLat() { return this } addTo() { return this } remove() {} getElement() { return document.createElement('div') } },
    NavigationControl: class {},
    AttributionControl: class {},
  }
  return { default: lib, ...lib, setWorkerUrl: () => {} }
})

const etatStore: Record<string, unknown> = {
  filters: {
    selectedMois: null, selectedAnnee: null, selectedDate: null, selectedGroupe: null,
    selectedRegne: null, selectedPhylum: null, selectedClasse: null, selectedGroup2: null,
    selectedOrdre: null, selectedFamille: null, selectedEspece: null,
    selectedRedListCategory: null, selectedStatutReglementaire: null,
    anneeDebut: null, anneeFin: null, excludeIncompleteYear: false, activeFilters: [],
  },
  mapStyle: 'basic-v2',
  setMapStyle: vi.fn(),
  speciesData: null,
  adminBasemapsConfig: null,
  adminThemeConfig: null,
  adminMapConstraintsConfig: null,
}
vi.mock('../../store/useAppStore', () => ({ useAppStore: () => etatStore }))

import ObsMap from '../ObsMap'
import { EpaisseurContoursProvider } from '@/contexts/EpaisseurContoursContext'

const TABLE = { v: '7-k', type: 'epci', paliers: { min: 3, max: 12 }, emprise: null, zones: [{ id: 42, code: '200070993', nom: 'CC test' }] }
const BBOX = { minLng: 1.7, minLat: 50.05, maxLng: 1.9, maxLat: 50.15, point: [1.8, 50.1] }

beforeEach(() => {
  couches.length = 0
  peintures.length = 0
  etatStore.adminThemeConfig = null
  etatStore.mapStyle = 'basic-v2'
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/tuiles/table/')) return { ok: true, status: 200, json: async () => TABLE }
      if (url.includes('/bbox/')) return { ok: true, status: 200, json: async () => BBOX }
      return { ok: true, status: 200, json: async () => ({ type: 'FeatureCollection', features: [] }) }
    }),
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function monter(enveloppe?: (n: ReactNode) => ReactNode) {
  const carte = <ObsMap type="epci" code="200070993" urlMap="mailles" />
  const rendu = render(<>{enveloppe ? enveloppe(carte) : carte}</>)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400)
  })
  return rendu
}

const largeur = (id: string) => couches.find((c) => c.id === id)?.paint?.['line-width']

describe('backlog-admin-27 / AC4 : la page territoire suit l’épaisseur des contours', () => {
  it('au facteur 0,5 : la couche des mailles est créée à 0,25', async () => {
    await monter((n) => <EpaisseurContoursProvider value={0.5}>{n}</EpaisseurContoursProvider>)
    expect(largeur('territoire-mailles-line')).toEqual(['interpolate', ['linear'], ['zoom'], 5, 0.25, 15, 0.25])
  })

  it('sans fournisseur : 0,5, l’épaisseur d’avant le réglage', async () => {
    await monter()
    expect(largeur('territoire-mailles-line')).toEqual(['interpolate', ['linear'], ['zoom'], 5, 0.5, 15, 0.5])
  })

  it('le contour du territoire de la page reste à 2 px, même au cran 0', async () => {
    await monter((n) => <EpaisseurContoursProvider value={0}>{n}</EpaisseurContoursProvider>)
    expect(couches.find((c) => c.id === 'zone-line')?.source).toBe('zone-contours')
    expect(largeur('zone-line')).toBe(2)
    expect(largeur('territoire-mailles-line')).toEqual(['interpolate', ['linear'], ['zoom'], 5, 0, 15, 0])
  })
})

const couleur = (id: string) => couches.find((c) => c.id === id)?.paint?.['line-color']

describe('backlog-admin-28 / AC2 : les mailles de la page territoire suivent le thème', () => {
  it('sans thème : le défaut du thème, le vert d’avant la story', async () => {
    await monter()
    expect(couleur('territoire-mailles-line')).toBe('#2d5016')
  })

  it('fond clair : la couleur claire du thème du tenant, comme le contour du territoire', async () => {
    etatStore.adminThemeConfig = { polygon_color_light: '#8b0000', polygon_color_dark: '#00ffff' }
    await monter()
    expect(couleur('territoire-mailles-line')).toBe('#8b0000')
    expect(couleur('zone-line')).toBe('#8b0000')
  })

  // Avant la story `backlog-contours-7-retrait`, `zone-line` naissait vide au `load` à la couleur
  // claire, puis l'effet de recoloration la repeignait (`setPaintProperty`). Elle naît désormais à la
  // pose du contour, avec la couleur courante que cet effet tient à jour (`couleurContourRef`) : la
  // couleur sombre est dans sa peinture de création, et la repeinture d'une couche déjà posée est
  // prouvée par `ObsMap.contoursTuiles.test.tsx`.
  it('fond sombre : la couleur sombre, pour les mailles comme pour le contour posé en tuiles', async () => {
    etatStore.adminThemeConfig = { polygon_color_light: '#8b0000', polygon_color_dark: '#00ffff' }
    etatStore.mapStyle = 'satellite'
    await monter()
    expect(couleur('territoire-mailles-line')).toBe('#00ffff')
    expect(couches.find((c) => c.id === 'zone-line')?.source).toBe('zone-contours')
    expect(couleur('zone-line')).toBe('#00ffff')
    expect(couches.find((c) => c.id === 'zone-fill')?.paint?.['fill-color']).toBe('#00ffff')
  })
  it('un thème qui change après coup recolore les mailles déjà posées', async () => {
    const { rerender } = await monter()
    expect(couleur('territoire-mailles-line')).toBe('#2d5016')
    etatStore.adminThemeConfig = { polygon_color_light: '#8b0000' }
    rerender(<ObsMap type="epci" code="200070993" urlMap="mailles" />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })
    expect(peintures).toContainEqual(['territoire-mailles-line', 'line-color', '#8b0000'])
  })
})
