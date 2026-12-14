// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-27-epaisseur-contours-partout` (AC5) : l'image d'export suit l'épaisseur
 * des contours réglée par l'admin pour les voisins ; le territoire exporté reste fixe.
 * Story `backlog-admin-28` (AC4) : les voisins prennent la couleur passée, la sélection reste figée.
 *
 * Depuis la story `backlog-contours-7-retrait` (D7-2, AC4), l'export n'a plus qu'un chemin, les
 * tuiles : le `fetch` mocké sert la table à un code (identifiant 42), sans quoi l'image partirait
 * sans couches de zone (D7-4) et il n'y aurait rien à mesurer. Les couches sont celles du chemin en
 * tuiles (`mapCapture.tuiles.test.ts`), les épaisseurs et couleurs celles d'avant.
 *
 * La fausse carte déroule `load` puis `idle`, et note les couches créées.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const couches: Array<{ id: string; paint?: Record<string, unknown> }> = []

vi.mock('maplibre-gl', () => {
  class FausseCarte {
    // Le fond est chargé par `chargerStyleFond` (backlog-fonds-libres-7).
    setStyle() {}
    on() {}
    off() {}
    once(evenement: string, rappel: () => void) {
      if (evenement === 'load' || evenement === 'idle') queueMicrotask(rappel)
    }
    addSource() {}
    addLayer(couche: { id: string; paint?: Record<string, unknown> }) {
      couches.push(couche)
    }
    getCanvas() {
      return { toDataURL: () => 'data:image/png;base64,' }
    }
    remove() {}
  }
  return { default: { Map: FausseCarte }, Map: FausseCarte, setWorkerUrl: () => {} }
})

vi.mock('@/config/maptiler', () => ({ MAPTILER_CONFIG: { apiKey: 'cle-test' } }))

import { captureMapImage } from '../mapCapture'

const TABLE = { v: '7-k', type: 'com', paliers: { min: 3, max: 12 }, emprise: null, zones: [{ id: 42, code: '80001', nom: 'Abbeville' }] }
const largeur = (id: string) => couches.find((c) => c.id === id)?.paint?.['line-width']
const couleur = (id: string) => couches.find((c) => c.id === id)?.paint?.['line-color']

describe('backlog-admin-27 / AC5 : l’export suit l’épaisseur des contours', () => {
  beforeEach(() => {
    couches.length = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/tuiles/table/')) return { ok: true, status: 200, json: async () => TABLE }
        if (url.includes('/bbox/')) return { ok: true, status: 200, json: async () => ({ minLng: 2, minLat: 49, maxLng: 3, maxLat: 50 }) }
        // Aucune autre route : l'export n'en demande plus (D7-2).
        return { ok: false, status: 404, json: async () => ({ error: 'route inconnue' }) }
      }),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('au facteur 1,5 : les voisins à 1,2, le territoire exporté à 3', async () => {
    await expect(captureMapImage({ type: 'com', code: '80001', facteurContour: 1.5 })).resolves.toContain('data:image/png')
    const voisins = largeur('territoires-line') as unknown[]
    expect(voisins.slice(0, 3)).toEqual(['interpolate', ['linear'], ['zoom']])
    expect(voisins[4]).toBeCloseTo(1.2)
    expect(voisins[6]).toBeCloseTo(1.2)
    expect(largeur('territoire-selected-line')).toBe(3)
  })

  it('sans facteur : 0,8 et 3, l’export d’avant le réglage', async () => {
    await captureMapImage({ type: 'com', code: '80001' })
    expect(largeur('territoires-line')).toEqual(['interpolate', ['linear'], ['zoom'], 5, 0.8, 15, 0.8])
    expect(largeur('territoire-selected-line')).toBe(3)
  })

  it('backlog-admin-28 / AC4 : les voisins prennent la couleur passée, la sélection reste figée', async () => {
    await captureMapImage({ type: 'com', code: '80001', couleurContour: '#8b0000' })
    expect(couleur('territoires-line')).toBe('#8b0000')
    expect(couleur('territoire-selected-line')).toBe('#cd853f')
  })

  it('backlog-admin-28 / AC4 : sans couleur, le ton clair du thème par défaut, l’export d’avant', async () => {
    await captureMapImage({ type: 'com', code: '80001' })
    expect(couleur('territoires-line')).toBe('#2d5016')
  })
})
