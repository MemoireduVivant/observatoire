// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `<RepartitionMondeMap>` (story 13-4 + backlog-repartition-B, AC-B3/B5).
 *
 * Périmètre testable en jsdom (limites MapLibre, cf. EspeceMap.test) :
 *   - montage **sans crash sur `[]`** (AC3) ;
 *   - région carte `role="region"` + aria-label « présente sur N pays » (story B) ;
 *   - attribution GBIF conservée, note ultramarin SUPPRIMÉE (révision 2026-07-26) ;
 *   - mot banni « observée » absent du bloc (story B, AC-B3).
 * Le rendu MapLibre réel (canvas, fill, liseré) est hors jsdom (validé visuellement).
 * La jauge + ses helpers (`jaugePosition`/`formatPresencePays`) sont testés
 * séparément dans `RepartitionJauge.test.tsx`.
 */
import { vi, describe, it, expect, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, act } from '@testing-library/react'
import RepartitionMondeMap from '../RepartitionMondeMap'
import type { RepartitionPays } from '@/lib/taxonRepartition'

// Mock minimaliste de maplibre-gl pour jsdom — pas de canvas réel (patron EspeceMap.test).
// Capture les options de construction (story 18-19 : `renderWorldCopies:false`) et expose
// des spies `resize`/`fitBounds` pour vérifier le câblage `ResizeObserver`.
const mapCtorOptions: Array<Record<string, unknown>> = []
const resizeSpy = vi.fn()
const fitBoundsSpy = vi.fn()
vi.mock('maplibre-gl', () => {
  class MockMap {
    private handlers: Record<string, (...args: unknown[]) => void> = {}
    resize = resizeSpy
    fitBounds = fitBoundsSpy
    constructor(options: Record<string, unknown>) {
      mapCtorOptions.push(options)
    }
    on(event: string, handler: (...args: unknown[]) => void) {
      if (event === 'load' && handler) setTimeout(() => handler(), 0)
      if (handler) this.handlers[event] = handler
      return this
    }
    getCanvas() {
      return { setAttribute: vi.fn() } as unknown as HTMLCanvasElement
    }
    getLayer() { return undefined }
    setPaintProperty() { /* noop */ }
    remove() { /* noop */ }
  }
  return { default: { Map: MockMap }, Map: MockMap, setWorkerUrl: () => {} }
})

// `ResizeObserver` contrôlable (absent de jsdom) — on capture le callback pour le déclencher.
const resizeObserverCallbacks: ResizeObserverCallback[] = []
class MockResizeObserver {
  constructor(cb: ResizeObserverCallback) {
    resizeObserverCallbacks.push(cb)
  }
  observe() { /* noop */ }
  unobserve() { /* noop */ }
  disconnect() { /* noop */ }
}

beforeEach(() => {
  mapCtorOptions.length = 0
  resizeObserverCallbacks.length = 0
  resizeSpy.mockClear()
  fitBoundsSpy.mockClear()
  vi.stubGlobal('ResizeObserver', MockResizeObserver)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** Flush le `setTimeout(0)` du handler `load` du MockMap (wrappé `act` — setMapReady). */
const flushLoad = () => act(() => new Promise<void>((r) => setTimeout(r, 0)))

const pays = (country_code: string, nb_occ = 1): RepartitionPays => ({ country_code, nb_occ })

describe('<RepartitionMondeMap> — décompte « N pays » (DB8)', () => {
  it('se monte sans crash sur pays=[] (AC3) et rend la jauge à 0', () => {
    expect(() => render(<RepartitionMondeMap pays={[]} nbPays={0} />)).not.toThrow()
    expect(screen.getByTestId('repartition-jauge')).toBeTruthy()
    expect(screen.getByText('0')).toBeTruthy()
  })

  it('rend une région labellisée « présente sur N pays » (AC-B6)', () => {
    render(<RepartitionMondeMap pays={[pays('FR'), pays('BE')]} nbPays={2} />)
    const region = screen.getByRole('region')
    expect(region.getAttribute('aria-label')).toBe(
      'Carte de répartition mondiale, présente sur 2 pays',
    )
  })

  it('dérive nbTerritoires (exclut ZZ) : {FR, ZZ} → « 1 pays », pas 2 (DB8)', () => {
    // nbPays brut = 2, mais ZZ (placeholder GBIF) n'est pas un territoire colorié.
    render(<RepartitionMondeMap pays={[pays('FR'), pays('ZZ')]} nbPays={2} />)
    expect(screen.getByText('1')).toBeTruthy()
    const region = screen.getByRole('region')
    expect(region.getAttribute('aria-label')).toBe(
      'Carte de répartition mondiale, présente sur 1 pays',
    )
  })
})

describe('<RepartitionMondeMap> — attribution + note (story B, AC-B5 révisé)', () => {
  it('affiche l’attribution GBIF (crédit) et un lien vers gbif.org', () => {
    render(<RepartitionMondeMap pays={[pays('FR')]} nbPays={1} />)
    const gbif = screen.getByRole('link', { name: 'GBIF' })
    expect(gbif.getAttribute('href')).toBe('https://www.gbif.org')
    expect(screen.getByText(/Répartition d’après les données d’occurrence/)).toBeTruthy()
  })

  it('n’affiche PLUS la note ultramarin ni l’asymétrie présence/absence (supprimées)', () => {
    const { container } = render(<RepartitionMondeMap pays={[pays('FR')]} nbPays={1} />)
    expect(container.textContent ?? '').not.toMatch(/ultramarin/i)
    expect(container.textContent ?? '').not.toMatch(/absence de couleur/i)
  })
})

describe('<RepartitionMondeMap> — mots bannis absents (story B, AC-B3 révisé)', () => {
  it('« observée » absent du texte du bloc et de l’aria-label', () => {
    const { container } = render(
      <RepartitionMondeMap pays={[pays('FR'), pays('BE'), pays('DE')]} nbPays={3} />,
    )
    expect(container.textContent ?? '').not.toMatch(/observ/i)
    const region = screen.getByRole('region')
    const aria = region.getAttribute('aria-label') ?? ''
    expect(aria).not.toMatch(/observ/i)
  })

  it('aucun dénominateur chiffré (pas de « N/251 » ni « % ») dans le bloc', () => {
    const { container } = render(<RepartitionMondeMap pays={[pays('FR')]} nbPays={1} />)
    expect(container.textContent ?? '').not.toMatch(/\/\s*\d/)
    expect(container.textContent ?? '').not.toContain('%')
  })
})

describe('<RepartitionMondeMap> — globe non répété + resize (story 18-19, AC3/AC5)', () => {
  it('initialise MapLibre avec renderWorldCopies:false (pas de monde dupliqué)', () => {
    render(<RepartitionMondeMap pays={[pays('FR')]} nbPays={1} />)
    expect(mapCtorOptions).toHaveLength(1)
    expect(mapCtorOptions[0]).toMatchObject({ renderWorldCopies: false, interactive: false })
    // Pas de maxBounds : un seul système de cadrage = fitBounds.
    expect(mapCtorOptions[0]).not.toHaveProperty('maxBounds')
  })

  it('câble un ResizeObserver post-load → map.resize() + re-fitBounds au resize', async () => {
    render(<RepartitionMondeMap pays={[pays('FR')]} nbPays={1} />)
    // Le ResizeObserver est créé DANS le handler `load` (setTimeout 0) — on le flush.
    await flushLoad()
    expect(resizeObserverCallbacks).toHaveLength(1)

    // Déclenche un resize du conteneur (hauteur dérivée de la largeur en aspect-[3/2]).
    act(() => resizeObserverCallbacks[0]([], {} as ResizeObserver))
    expect(resizeSpy).toHaveBeenCalledTimes(1)
    expect(fitBoundsSpy).toHaveBeenCalledTimes(1)
  })
})
