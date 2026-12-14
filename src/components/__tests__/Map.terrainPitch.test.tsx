// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Régression : décocher « Relief 3D » ne redressait pas la caméra.
 *
 * L'activation du relief impose `pitch: 55` (un MNT drapé à plat est quasi invisible). Le
 * décochage, lui, ne faisait rien : la carte restait inclinée, sans relief, et la mention
 * « Vue inclinée : les surfaces apparentes ne sont pas proportionnelles » — accrochée au
 * PITCH, pas au toggle — restait en légende. Le visiteur n'avait plus aucune affordance pour
 * revenir à plat (le geste `Ctrl`+glisser n'est pas découvrable).
 *
 * La règle est désormais l'EMPRUNT : le relief mémorise le pitch d'avant activation quand
 * c'est lui qui incline, et le rend au décochage. S'il n'a rien emprunté (visiteur déjà plus
 * incliné que `TERRAIN_PITCH`), il ne rend rien — il n'a pas le droit de bouger une caméra
 * qu'il n'a pas prise.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'
import { TERRAIN_PITCH } from '@/lib/terrainSource'
import type { OptionsControleOrientation } from '@/lib/carte/ControleOrientation'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))

// Le relief n'est servable QUE si l'instance a une clé MapTiler (`isTerrainAvailable`).
// Sans ce mock, l'effet sort avant toute manœuvre de caméra et le test passerait à vide.
vi.mock('@/config/maptiler', () => ({
  MAPTILER_CONFIG: { apiKey: 'test-key' },
}))

/** Trace des manœuvres de caméra — `easeTo` et `jumpTo` confondus : seul le pitch nous intéresse. */
const mouvements: number[] = []
/** Pitch courant de la fausse carte : les gardes du code le lisent (`getPitch`). */
let pitchCourant = 0
/** Écouteurs posés sur la fausse carte (hors `load`), pour rejouer `pitchstart` et `moveend`. */
const ecouteurs: Record<string, ((e?: unknown) => void)[]> = {}
const emettre = (evt: string, e?: unknown) => ecouteurs[evt]?.forEach((fn) => fn(e))
/** Positions passées à `addControl`, dans l'ordre. */
const positionsControles: (string | undefined)[] = []

/** Le contrôle d'orientation, remplacé : on capture ses options et ce que la carte lui pousse. */
const controleFactice = {
  instances: 0,
  options: null as OptionsControleOrientation | null,
  reliefActif: [] as boolean[],
}
vi.mock('@/lib/carte/ControleOrientation', () => ({
  ControleOrientation: class {
    constructor(options: OptionsControleOrientation) {
      controleFactice.instances++
      controleFactice.options = options
    }
    setReliefActif(actif: boolean) { controleFactice.reliefActif.push(actif) }
    onAdd() { return document.createElement('div') }
    onRemove() { /* noop */ }
  },
}))

vi.mock('maplibre-gl', () => {
  class MockMap {
    on(event: string, a: unknown, b?: unknown) {
      const handler = (typeof a === 'function' ? a : b) as (() => void) | undefined
      if (handler && event === 'load') setTimeout(() => handler(), 0)
      // backlog-carte-orientation-nord-inclinaison : `pitchstart` (règle B) et `moveend` (cible
      // de pitch) sont rejoués par les tests ; `load` garde son comportement.
      else if (handler) (ecouteurs[event] ??= []).push(handler as (e?: unknown) => void)
      return this
    }
    once(event: string, handler: () => void) {
      if (event !== 'styledata' && handler) setTimeout(() => handler(), 0)
      return this
    }
    off() { return this }
    // backlog-mobile-8 : `replierAttributionAuPremierGeste` cherche le contrôle d'attribution dans le conteneur.
    getContainer() { return document.createElement('div') }
    addControl(_c: unknown, position?: string) { positionsControles.push(position); return this }
    addSource() { return this }
    getSource() { return undefined }
    addLayer() { return this }
    getLayer() { return undefined }
    removeLayer() { return this }
    removeSource() { return this }
    setLayoutProperty() { /* noop */ }
    setPaintProperty() { /* noop */ }
    setFilter() { /* noop */ }
    setStyle() { /* noop */ }
    isStyleLoaded() { return true }
    getZoom() { return 5 }
    getBounds() {
      return { getWest: () => 1, getSouth: () => 2, getEast: () => 3, getNorth: () => 4 }
    }
    getCanvas() { return { style: {} } }
    getTerrain() { return null }
    setTerrain() { /* noop */ }
    getPitch() { return pitchCourant }
    easeTo({ pitch }: { pitch?: number }) {
      if (pitch !== undefined) { pitchCourant = pitch; mouvements.push(pitch) }
    }
    jumpTo({ pitch }: { pitch?: number }) {
      if (pitch !== undefined) { pitchCourant = pitch; mouvements.push(pitch) }
    }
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

describe('Map — le relief 3D emprunte la caméra et la rend', () => {
  beforeEach(() => {
    mouvements.length = 0
    pitchCourant = 0
    storeState.terrain3d = false
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('redresse la caméra au décochage, sur le pitch d’avant activation', async () => {
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)
    await waitFor(() => expect(mouvements).toEqual([]))

    // Activation : le relief incline, et mémorise qu'il a emprunté 0°.
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(mouvements).toEqual([TERRAIN_PITCH]))

    // Décochage : il rend ce qu'il a pris. C'est le défaut corrigé.
    storeState.terrain3d = false
    rerender(<Map />)
    await waitFor(() => expect(mouvements).toEqual([TERRAIN_PITCH, 0]))
    expect(pitchCourant).toBe(0)
  })

  it('rend le pitch INITIAL, pas 0, quand le visiteur était déjà légèrement incliné', async () => {
    pitchCourant = 20
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)

    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(mouvements).toEqual([TERRAIN_PITCH]))

    storeState.terrain3d = false
    rerender(<Map />)
    await waitFor(() => expect(mouvements).toEqual([TERRAIN_PITCH, 20]))
  })

  it('ne touche à RIEN quand il n’a pas emprunté la caméra (pitch déjà ≥ TERRAIN_PITCH)', async () => {
    pitchCourant = 70
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)

    // Activation : on n'ABAISSE jamais un pitch supérieur — donc aucun emprunt.
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(mouvements).toEqual([]))

    // Décochage : rien à rendre, la caméra du visiteur reste la sienne.
    storeState.terrain3d = false
    rerender(<Map />)
    await new Promise((r) => setTimeout(r, 20))
    expect(mouvements).toEqual([])
    expect(pitchCourant).toBe(70)
  })
})

// ─── L'estompage IGN : un relief à plat (story backlog-fonds-libres-9-estompage-ign, AC6) ─────
describe('Map : l\'estompage n\'emprunte pas la caméra', () => {
  beforeEach(() => {
    mouvements.length = 0
    pitchCourant = 0
    storeState.terrain3d = false
    storeState.layersConfig = {
      enabled: true,
      blocks: ['terrain3d'],
      defaults: { buildings3d: false, terrain3d: false },
      relief: 'ign-estompage',
    }
  })

  afterEach(() => {
    storeState.layersConfig = null
    vi.clearAllMocks()
  })

  it('ni à l\'activation, ni au décochage : le pitch reste celui du visiteur', async () => {
    pitchCourant = 20
    const { default: Map } = await import('../Map')
    const { rerender } = render(<Map />)

    storeState.terrain3d = true
    rerender(<Map />)
    await new Promise((r) => setTimeout(r, 20))
    expect(mouvements).toEqual([])

    storeState.terrain3d = false
    rerender(<Map />)
    await new Promise((r) => setTimeout(r, 20))
    expect(mouvements).toEqual([])
    expect(pitchCourant).toBe(20)
  })
})

// ─── « Remettre à plat » et l'emprunt du relief (story backlog-carte-orientation-nord-inclinaison) ───
describe('Map : le contrôle d\'orientation, le relief et l\'emprunt', () => {
  const setTerrain3D = vi.fn()

  beforeEach(() => {
    mouvements.length = 0
    pitchCourant = 0
    positionsControles.length = 0
    for (const k of Object.keys(ecouteurs)) delete ecouteurs[k]
    controleFactice.instances = 0
    controleFactice.options = null
    controleFactice.reliefActif.length = 0
    storeState.terrain3d = false
    storeState.layersConfig = null
    Object.assign(storeState, { setTerrain3D })
  })

  afterEach(() => {
    storeState.layersConfig = null
    vi.clearAllMocks()
  })

  async function monterCarte() {
    const { default: Map } = await import('../Map')
    const rendu = render(<Map />)
    await waitFor(() => expect(controleFactice.options).not.toBeNull())
    return rendu
  }

  it('AC17 : monté une fois, en haut à droite, même quand la carte se re-rend', async () => {
    const { rerender } = await monterCarte()
    const { default: Map } = await import('../Map')
    rerender(<Map />)
    rerender(<Map />)
    expect(controleFactice.instances).toBe(1)
    expect(positionsControles.filter((p) => p === 'top-right')).toHaveLength(1)
  })

  it('AC18 : « Remettre à plat » décoche un relief qui incline, et le décochage ne réincline pas', async () => {
    pitchCourant = 20
    const { rerender } = await monterCarte()
    const { default: Map } = await import('../Map')
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(mouvements).toEqual([TERRAIN_PITCH]))

    controleFactice.options!.onRemiseAPlat()
    expect(setTerrain3D).toHaveBeenCalledWith(false)
    expect(storeState.show3D).toBe(false)

    // Le store applique le décochage : l'emprunt (20°) a été vidé, rien n'est rendu.
    storeState.terrain3d = false
    rerender(<Map />)
    await new Promise((r) => setTimeout(r, 20))
    expect(mouvements).toEqual([TERRAIN_PITCH])
  })

  it('AC18 : sans relief coché, le rappel ne décoche rien', async () => {
    await monterCarte()
    controleFactice.options!.onRemiseAPlat()
    expect(setTerrain3D).not.toHaveBeenCalled()
  })

  it('AC19 : l\'estompage se lit à plat, « Remettre à plat » ne le décoche pas', async () => {
    storeState.layersConfig = {
      enabled: true,
      blocks: ['terrain3d'],
      defaults: { buildings3d: false, terrain3d: false },
      relief: 'ign-estompage',
    }
    const { rerender } = await monterCarte()
    const { default: Map } = await import('../Map')
    storeState.terrain3d = true
    rerender(<Map />)
    controleFactice.options!.onRemiseAPlat()
    expect(setTerrain3D).not.toHaveBeenCalled()
  })

  it('AC20 : un geste du visiteur sur l\'inclinaison annule l\'emprunt', async () => {
    pitchCourant = 20
    const { rerender } = await monterCarte()
    const { default: Map } = await import('../Map')
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(mouvements).toEqual([TERRAIN_PITCH]))

    // Le visiteur se met à plat à la main : un événement né d'un geste porte `originalEvent`.
    emettre('pitchstart', { originalEvent: new MouseEvent('mousedown') })
    pitchCourant = 0

    storeState.terrain3d = false
    rerender(<Map />)
    await new Promise((r) => setTimeout(r, 20))
    expect(mouvements).toEqual([TERRAIN_PITCH])
    expect(pitchCourant).toBe(0)
  })

  it('AC20, contre-épreuve : une manœuvre programmatique (sans originalEvent) n\'annule rien', async () => {
    pitchCourant = 20
    const { rerender } = await monterCarte()
    const { default: Map } = await import('../Map')
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(mouvements).toEqual([TERRAIN_PITCH]))

    emettre('pitchstart', {})

    storeState.terrain3d = false
    rerender(<Map />)
    await waitFor(() => expect(mouvements).toEqual([TERRAIN_PITCH, 20]))
  })

  it('AC22 : la carte pousse au contrôle si un relief qui incline est actif', async () => {
    const { rerender } = await monterCarte()
    const { default: Map } = await import('../Map')
    expect(controleFactice.reliefActif.at(-1)).toBe(false)

    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(controleFactice.reliefActif.at(-1)).toBe(true))

    storeState.terrain3d = false
    rerender(<Map />)
    await waitFor(() => expect(controleFactice.reliefActif.at(-1)).toBe(false))
  })

  it('AC22 : l\'estompage actif n\'est pas un relief qui incline', async () => {
    storeState.layersConfig = {
      enabled: true,
      blocks: ['terrain3d'],
      defaults: { buildings3d: false, terrain3d: false },
      relief: 'ign-estompage',
    }
    storeState.terrain3d = true
    await monterCarte()
    await new Promise((r) => setTimeout(r, 20))
    expect(controleFactice.reliefActif).not.toContain(true)
  })

  it('D6 : la cible de pitch du relief est exposée pendant l\'animation, et oubliée au moveend', async () => {
    const { rerender } = await monterCarte()
    const { default: Map } = await import('../Map')
    expect(controleFactice.options!.pitchCible()).toBeNull()
    storeState.terrain3d = true
    rerender(<Map />)
    await waitFor(() => expect(mouvements).toEqual([TERRAIN_PITCH]))
    expect(controleFactice.options!.pitchCible()).toBe(TERRAIN_PITCH)
    emettre('moveend')
    expect(controleFactice.options!.pitchCible()).toBeNull()
  })
})
