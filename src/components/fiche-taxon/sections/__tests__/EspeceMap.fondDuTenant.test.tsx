// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-credits-4 (AC1) — la carte des fiches dessine le fond du TENANT.
 *
 * Elle dessinait `streets-v2` MapTiler, codé en dur, hors de `resolveBasemapStyle` : un tenant
 * qui avait choisi le Plan IGN ou un fond custom voyait son territoire sur un fond et ses
 * fiches sur un autre, et le repli de l'attribution suivait la clé codée, pas le fond affiché.
 *
 * Depuis backlog-fonds-libres-4, la carte est créée sur le style embarqué et son fond est chargé
 * par `chargerStyleFond` (`setStyle`) : c'est ce style chargé que ces tests lisent.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { render } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }))
vi.mock('@/config/maptiler', () => ({ MAPTILER_CONFIG: { apiKey: 'env-key' } }))
vi.mock('@/hooks/useFicheMaillesData', () => ({
  useFicheMaillesData: () => ({ geojson: null, isFetching: false, truncated: false }),
}))

const repliements: { cadre?: unknown; tenirOuverte?: boolean }[] = []
vi.mock('@/lib/carte/replierAttribution', () => ({
  replierAttribution: (_map: unknown, options: { cadre?: unknown; tenirOuverte?: boolean }) => {
    repliements.push(options)
    return () => {}
  },
}))

const optionsCartes: { style: unknown }[] = []
const stylesCharges: unknown[] = []
vi.mock('maplibre-gl', () => {
  class MockMap {
    constructor(options: { style: unknown }) { optionsCartes.push(options) }
    setStyle(style: unknown) { stylesCharges.push(style); return this }
    on() { return this }
    once() { return this }
    off() { return this }
    addControl() { return this }
    getContainer() { return document.createElement('div') }
    getLayer() { return undefined }
    getSource() { return undefined }
    remove() { /* noop */ }
  }
  const lib = { Map: MockMap, AttributionControl: class {}, NavigationControl: class {}, LngLatBounds: class {}, setWorkerUrl: () => {} }
  return { default: lib, ...lib }
})

import EspeceMap from '../EspeceMap'
import { FondCarteProvider } from '@/contexts/FondCarteContext'
import { fondCarteTenant, resolveBasemapStyle, styleEmbarque } from '@/lib/basemapConfig'

const PROPS = { cdRef: 60630, lbNom: 'Lutra lutra', nbObs: 10, nbCommunes: 2 }

beforeEach(() => {
  optionsCartes.length = 0
  stylesCharges.length = 0
  repliements.length = 0
})

describe('EspeceMap — le fond du tenant (backlog-carte-credits-4, AC1)', () => {
  it('fond raster du tenant (Plan IGN) : son style, et une attribution repliée dès l’ouverture', () => {
    render(
      <FondCarteProvider value={fondCarteTenant({ predefined: ['ign'], default: 'ign' }, 'env-key')}>
        <EspeceMap {...PROPS} />
      </FondCarteProvider>,
    )
    expect(optionsCartes[0].style).toEqual(styleEmbarque())
    expect(stylesCharges[0]).toEqual(resolveBasemapStyle('ign', {}, []))
    expect(repliements[0].tenirOuverte).toBeUndefined()
  })

  it('fond custom du tenant : son style, attribution repliée elle aussi', () => {
    const custom = [{ key: 'topo', name: 'Topo', url: 'https://tuiles.exemple.org/{z}/{x}/{y}.png' }]
    render(
      <FondCarteProvider value={fondCarteTenant({ custom, default: 'topo' }, 'env-key')}>
        <EspeceMap {...PROPS} />
      </FondCarteProvider>,
    )
    expect(stylesCharges[0]).toEqual(resolveBasemapStyle('topo', {}, custom))
    expect(repliements[0].tenirOuverte).toBeUndefined()
  })

  it('fond MapTiler sans clé admin : le repli sur la clé d’environnement de Map.tsx', () => {
    render(
      <FondCarteProvider value={fondCarteTenant({ predefined: ['basic-v2'], default: 'basic-v2' }, 'env-key')}>
        <EspeceMap {...PROPS} />
      </FondCarteProvider>,
    )
    expect(stylesCharges[0]).toBe('https://api.maptiler.com/maps/basic-v2/style.json?key=env-key')
    expect(repliements[0].tenirOuverte).toBeUndefined()
  })

  it('sans fournisseur : le défaut du produit, Positron (backlog-fonds-libres-4), jamais l’ancien `streets-v2` codé en dur', () => {
    render(<EspeceMap {...PROPS} />)
    expect(stylesCharges[0]).toBe('https://tiles.openfreemap.org/styles/positron')
  })
})
