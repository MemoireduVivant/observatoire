// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-vivant-plancher-dezoom-admin`. **AC7 : le recul réglé par le tenant arrive
 * jusqu'au geste.** Sonde = une surface minimale qui fait exactement ce que font les cinq
 * représentations (`const minZoom = useMinZoom()` passé à `usePanZoom`), montée sous un
 * `ZoomBoundsProvider` ou hors de lui.
 *
 * ⚠️ Le viewport est SERVI (`clientWidth`/`clientHeight` stubés) et le contenu a la taille du cadre,
 * gouttière nulle : le fit vaut exactement 1, donc la butée lue est le recul lui-même.
 */
import React from 'react'
import { render, fireEvent, cleanup, renderHook } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { usePanZoom } from '@/hooks/usePanZoom'
import { DEFAULT_MIN_ZOOM, type StoredMaxZooms } from '@/lib/especes/zoomLimits'
import { ZoomBoundsProvider, useMaxZoom, useMinZoom } from '../ZoomBoundsContext'

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

const VW = 1000
const VH = 1000

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => VW })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => VH })
})

afterEach(() => {
  cleanup()
  // @ts-expect-error — retrait des getters posés sur le prototype
  delete HTMLElement.prototype.clientWidth
  // @ts-expect-error — idem
  delete HTMLElement.prototype.clientHeight
})

type Sonde = { scale: number; fit: number | null }

function Surface({ sonde }: { sonde: Sonde }) {
  const minZoom = useMinZoom()
  const r = usePanZoom({ contentWidth: VW, contentHeight: VH, fitPadding: 0, resetKey: 'k', minZoom })
  sonde.scale = r.state.scale
  sonde.fit = r.fitScale
  return <div ref={r.viewportRef} data-testid="viewport" {...r.pointerHandlers} />
}

/** Monte la surface, recule de 50 crans de molette, rend l'échelle atteinte. */
function reculerAuMaximum(provider?: { maxZooms?: StoredMaxZooms; minZoom?: number }): number {
  const sonde: Sonde = { scale: NaN, fit: null }
  const surface = <Surface sonde={sonde} />
  const { getByTestId } = render(
    provider === undefined ? (
      surface
    ) : (
      <ZoomBoundsProvider maxZooms={provider.maxZooms ?? {}} minZoom={provider.minZoom}>
        {surface}
      </ZoomBoundsProvider>
    )
  )
  expect(sonde.fit).toBe(1)
  const viewport = getByTestId('viewport')
  for (let i = 0; i < 50; i++) fireEvent.wheel(viewport, { deltaY: 100, clientX: VW / 2, clientY: VH / 2 })
  return sonde.scale
}

describe('AC7 — le recul du tenant borne la molette', () => {
  it('⭐ `minZoom={1}` : la molette vers l’arrière ne descend pas sous le fit', () => {
    expect(reculerAuMaximum({ minZoom: 1 })).toBeCloseTo(1, 10)
  })

  it('⭐ `minZoom={0.5}` : le plancher vaut la moitié du fit', () => {
    expect(reculerAuMaximum({ minZoom: 0.5 })).toBeCloseTo(0.5, 10)
  })

  it('hors provider ⇒ ×0,75', () => {
    expect(reculerAuMaximum()).toBeCloseTo(DEFAULT_MIN_ZOOM, 10)
  })

  it('provider sans `minZoom` (instance vierge) ⇒ ×0,75', () => {
    expect(reculerAuMaximum({ maxZooms: { tree: 4 } })).toBeCloseTo(DEFAULT_MIN_ZOOM, 10)
  })

  it('valeur hors liste arrivée par le contexte (SQL à la main) ⇒ ×0,75, jamais arrondie', () => {
    expect(reculerAuMaximum({ minZoom: 0.6 })).toBeCloseTo(DEFAULT_MIN_ZOOM, 10)
  })
})

describe('AC7 — les deux bornes voyagent ensemble sans se mélanger', () => {
  it('`useMinZoom` et `useMaxZoom` lisent chacune la leur sous le même provider', () => {
    const { result } = renderHook(() => ({ min: useMinZoom(), max: useMaxZoom('tree') }), {
      wrapper: ({ children }) => (
        <ZoomBoundsProvider maxZooms={{ tree: 16 }} minZoom={1}>
          {children}
        </ZoomBoundsProvider>
      ),
    })
    expect(result.current).toEqual({ min: 1, max: 16 })
  })
})
