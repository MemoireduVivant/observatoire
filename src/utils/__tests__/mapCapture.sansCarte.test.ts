// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'image d'export quand MapLibre ne peut pas créer la carte hors écran (navigateur sans WebGL2) :
 * la promesse est rejetée par une erreur au message clair, le conteneur est retiré, et aucune
 * minuterie ne reste armée. Une carte des observations en panne n'est pas copiée. Les appelants
 * de l'export gardent leur avertissement existant.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('maplibre-gl', () => {
  class CarteQuiLeve {
    constructor() {
      const e = new Error('WebGL2 is required to display this map.')
      e.name = 'GPUInitializationError'
      throw e
    }
  }
  return { default: { Map: CarteQuiLeve }, Map: CarteQuiLeve, setWorkerUrl: () => {} }
})

vi.mock('@/config/maptiler', () => ({ MAPTILER_CONFIG: { apiKey: 'cle-test' } }))

import { captureLiveMapWithOverlays, captureMapImage } from '../mapCapture'

describe('captureMapImage sans carte', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/bbox/')) return { ok: true, status: 200, json: async () => ({ minLng: 2, minLat: 49, maxLng: 3, maxLat: 50 }) }
        return { ok: false, status: 404, json: async () => ({ error: 'route inconnue' }) }
      }),
    )
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('rejet au message clair, conteneur retiré, aucune minuterie en attente', async () => {
    const enfantsAvant = document.body.childElementCount

    await expect(captureMapImage({ type: 'com', code: '80001' })).rejects.toThrow(/carte.*n'a pas pu être créée/i)

    expect(document.body.childElementCount).toBe(enfantsAvant)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('captureLiveMapWithOverlays et une carte des observations en panne', () => {
  /** Le cadre de la carte des observations, son conteneur et un canevas que le contexte 2D simulé sait copier. */
  function poserCarte(enPanne: boolean): void {
    const cadre = document.createElement('div')
    const conteneur = document.createElement('div')
    conteneur.setAttribute('data-obsmap', 'true')
    conteneur.appendChild(document.createElement('canvas'))
    cadre.appendChild(conteneur)
    if (enPanne) {
      const message = document.createElement('div')
      message.setAttribute('data-carte-indisponible', 'chargement')
      cadre.appendChild(message)
    }
    document.body.appendChild(cadre)
  }

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,copie')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('le cadre porte le message : null, pour passer à l’export de secours', async () => {
    poserCarte(true)
    await expect(captureLiveMapWithOverlays()).resolves.toBeNull()
  })

  it('témoin : sans message, le canevas est copié', async () => {
    poserCarte(false)
    await expect(captureLiveMapWithOverlays()).resolves.toBe('data:image/jpeg;base64,copie')
  })
})
