// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Une carte MapLibre factice pour les tests de la carte d'accueil en tuiles (story
 * `backlog-contours-4`) : elle suit sources, couches et `feature-state`, et lève là où MapLibre
 * lève (couche d'une source vectorielle sans `source-layer`, état sans `sourceLayer` ou sur un
 * identifiant non entier, source posée deux fois, source retirée sous ses couches).
 *
 * Usage : `vi.mock('maplibre-gl', () => import('./helpers/maplibreTuiles'))`.
 */
type Handler = (...a: any[]) => void

export const carteTuiles = {
  cartes: [] as MockMap[],
  marqueurs: [] as Marker[],
  reinitialiser() {
    this.cartes.length = 0
    this.marqueurs.length = 0
  },
  /** La dernière carte construite. */
  get carte(): MockMap {
    return this.cartes[this.cartes.length - 1]
  },
}

export class MockMap {
  sources = new Map<string, any>()
  layers: any[] = []
  etats = new Map<number, Record<string, unknown>>()
  journal: Array<[string, ...unknown[]]> = []
  ecouteurs: Record<string, Array<{ couche?: string; h: Handler }>> = {}
  uniques: Record<string, Handler[]> = {}
  minZoom: number

  constructor(options: { minZoom?: number } = {}) {
    this.minZoom = options.minZoom ?? 0
    carteTuiles.cartes.push(this)
  }

  on(event: string, a: unknown, b?: unknown) {
    const couche = typeof a === 'string' ? a : undefined
    const h = (typeof a === 'function' ? a : b) as Handler | undefined
    if (!h) return this
    if (event === 'load') { setTimeout(() => h(), 0); return this }
    ;(this.ecouteurs[event] ??= []).push({ couche, h })
    return this
  }
  once(event: string, h: Handler) {
    ;(this.uniques[event] ??= []).push(h)
    return this
  }
  off(event: string, h?: Handler) {
    if (!h) return this
    this.ecouteurs[event] = (this.ecouteurs[event] ?? []).filter((e) => e.h !== h)
    this.uniques[event] = (this.uniques[event] ?? []).filter((x) => x !== h)
    return this
  }
  /** Émet un événement de carte (écouteurs non délégués, puis `once`). */
  emettre(event: string, arg?: unknown) {
    for (const { couche, h } of this.ecouteurs[event] ?? []) if (!couche) h(arg)
    const u = this.uniques[event] ?? []
    this.uniques[event] = []
    for (const h of u) h(arg)
  }
  /** Un clic sur une couche, avec ses features rendues. */
  cliquer(couche: string, features: unknown[]) {
    for (const e of this.ecouteurs.click ?? []) if (e.couche === couche) e.h({ features })
  }

  getContainer() { return document.createElement('div') }
  addControl() { return this }
  removeControl() { return this }

  addSource(id: string, spec: any) {
    if (this.sources.has(id)) throw new Error(`source ${id} déjà posée`)
    this.sources.set(id, { ...spec })
    this.journal.push(['addSource', id, spec])
    return this
  }
  getSource(id: string) {
    const s = this.sources.get(id)
    if (!s) return undefined
    return {
      type: s.type,
      setData: (d: unknown) => { this.journal.push(['setData', id, d]) },
      setTiles: () => { this.journal.push(['setTiles', id]) },
    }
  }
  removeSource(id: string) {
    if (this.layers.some((l) => l.source === id)) throw new Error(`source ${id} encore utilisée`)
    this.sources.delete(id)
    this.etats.clear()
    this.journal.push(['removeSource', id])
    return this
  }
  addLayer(layer: any, avant?: string) {
    if (this.layers.some((l) => l.id === layer.id)) throw new Error(`couche ${layer.id} déjà posée`)
    if (this.sources.get(layer.source)?.type === 'vector' && !layer['source-layer']) {
      throw new Error(`couche ${layer.id} sans source-layer sur une source vectorielle`)
    }
    const i = avant ? this.layers.findIndex((l) => l.id === avant) : -1
    if (i >= 0) this.layers.splice(i, 0, layer)
    else this.layers.push(layer)
    this.journal.push(['addLayer', layer.id])
    return this
  }
  getLayer(id: string) { return this.layers.find((l) => l.id === id) }
  removeLayer(id: string) {
    this.layers = this.layers.filter((l) => l.id !== id)
    this.journal.push(['removeLayer', id])
    return this
  }
  setFeatureState(f: { source: string; sourceLayer?: string; id: unknown }, etat: Record<string, unknown>) {
    if (!f.sourceLayer) throw new Error('setFeatureState sans sourceLayer')
    if (typeof f.id !== 'number' || !Number.isInteger(f.id)) throw new Error(`identifiant non entier : ${String(f.id)}`)
    this.etats.set(f.id, { ...(this.etats.get(f.id) ?? {}), ...etat })
    this.journal.push(['setFeatureState', f.id, etat])
  }
  removeFeatureState(f: { source: string; sourceLayer?: string; id?: number }) {
    if (!f.sourceLayer) throw new Error('removeFeatureState sans sourceLayer')
    if (f.id === undefined) this.etats.clear()
    else this.etats.delete(f.id)
    this.journal.push(['removeFeatureState'])
  }
  setMinZoom(z: number) { this.minZoom = z; this.journal.push(['setMinZoom', z]) }
  setLayoutProperty() { /* noop */ }
  setPaintProperty(id: string, prop: string, valeur: unknown) { this.journal.push(['setPaintProperty', id, prop, valeur]) }
  setFilter(id: string, filtre: unknown) { this.journal.push(['setFilter', id, filtre]) }
  setStyle(_style: unknown, options: unknown) { this.journal.push(['setStyle', options]) }
  isStyleLoaded() { return true }
  isSourceLoaded() { return true }
  getStyle() { return { layers: this.layers } }
  getZoom() { return 5 }
  getBounds() { return { getWest: () => 1, getSouth: () => 2, getEast: () => 3, getNorth: () => 4 } }
  getCanvas() { return { style: {} } }
  getTerrain() { return null }
  setTerrain() { /* noop */ }
  getPitch() { return 0 }
  easeTo() { /* noop */ }
  jumpTo() { /* noop */ }
  fitBounds(boite: unknown, options: unknown) { this.journal.push(['fitBounds', boite, options]) }
  remove() { /* noop */ }

  /** Les entrées du journal d'une opération. */
  appels(op: string) { return this.journal.filter(([o]) => o === op) }
}

export class Marker {
  element: HTMLElement
  point: unknown = null
  retire = false
  constructor(options: { element: HTMLElement }) {
    this.element = options.element
    carteTuiles.marqueurs.push(this)
  }
  setLngLat(p: unknown) { this.point = p; return this }
  addTo() { return this }
  remove() { this.retire = true }
}

const stub = class { }
export const AttributionControl = stub
export const NavigationControl = stub
export { MockMap as Map }
export const setWorkerUrl = () => {}
const maplibregl = { Map: MockMap, AttributionControl: stub, NavigationControl: stub, Marker }
export default maplibregl
