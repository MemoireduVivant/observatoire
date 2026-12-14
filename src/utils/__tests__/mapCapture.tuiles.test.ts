// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-contours-5-autres-surfaces` (AC5) : l'image d'export dessine ses contours en tuiles
 * quand la VM sert le type (la table à un code donne l'identifiant et les paliers).
 *
 * Story `backlog-contours-7-retrait` (D7-2, D7-4, AC4) : la route `precise` qui servait de repli est
 * retirée. Sans contour (404 `contours-absents`, 503, zone `sans_obs`, `zones: []`), l'image part
 * cadrée sur la bbox de la zone, telle quelle (plus de bbox élargie), sans source `territoires` ni
 * couche de zone, et AUCUNE route `geojson` n'est demandée. Elle se termine quand même (`idle`).
 *
 * La fausse carte note ses options de construction, déroule `load` puis `idle`, note sources et
 * couches, et peut émettre une erreur avant `idle` (une tuile en échec).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface Couche { id: string; source?: string; 'source-layer'?: string; filter?: unknown; paint?: Record<string, unknown> }
const sources = new Map<string, Record<string, unknown>>()
const couches: Couche[] = []
const erreurAvantIdle = { valeur: null as null | Record<string, unknown> }
const constructions: Array<Record<string, unknown>> = []

vi.mock('maplibre-gl', () => {
  class FausseCarte {
    private surErreur: ((e: Record<string, unknown>) => void) | null = null
    constructor(options: Record<string, unknown>) { constructions.push(options) }
    setStyle() {}
    on() {}
    off() {}
    once(evenement: string, rappel: (e?: Record<string, unknown>) => void) {
      if (evenement === 'error') { this.surErreur = rappel; return }
      if (evenement === 'load') queueMicrotask(() => rappel())
      if (evenement === 'idle') {
        queueMicrotask(() => {
          const e = erreurAvantIdle.valeur
          if (e && this.surErreur) {
            const r = this.surErreur
            this.surErreur = null
            r(e)
          }
          queueMicrotask(() => rappel())
        })
      }
    }
    addSource(id: string, spec: Record<string, unknown>) { sources.set(id, spec) }
    addLayer(couche: Couche) { couches.push(couche) }
    getCanvas() { return { toDataURL: () => 'data:image/png;base64,' } }
    remove() {}
  }
  return { default: { Map: FausseCarte }, Map: FausseCarte, setWorkerUrl: () => {} }
})

vi.mock('@/config/maptiler', () => ({ MAPTILER_CONFIG: { apiKey: 'cle-test' } }))

import { captureMapImage } from '../mapCapture'

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })
const TABLE = { v: '7-k', type: 'com', paliers: { min: 3, max: 12 }, emprise: null, zones: [{ id: 42, code: '80001', nom: 'Abbeville' }] }
const BBOX = { minLng: 2, minLat: 49, maxLng: 3, maxLat: 50 }

let repondreTable: () => Response
let fetchMock: ReturnType<typeof vi.fn>
let erreurs: ReturnType<typeof vi.spyOn>
const urls = () => fetchMock.mock.calls.map(([u]) => String(u))
const couche = (id: string) => couches.find((c) => c.id === id)!
const aucuneRouteGeojson = () => expect(urls().filter((u) => u.includes('geojson'))).toEqual([])

beforeEach(() => {
  sources.clear()
  couches.length = 0
  erreurAvantIdle.valeur = null
  constructions.length = 0
  repondreTable = () => json(TABLE)
  fetchMock = vi.fn(async (url: string) => {
    if (url.includes('/tuiles/table/')) return repondreTable()
    if (url.includes('/bbox/')) return json(BBOX)
    // Aucune autre route : l'export n'en demande plus (D7-2). Un 404 ici ferait de toute façon
    // échouer l'assertion « aucune route geojson » plus bas, pas passer le test en silence.
    return json({ error: 'route inconnue' }, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  erreurs = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  erreurs.mockRestore()
})

describe('AC5 : l’export en tuiles', () => {
  it('source vectorielle aux paliers de la table, trois couches aux identifiants d’avant, expressions sur l’identifiant', async () => {
    await expect(captureMapImage({ type: 'com', code: '80001', couleurContour: '#8b0000' })).resolves.toContain('data:image/png')
    expect(urls()).toContain('/api/territoires/tuiles/table/?type=com&code=80001')
    expect(sources.get('territoires')).toEqual({
      type: 'vector',
      tiles: [`${window.location.origin}/api/territoires/tuiles/{z}/{x}/{y}/?type=com&v=7-k`],
      minzoom: 3,
      maxzoom: 12,
    })
    expect(couches.map((c) => c.id)).toEqual(['territoires-fill', 'territoires-line', 'territoire-selected-line'])
    for (const c of couches) {
      expect(c.source).toBe('territoires')
      expect(c['source-layer']).toBe('zones')
    }
    expect(couche('territoires-fill').paint).toEqual({
      'fill-color': ['case', ['==', ['id'], 42], 'rgba(45, 80, 22, 0.18)', 'rgba(0, 0, 0, 0)'],
      'fill-opacity': 1,
    })
    expect(couche('territoires-line').filter).toEqual(['!=', ['id'], 42])
    expect(couche('territoires-line').paint).toEqual({
      'line-color': '#8b0000',
      'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 15, 0.8],
      'line-opacity': 0.3,
    })
    expect(couche('territoire-selected-line').filter).toEqual(['==', ['id'], 42])
    expect(couche('territoire-selected-line').paint).toEqual({ 'line-color': '#cd853f', 'line-width': 3, 'line-opacity': 1.0 })
  })

  it('ne demande aucune route geojson : la table et la bbox, rien d’autre', async () => {
    await captureMapImage({ type: 'com', code: '80001' })
    aucuneRouteGeojson()
    expect(urls()).toEqual(['/api/territoires/bbox/?type=com&code=80001', '/api/territoires/tuiles/table/?type=com&code=80001'])
  })

  it('une tuile de contours en échec laisse un trou, l’image part quand même', async () => {
    erreurAvantIdle.valeur = { sourceId: 'territoires', error: new Error('HTTP 503') }
    await expect(captureMapImage({ type: 'com', code: '80001' })).resolves.toContain('data:image/png')
  })

  it('une autre erreur de carte fait toujours échouer la capture', async () => {
    erreurAvantIdle.valeur = { error: new Error('style illisible') }
    await expect(captureMapImage({ type: 'com', code: '80001' })).rejects.toThrow(/style illisible/)
  })
})

describe('D7-4 : l’export sans contour, cadré sur la bbox, sans couches de zone', () => {
  it.each([
    ['404 contours-absents', () => json({ error: 'x', reason: 'contours-absents' }, 404), 0],
    ['503', () => json({ error: 'coupure' }, 503), 1],
    ['zone sans donnée publique (sans_obs)', () => json({ ...TABLE, zones: [{ id: 42, code: '80001', nom: 'Abbeville', sans_obs: true }] }), 0],
    ['zone absente de la VM (zones: [])', () => json({ ...TABLE, zones: [] }), 0],
  ])('%s : l’image part (idle), cadrée sur la bbox telle quelle, sans source territoires, sans route geojson', async (_cas, reponse, nbErreurs) => {
    repondreTable = reponse
    await expect(captureMapImage({ type: 'com', code: '80001' })).resolves.toContain('data:image/png')
    expect(urls()).toContain('/api/territoires/tuiles/table/?type=com&code=80001')
    aucuneRouteGeojson()
    expect(sources.has('territoires')).toBe(false)
    expect(sources.size).toBe(0)
    expect(couches).toEqual([])
    // La bbox de la zone, sans l'élargissement que demandait la route `precise`.
    expect(constructions).toHaveLength(1)
    expect(constructions[0].bounds).toEqual([[2, 49], [3, 50]])
    expect(constructions[0].fitBoundsOptions).toEqual({ padding: 40 })
    // Bruit de `chargerContourZone` : silence en 404 nommé, `sans_obs` et `zones: []` ; un
    // `console.error` sur une autre erreur (D5-6, inchangé par D7-4).
    expect(erreurs).toHaveBeenCalledTimes(nbErreurs)
  })

  it('sans contour, une erreur de carte fait toujours échouer la capture', async () => {
    repondreTable = () => json({ error: 'x', reason: 'contours-absents' }, 404)
    erreurAvantIdle.valeur = { error: new Error('style illisible') }
    await expect(captureMapImage({ type: 'com', code: '80001' })).rejects.toThrow(/style illisible/)
    aucuneRouteGeojson()
  })
})
