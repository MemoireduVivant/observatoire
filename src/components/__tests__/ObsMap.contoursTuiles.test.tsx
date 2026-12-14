// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-contours-5-autres-surfaces` (AC3) : le contour de la zone de la page territoire
 * en tuiles vectorielles. Story `backlog-contours-7-retrait` (D7-2, D7-4, AC4) : son seul chemin.
 *
 * - tuiles : la table à un code donne l'identifiant et les paliers ; la source `zone-contours` et les
 *   couches `zone-fill`, `zone-line` (mêmes identifiants, même peinture) filtrées sur l'identifiant,
 *   sous les points ; le cadrage sur `/bbox/`, pour tout type servi (D5-8) ;
 *   reposées sans nouvelle requête quand la carte est recréée par un changement de fond.
 * - sans contour (404 `contours-absents`, 503, zone `sans_obs`, `zones: []`) : plus de repli
 *   GeoJSON (`zone-boundary` et la commune du store sont retirés). Aucune source ni couche de zone,
 *   aucune bbox demandée, aucun cadrage sur la zone (la carte ne cadre que sur ses points) ; une
 *   zone suivante sans contour retire celui de la zone précédente.
 * - couleur : l'effet couleur repeint les couches posées, et une pose tardive (table lue après le
 *   `load`) lit la couleur COURANTE du thème, pas celle du premier rendu.
 *
 * Mock de `ObsMap.contours.test.tsx`, augmenté : sources et couches tenues PAR CARTE (un changement
 * de fond en recrée une), retraits, `beforeId`, cadrages.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, act } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }))
vi.mock('@/utils/csvLoader', () => ({
  loadTerritoirePoints: vi.fn().mockResolvedValue({ type: 'FeatureCollection', features: [], meta: {} }),
}))

interface Couche { id: string; source?: string; 'source-layer'?: string; filter?: unknown; paint?: Record<string, unknown> }
interface FausseCarte {
  sources: Map<string, Record<string, unknown> & { setData: ReturnType<typeof vi.fn> }>
  couches: Array<{ couche: Couche; avant?: string }>
  peintures: Array<[string, string, unknown]>
  cadrages: Array<{ bornes: unknown; options: Record<string, unknown> }>
}
const cartes: FausseCarte[] = []
const derniere = () => cartes[cartes.length - 1]

vi.mock('maplibre-gl', () => {
  class MockBounds {
    points: unknown[] = []
    extend(p: unknown) { this.points.push(p); return this }
    isEmpty = () => this.points.length === 0
  }
  class MockMap implements FausseCarte {
    sources = new Map<string, Record<string, unknown> & { setData: ReturnType<typeof vi.fn> }>()
    couches: Array<{ couche: Couche; avant?: string }> = []
    peintures: Array<[string, string, unknown]> = []
    cadrages: Array<{ bornes: unknown; options: Record<string, unknown> }> = []
    constructor() { cartes.push(this) }
    on(event: string, handlerOrLayer: unknown, maybeHandler?: unknown) {
      const handler = (typeof handlerOrLayer === 'function' ? handlerOrLayer : maybeHandler) as (() => void) | undefined
      if (event === 'load' && handler) setTimeout(() => handler(), 0)
      return this
    }
    once(_e: string, handler: () => void) {
      if (handler) setTimeout(() => handler(), 0)
      return this
    }
    off() { return this }
    setStyle() { return this }
    getContainer() { return document.createElement('div') }
    isStyleLoaded() { return true }
    addControl() { return this }
    addSource(id: string, spec: Record<string, unknown>) { this.sources.set(id, { ...spec, setData: vi.fn() }); return this }
    removeSource(id: string) { this.sources.delete(id); return this }
    addLayer(couche: Couche, avant?: string) { this.couches.push({ couche, avant }); return this }
    removeLayer(id: string) { this.couches = this.couches.filter((c) => c.couche.id !== id); return this }
    getSource(id: string) { return this.sources.get(id) }
    getLayer(id: string) { return this.couches.find((c) => c.couche.id === id)?.couche }
    getMaxZoom() { return 18 }
    getZoom() { return 10 }
    getCenter() { return { lng: 0, lat: 0 } }
    getCanvas() { return { style: {} } }
    getBounds() { return { contains: () => true } }
    querySourceFeatures() { return [] }
    queryRenderedFeatures() { return [] }
    setLayoutProperty() {}
    setPaintProperty(id: string, prop: string, valeur: unknown) { this.peintures.push([id, prop, valeur]) }
    setMinZoom() {}
    fitBounds(bornes: unknown, options: Record<string, unknown>) { this.cadrages.push({ bornes, options }) }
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

const TABLE = (id = 42) => ({ v: '7-k', type: 'com', paliers: { min: 3, max: 12 }, emprise: null, zones: [{ id, code: '80001', nom: 'Abbeville' }] })
const BBOX = { minLng: 1.7, minLat: 50.05, maxLng: 1.9, maxLat: 50.15, point: [1.8, 50.1] }
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })

type Repondeur = (url: string) => Response | Promise<Response>
let repondreTable: Repondeur
let repondreBbox: Repondeur
let fetchMock: ReturnType<typeof vi.fn>
let erreurs: ReturnType<typeof vi.spyOn>
const appels = (motif: string) => fetchMock.mock.calls.filter(([u]) => String(u).includes(motif))

beforeEach(() => {
  cartes.length = 0
  etatStore.mapStyle = 'basic-v2'
  etatStore.adminThemeConfig = null
  repondreTable = () => json(TABLE())
  repondreBbox = () => json(BBOX)
  vi.useFakeTimers({ shouldAdvanceTime: true })
  fetchMock = vi.fn(async (url: string) => {
    if (url.includes('/tuiles/table/')) return repondreTable(url)
    if (url.includes('/bbox/')) return repondreBbox(url)
    return json({ type: 'FeatureCollection', features: [] })
  })
  vi.stubGlobal('fetch', fetchMock)
  erreurs = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  erreurs.mockRestore()
})

async function attendre(ms = 400) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

async function monter(type = 'com', code = '80001') {
  const rendu = render(<ObsMap type={type} code={code} urlMap="points" />)
  await attendre()
  return rendu
}

const couche = (c: FausseCarte, id: string) => c.couches.find((x) => x.couche.id === id)
const ABSENTS = () => json({ error: 'x', reason: 'contours-absents' }, 404)
/** Ni source ni couche de zone, sous aucun nom (ni `zone-contours`, ni l'ancien `zone-boundary`). */
function sansZone(c: FausseCarte) {
  expect(c.sources.has('zone-contours')).toBe(false)
  expect(c.sources.has('zone-boundary')).toBe(false)
  expect(couche(c, 'zone-fill')).toBeUndefined()
  expect(couche(c, 'zone-line')).toBeUndefined()
}

describe('AC3 : la page en tuiles', () => {
  it('source vectorielle aux paliers de la table, couches filtrées sur l’identifiant, sous les points, peinture d’avant', async () => {
    await monter()
    const c = derniere()
    expect(appels('/tuiles/table/')[0][0]).toBe('/api/territoires/tuiles/table/?type=com&code=80001')
    const source = c.sources.get('zone-contours')
    expect(source).toMatchObject({
      type: 'vector',
      minzoom: 3,
      maxzoom: 12,
      tiles: [`${window.location.origin}/api/territoires/tuiles/{z}/{x}/{y}/?type=com&v=7-k`],
    })
    expect(c.sources.has('zone-boundary')).toBe(false)
    for (const id of ['zone-fill', 'zone-line']) {
      const x = couche(c, id)!
      expect(x.couche.source).toBe('zone-contours')
      expect(x.couche['source-layer']).toBe('zones')
      expect(x.couche.filter).toEqual(['==', ['id'], 42])
      expect(x.avant).toBe('unclustered-point')
    }
    expect(couche(c, 'zone-fill')!.couche.paint).toEqual({ 'fill-color': '#2d5016', 'fill-opacity': 0.05 })
    expect(couche(c, 'zone-line')!.couche.paint).toEqual({ 'line-color': '#2d5016', 'line-width': 2, 'line-opacity': 0.8 })
    expect(c.couches.filter((x) => x.couche.id === 'zone-line')).toHaveLength(1)
  })

  it('visite directe d’une page communale (store vide) : contour posé et carte cadrée sur la bbox de la commune', async () => {
    await monter()
    const c = derniere()
    expect(appels('/bbox/')[0][0]).toBe('/api/territoires/bbox/?type=com&code=80001')
    expect(c.cadrages).toContainEqual({ bornes: [[1.7, 50.05], [1.9, 50.15]], options: { padding: 40, maxZoom: 14, duration: 600 } })
  })

  it('D5-1, D5-8 : une page de département a son contour et son cadrage sur la zone', async () => {
    repondreTable = () => json({ ...TABLE(7), type: 'dep' })
    await monter('dep', '80')
    const c = derniere()
    expect(couche(c, 'zone-line')!.couche.filter).toEqual(['==', ['id'], 7])
    expect(appels('/bbox/')[0][0]).toBe('/api/territoires/bbox/?type=dep&code=80')
    expect(c.cadrages.map((x) => x.bornes)).toContainEqual([[1.7, 50.05], [1.9, 50.15]])
  })

  it('changement de fond : contour reposé sur la carte recréée, sans nouvelle requête de table ni de bbox', async () => {
    const { rerender } = await monter()
    expect(cartes).toHaveLength(1)
    etatStore.mapStyle = 'satellite'
    rerender(<ObsMap type="com" code="80001" urlMap="points" />)
    await attendre()
    expect(cartes.length).toBeGreaterThan(1)
    const c = derniere()
    expect(c.sources.get('zone-contours')).toMatchObject({ maxzoom: 12 })
    expect(couche(c, 'zone-line')!.couche.filter).toEqual(['==', ['id'], 42])
    expect(appels('/tuiles/table/')).toHaveLength(1)
    expect(appels('/bbox/')).toHaveLength(1)
  })

  it('l’effet couleur repeint les couches déjà posées de la source vectorielle', async () => {
    etatStore.adminThemeConfig = { polygon_color_light: '#8b0000', polygon_color_dark: '#00ffff' }
    const { rerender } = await monter()
    const c = derniere()
    expect(couche(c, 'zone-line')!.couche.paint?.['line-color']).toBe('#8b0000')
    etatStore.adminThemeConfig = { polygon_color_light: '#123456', polygon_color_dark: '#00ffff' }
    rerender(<ObsMap type="com" code="80001" urlMap="points" />)
    await attendre(50)
    expect(cartes).toHaveLength(1)
    expect(c.peintures).toContainEqual(['zone-line', 'line-color', '#123456'])
    expect(c.peintures).toContainEqual(['zone-fill', 'fill-color', '#123456'])
  })

  it('pose tardive (table arrivée après le load, aucune couche de zone au load) : la couleur posée est la couleur COURANTE du thème, pas celle du premier load', async () => {
    etatStore.adminThemeConfig = { polygon_color_light: '#8b0000', polygon_color_dark: '#00ffff' }
    let lacher!: () => void
    const tenue = new Promise<void>((r) => { lacher = r })
    repondreTable = async () => { await tenue; return json(TABLE()) }
    const { rerender } = await monter()
    const c = derniere()
    // Au `load` : aucune couche de zone, donc rien à repeindre.
    sansZone(c)
    // Le thème change pendant que la table est tenue, sans recréer la carte.
    etatStore.adminThemeConfig = { polygon_color_light: '#123456', polygon_color_dark: '#00ffff' }
    rerender(<ObsMap type="com" code="80001" urlMap="points" />)
    await attendre(50)
    expect(c.peintures.filter(([id]) => id === 'zone-line' || id === 'zone-fill')).toEqual([])
    lacher()
    await attendre()
    expect(cartes).toHaveLength(1)
    expect(couche(c, 'zone-line')!.couche.source).toBe('zone-contours')
    expect(couche(c, 'zone-line')!.couche.paint?.['line-color']).toBe('#123456')
    expect(couche(c, 'zone-fill')!.couche.paint?.['fill-color']).toBe('#123456')
  })

  it('pose tardive sur fond sombre : la couleur sombre du thème', async () => {
    etatStore.adminThemeConfig = { polygon_color_light: '#8b0000', polygon_color_dark: '#00ffff' }
    etatStore.mapStyle = 'satellite'
    let lacher!: () => void
    const tenue = new Promise<void>((r) => { lacher = r })
    repondreTable = async () => { await tenue; return json(TABLE()) }
    await monter()
    const c = derniere()
    sansZone(c)
    lacher()
    await attendre()
    expect(couche(c, 'zone-line')!.couche.paint?.['line-color']).toBe('#00ffff')
    expect(couche(c, 'zone-fill')!.couche.paint?.['fill-color']).toBe('#00ffff')
  })

  it('une bbox en échec : aucun cadrage sur la zone, le contour reste', async () => {
    repondreBbox = () => json({ error: 'Territoire introuvable' }, 404)
    await monter()
    const c = derniere()
    expect(c.sources.has('zone-contours')).toBe(true)
    expect(c.cadrages).toEqual([])
  })

  it('une réponse tardive d’une zone précédente ne pose pas son contour sur la nouvelle', async () => {
    let lacher!: () => void
    const tenue = new Promise<void>((r) => { lacher = r })
    repondreTable = async (url) => {
      if (url.includes('code=80001')) { await tenue; return json(TABLE(42)) }
      return json(TABLE(99))
    }
    const { rerender } = await monter()
    rerender(<ObsMap type="com" code="80002" urlMap="points" />)
    await attendre()
    lacher()
    await attendre()
    const c = derniere()
    expect(couche(c, 'zone-line')!.couche.filter).toEqual(['==', ['id'], 99])
  })
})

describe('D7-4 : une zone suivante sans contour retire celui de la zone précédente', () => {
  it('80001 en tuiles, puis 80002 sans VM : couches et source vectorielle retirées, aucun contour GeoJSON, aucun cadrage sur 80002', async () => {
    repondreTable = (url) => (url.includes('code=80001') ? json(TABLE()) : ABSENTS())
    const { rerender } = await monter()
    expect(derniere().sources.has('zone-contours')).toBe(true)
    const cadragesAvant = derniere().cadrages.length
    rerender(<ObsMap type="com" code="80002" urlMap="points" />)
    await attendre()
    expect(cartes).toHaveLength(1)
    const c = derniere()
    sansZone(c)
    expect(appels('/tuiles/table/').map(([u]) => u)).toContain('/api/territoires/tuiles/table/?type=com&code=80002')
    expect(appels('code=80002').filter(([u]) => String(u).includes('/bbox/'))).toHaveLength(0)
    expect(c.cadrages).toHaveLength(cadragesAvant)
    expect(erreurs).not.toHaveBeenCalled()
  })

  it('puis une zone suivante en tuiles : le contour revient, sur sa propre zone', async () => {
    repondreTable = (url) => (url.includes('code=80002') ? ABSENTS() : json(TABLE(99)))
    const { rerender } = await monter('com', '80002')
    sansZone(derniere())
    rerender(<ObsMap type="com" code="80003" urlMap="points" />)
    await attendre()
    const c = derniere()
    expect(c.sources.has('zone-contours')).toBe(true)
    expect(couche(c, 'zone-line')!.couche.filter).toEqual(['==', ['id'], 99])
  })
})

describe('D7-4 : la page sans contour, aucune couche de zone', () => {
  it.each([
    ['404 contours-absents, commune', 'com', '80001', ABSENTS, 0],
    ['503, commune', 'com', '80001', () => json({ error: 'coupure' }, 503), 1],
    ['zone sans donnée publique (sans_obs)', 'com', '80001', () => json({ ...TABLE(), zones: [{ id: 42, code: '80001', nom: 'Abbeville', sans_obs: true }] }), 0],
    ['zone absente de la VM (zones: [])', 'com', '80001', () => json({ ...TABLE(), zones: [] }), 0],
    ['404 contours-absents, département', 'dep', '80', ABSENTS, 0],
  ])('%s : ni source ni couche de zone, aucune bbox, aucun cadrage sur la zone', async (_cas, type, code, reponse, nbErreurs) => {
    repondreTable = reponse
    await monter(type, code)
    const c = derniere()
    expect(appels('/tuiles/table/')[0][0]).toBe(`/api/territoires/tuiles/table/?type=${type}&code=${code}`)
    sansZone(c)
    expect(appels('/bbox/')).toHaveLength(0)
    expect(appels('geojson')).toHaveLength(0)
    // Les points mockés sont vides : aucun cadrage du tout, ni sur la zone ni sur des points.
    expect(c.cadrages).toEqual([])
    // Silence en 404 nommé, `sans_obs` et `zones: []` ; un `console.error` sinon (D5-6, inchangé).
    expect(erreurs).toHaveBeenCalledTimes(nbErreurs)
  })

  it('changement de fond sans contour : la carte recréée n’a pas de zone non plus, sans nouvelle requête de table', async () => {
    repondreTable = ABSENTS
    const { rerender } = await monter()
    etatStore.mapStyle = 'satellite'
    rerender(<ObsMap type="com" code="80001" urlMap="points" />)
    await attendre()
    expect(cartes.length).toBeGreaterThan(1)
    sansZone(derniere())
    expect(appels('/tuiles/table/')).toHaveLength(1)
    expect(appels('/bbox/')).toHaveLength(0)
  })
})
