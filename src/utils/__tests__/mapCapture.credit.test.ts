// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-credits-3 (AC2, AC6) : la capture hors écran dessine le fond qu'elle crédite.
 * Story backlog-fonds-libres-7 (AC1 à AC4) : ce fond dépend de la clé MapTiler d'environnement,
 * `outdoor-v2` avec clé (statu quo), `liberty` sans clé, et l'export marche dans les deux cas.
 *
 * Le style chargé et le crédit imprimé lisent tous deux `fondCaptureHorsEcran` : changer l'un sans
 * l'autre rougit ici, au lieu d'imprimer sous l'image le crédit d'un autre fond.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const stylesCharges: unknown[] = []

vi.mock('maplibre-gl', () => {
  class FausseCarte {
    private erreur: ((e: { error?: Error }) => void) | null = null
    constructor(options: { style: unknown }) {
      stylesCharges.push(options.style)
      queueMicrotask(() => this.erreur?.({ error: new Error('arrêt du test') }))
    }
    setStyle(style: unknown) {
      stylesCharges.push(style)
    }
    on() {}
    off() {}
    once(evenement: string, rappel: (e: { error?: Error }) => void) {
      if (evenement === 'error') this.erreur = rappel
    }
    remove() {}
  }
  return { default: { Map: FausseCarte }, Map: FausseCarte, setWorkerUrl: () => {} }
})

vi.mock('@/config/maptiler', () => ({ MAPTILER_CONFIG: { apiKey: '' } }))

import { MAPTILER_CONFIG } from '@/config/maptiler'
import { captureMapImage } from '../mapCapture'
import { CREDITS_CATALOGUE, fondCaptureHorsEcran, formaterCreditExport } from '@/lib/carte/creditsCarte'
import { creditCarteDepuisEtat } from '@/lib/carte/creditCarteAffichee'

describe('fondCaptureHorsEcran : le fond de la capture suit la clé d’environnement', () => {
  it('avec clé : outdoor-v2, le statu quo', () => {
    expect(fondCaptureHorsEcran('cle-test')).toBe('outdoor-v2')
  })

  it('sans clé : liberty, un fond libre', () => {
    expect(fondCaptureHorsEcran('')).toBe('liberty')
  })

  it.each(['cle-test', ''])('clé « %s » : le fond a un crédit au catalogue, l’export ne sort jamais sans mention', (cle) => {
    expect(CREDITS_CATALOGUE[fondCaptureHorsEcran(cle)]?.length).toBeGreaterThan(0)
  })

  it('AC3 : avec clé, crédit MapTiler', () => {
    expect(formaterCreditExport(fondCaptureHorsEcran('cle-test'), {})).toContain('© MapTiler')
  })

  it('AC3 : sans clé, crédit OpenFreeMap, jamais MapTiler', () => {
    const credit = formaterCreditExport(fondCaptureHorsEcran(''), {})
    expect(credit).toContain('OpenFreeMap')
    expect(credit).not.toContain('MapTiler')
  })

  it('le crédit « horsEcran » de la page territoire suit la même clé', () => {
    const etat = { mapStyle: 'ign', adminBasemapsConfig: null, adminAttributionGeo: null }
    expect(creditCarteDepuisEtat(etat, 'horsEcran', 'cle-test')).toBe(formaterCreditExport('outdoor-v2', {}))
    expect(creditCarteDepuisEtat(etat, 'horsEcran', '')).toBe(formaterCreditExport('liberty', {}))
  })
})

describe('captureMapImage : le fond dessiné est le fond crédité', () => {
  beforeEach(() => {
    stylesCharges.length = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => ({
        ok: true,
        json: async () =>
          url.includes('/bbox/')
            ? { minLng: 2, minLat: 49, maxLng: 3, maxLat: 50 }
            : { type: 'FeatureCollection', features: [] },
      })),
    )
  })

  afterEach(() => {
    MAPTILER_CONFIG.apiKey = ''
    vi.unstubAllGlobals()
  })

  it('avec clé : le style chargé est outdoor-v2, avec la clé d’environnement', async () => {
    MAPTILER_CONFIG.apiKey = 'cle-test'
    await expect(captureMapImage({ type: 'com', code: '80001' })).rejects.toThrow('arrêt du test')
    expect(stylesCharges.at(-1)).toBe('https://api.maptiler.com/maps/outdoor-v2/style.json?key=cle-test')
  })

  it('AC2 : sans clé, aucune erreur de clé, le style chargé est Liberty', async () => {
    await expect(captureMapImage({ type: 'com', code: '80001' })).rejects.toThrow('arrêt du test')
    expect(stylesCharges.at(-1)).toBe('https://tiles.openfreemap.org/styles/liberty')
  })

  it('le fond se charge par chargerStyleFond : la carte naît sur le style embarqué', async () => {
    await expect(captureMapImage({ type: 'com', code: '80001' })).rejects.toThrow('arrêt du test')
    expect(stylesCharges).toHaveLength(2)
    expect(stylesCharges[0]).toMatchObject({ version: 8, sources: {} })
  })
})

describe('gardes de source', () => {
  const racine = join(__dirname, '..', '..')

  it('AC4 : aucune URL api.maptiler.com écrite en dur dans mapCapture.ts', () => {
    expect(readFileSync(join(racine, 'utils', 'mapCapture.ts'), 'utf8')).not.toContain('api.maptiler.com')
  })

  it('AC2 : la chaîne « Clé MapTiler manquante » n’existe plus dans le module de capture', () => {
    expect(readFileSync(join(racine, 'utils', 'mapCapture.ts'), 'utf8')).not.toContain('Clé MapTiler manquante')
  })
})
