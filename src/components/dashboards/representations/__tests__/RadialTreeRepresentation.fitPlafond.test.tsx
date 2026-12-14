// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-couronne-labels-4` (AC4, AC5) : **le cadrage sans coupure réduit le rayon de
 * layout, jamais l'échelle** (D4-3), et il ne bouge pas au filtre en mode atténuer (D4-5).
 *
 * ⭐ **Pourquoi le fit doit rester 1.** Le plafond de zoom du tenant
 * (`representations_config.radial.max_zoom`) est RELATIF au fit (`maxScaleFor = fit × max_zoom`,
 * story 26-14). La Couronne règle `fitPadding = 0` et donne au viewport la boîte entière
 * (`contentWidth/Height = size`) : son fit vaut exactement 1, son plafond relatif égale donc sa
 * valeur absolue, et c'est ce que l'admin a réglé en regardant l'écran. Si l'on avait réservé la
 * place des noms en agrandissant le contenu (ou par une gouttière de fit), le fit tomberait sous 1 et
 * le plafond absolu de TOUTES les instances baisserait d'autant, en silence : aucun écran admin ne le
 * montrerait, et `max_zoom = 8` ne voudrait plus dire « ×8 ».
 */
import React from 'react'
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import RadialTreeRepresentation from '../RadialTreeRepresentation'
import type { HierarchySource } from '../types'
import { SOURCE_HERPETO } from './fixtures/couronneHerpeto'
import { computeFitWhole } from '@/lib/panZoomMath'
import { DEFAULT_MAX_ZOOM_BY_REPR, maxScaleFor } from '@/lib/especes/zoomLimits'

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))
vi.mock('@/hooks/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => true }))

/** Props reçues par le viewport, au dernier rendu. */
const capture = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }))
vi.mock('@/components/dashboards/PanZoomViewport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/dashboards/PanZoomViewport')>()
  return {
    ...actual,
    default: (props: Record<string, unknown> & { children: React.ReactNode }) => {
      capture.props = props
      return <div data-testid="viewport">{props.children}</div>
    },
  }
})

const taille = vi.hoisted(() => ({ w: 0, h: 0 }))
let descW: PropertyDescriptor | undefined
let descH: PropertyDescriptor | undefined
beforeAll(() => {
  descW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  descH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => taille.w })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => taille.h })
})
afterAll(() => {
  if (descW) Object.defineProperty(HTMLElement.prototype, 'clientWidth', descW)
  if (descH) Object.defineProperty(HTMLElement.prototype, 'clientHeight', descH)
})
afterEach(cleanup)

function monter(source: HierarchySource, w: number, h: number) {
  taille.w = w
  taille.h = h
  return render(
    <RadialTreeRepresentation source={source} activeSelection={null} onFilterNode={() => {}} onNavigateSpecies={() => {}} />
  )
}

/** Rayon du layout, lu sur le DOM : la distance au centre du nœud le plus éloigné. */
function rayon(container: HTMLElement): number {
  return Math.max(
    ...Array.from(container.querySelectorAll('circle')).map((c) =>
      Math.hypot(Number(c.getAttribute('cx')), Number(c.getAttribute('cy')))
    )
  )
}

describe('AC4 : fit et plafond intacts (D4-3)', () => {
  for (const [w, h] of [[1280, 800], [1920, 1080], [390, 844]] as const) {
    it(`${w} × ${h} : le fit vaut 1, le plafond absolu égale max_zoom`, () => {
      const { container } = monter(SOURCE_HERPETO, w, h)
      const p = capture.props!
      // Le contenu est la boîte, pas le disque réduit : aucune réserve par l'échelle.
      expect(p.contentWidth).toBe(w)
      expect(p.contentHeight).toBe(h)
      expect(p.fitPadding).toBe(0)
      // Le viewport mesure la même boîte que le conteneur de la Couronne.
      const fit = computeFitWhole(w, h, w, h, 0.15, Number.POSITIVE_INFINITY, p.fitPadding as number).scale
      expect(fit).toBe(1)
      expect(maxScaleFor(fit, p.maxZoom as number)).toBe(DEFAULT_MAX_ZOOM_BY_REPR.radial)
      // Non-vacuité : la place des noms a bien été prise sur le RAYON.
      const disque = Math.min(w - 20, h - 20) / 2
      expect(rayon(container)).toBeLessThan(disque - 1)
    })
  }
})

describe('AC5 : stabilité en mode atténuer (D4-5)', () => {
  it('deux filtres différents sous la même racine rendent le même rayon', () => {
    const cles = [...SOURCE_HERPETO.observedCdRefs]
    const filtre = (garder: (i: number) => boolean): HierarchySource => ({
      ...SOURCE_HERPETO,
      filtrage: { mode: 'griser', selection: new Set(cles.filter((_, i) => garder(i))) },
    })
    const sans = rayon(monter(SOURCE_HERPETO, 1280, 800).container)
    cleanup()
    const a = rayon(monter(filtre((i) => i % 2 === 0), 1280, 800).container)
    cleanup()
    const { container } = monter(filtre((i) => i < 5), 1280, 800)
    const b = rayon(container)
    // Non-vacuité : le second filtre éteint bien des nœuds, le dessin a changé.
    expect(container.querySelectorAll('[data-etat="eteint"]').length).toBeGreaterThan(0)
    expect(a).toBe(sans)
    expect(b).toBe(sans)
  })
})
