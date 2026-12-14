// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Une carte MapLibre factice dont le constructeur lève à la demande, comme sans WebGL2. Elle note
 * les cartes créées et rejoue leurs événements dans l'ordre d'enregistrement, comme MapLibre.
 * Usage : `vi.mock('maplibre-gl', () => import('./helpers/carteQuiLeve'))`, puis `essaiCarte`.
 */
type Ecouteur = (...a: unknown[]) => void

export const essaiCarte = {
  leve: false,
  cartes: [] as CarteQuiLeve[],
  reinitialiser() {
    this.leve = false
    this.cartes.length = 0
  },
}

class CarteQuiLeve {
  ecouteurs: Record<string, Ecouteur[]> = {}
  constructor() {
    if (essaiCarte.leve) {
      const e = new Error('WebGL2 is required to display this map.')
      e.name = 'GPUInitializationError'
      throw e
    }
    essaiCarte.cartes.push(this)
  }
  on(evenement: string, a: unknown, b?: unknown) {
    const h = (typeof a === 'function' ? a : b) as Ecouteur | undefined
    if (h) (this.ecouteurs[evenement] ??= []).push(h)
    return this
  }
  once(evenement: string, h: Ecouteur) { return this.on(evenement, h) }
  off(evenement: string, h?: unknown) {
    this.ecouteurs[evenement] = (this.ecouteurs[evenement] ?? []).filter((x) => x !== h)
    return this
  }
  emettre(evenement: string, arg?: unknown) {
    for (const h of [...(this.ecouteurs[evenement] ?? [])]) h(arg)
  }
  setStyle() { return this }
  addControl() { return this }
  removeControl() { return this }
  getContainer() { return document.createElement('div') }
  getCanvas() { return document.createElement('canvas') }
  getLayer() { return undefined }
  getSource() { return undefined }
  getCenter() { return { lng: 0, lat: 0 } }
  getZoom() { return 5 }
  isStyleLoaded() { return false }
  remove() {}
}

class Marqueur {
  setLngLat() { return this }
  addTo() { return this }
  remove() {}
  getElement() { return document.createElement('div') }
}

class Boite {
  extend() { return this }
  isEmpty() { return true }
}

export { CarteQuiLeve as Map, Marqueur as Marker, Boite as LngLatBounds }
export class AttributionControl {}
export class NavigationControl {}
export const setWorkerUrl = () => {}
const paquet = { Map: CarteQuiLeve, Marker: Marqueur, LngLatBounds: Boite, AttributionControl, NavigationControl, setWorkerUrl }
export default paquet
