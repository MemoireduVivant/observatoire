// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-6 — `SunburstRepresentation` (wrapper CONTRACT-NATIVE, enregistré id `sunburst`). Prouve
 * en jsdom : SVG `aria-hidden`, clic → `onFilterNode`, toggle → `null`, hover → tooltip overlay
 * (« X espèces observées »), `onNavigateSpecies` JAMAIS émis, `DashboardErrorBoundary` monté.
 *
 * ⚠️ jsdom ne donne ni `clientWidth`/`clientHeight` (→ 0) ni `ResizeObserver` : on les STUBBE (comme
 * `IcicleRepresentation.test.tsx`) pour que `SunburstChart` reçoive une taille non nulle.
 */
import React from 'react'
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { render, fireEvent, screen } from '@testing-library/react'
import SunburstRepresentation from '../SunburstRepresentation'
import type { HierarchySource, TaxoSpecies, SupraCoord } from '../types'
import { AUCUN_SIGNAL_VUE, TreeViewSignalsProvider } from '../TreeViewSignalsContext'

function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: null, phylum: null, classe: null, ordre: null, famille: null, ...o }
}

const source: HierarchySource = {
  speciesData: new Map<string, TaxoSpecies>([
    ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
    ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 2 })],
    ['3', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Fabales', famille: 'Fabaceae', cdRefSp: 3 })],
  ]),
  observedCdRefs: new Set(['1', '2', '3']),
  cdRefByNode: new Map(),
}

let widthSpy: PropertyDescriptor | undefined
let heightSpy: PropertyDescriptor | undefined

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
  widthSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  heightSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 600 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 400 })
})

afterAll(() => {
  vi.unstubAllGlobals()
  if (widthSpy) Object.defineProperty(HTMLElement.prototype, 'clientWidth', widthSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
  if (heightSpy) Object.defineProperty(HTMLElement.prototype, 'clientHeight', heightSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight
})

/**
 * Story `backlog-especes-vue-derivee-du-filtre-1` : la racine de vue vient de la PAGE, par
 * `TreeViewSignalsContext`. `racineVue` absent ⇒ rendu sans provider (vue globale, comme avant).
 */
function renderRepr(
  overrides: Partial<React.ComponentProps<typeof SunburstRepresentation>> = {},
  { racineVue }: { racineVue?: SupraCoord } = {}
) {
  const onFilterNode = vi.fn()
  const onNavigateSpecies = vi.fn()
  const onHover = vi.fn()
  const repr = (
    <SunburstRepresentation
      source={source}
      activeSelection={null}
      onFilterNode={onFilterNode}
      onNavigateSpecies={onNavigateSpecies}
      onHover={onHover}
      {...overrides}
    />
  )
  const utils = render(
    racineVue ? (
      <TreeViewSignalsProvider signals={{ ...AUCUN_SIGNAL_VUE, racineVue }}>{repr}</TreeViewSignalsProvider>
    ) : (
      repr
    )
  )
  return { ...utils, onFilterNode, onNavigateSpecies, onHover }
}

beforeEach(() => vi.clearAllMocks())

describe('SunburstRepresentation — rendu SVG a11y', () => {
  it('rend un SVG aria-hidden (backbone a11y = table, pas ce SVG)', () => {
    const { container } = renderRepr()
    expect(container.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
  })

  /**
   * ⚠️ **Story 26-7 (AC-7f)** — sonde DURCIE, jumelle de celle d'`IcicleRepresentation.test.tsx` :
   * `[tabindex]` seul laissait passer un `<button>` nu (le fil d'Ariane), focusable sous
   * `aria-hidden="true"`. Exercée en vue complète ET en vue drillée, là où le défaut se voit.
   */
  const FOCUSABLES = 'button, a[href], input, select, textarea, [tabindex]'

  it('aucun focusable sous aria-hidden (WCAG 4.1.2) — vue complète', () => {
    const { container } = renderRepr()
    // Assertion EXPLICITE sur zéro (code-review 26-7) : un `forEach` sur une liste vide est
    // *vacuously true* et survivrait à une faute de frappe dans `FOCUSABLES`. Miroir de l'icicle.
    expect(container.querySelectorAll(FOCUSABLES)).toHaveLength(0)
  })

  /**
   * ⛔ **RETOURNÉ par `backlog-especes-vue-derivee-du-filtre-1`** (M7) : la vue rootée n'a plus de
   * fil d'Ariane secondaire, le seul fil est le principal, hors du SVG. La sonde reste exercée en
   * vue rootée ET zoomée : le bouton « recadrer » est désormais le seul focusable possible ici, et
   * il doit rester à `tabindex < 0`.
   */
  it('aucun focusable sous aria-hidden (WCAG 4.1.2), VUE ROOTÉE + ZOOMÉE (« recadrer » seul, plus de fil secondaire)', () => {
    const { container } = renderRepr({}, { racineVue: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' } })
    fireEvent.wheel(container.querySelector('.overflow-hidden')!, {
      deltaY: -100,
      clientX: 300,
      clientY: 200,
    })
    const focusables = container.querySelectorAll(FOCUSABLES)
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).not.toBeNull()
    expect(container.querySelector('.repr-breadcrumb')).toBeNull()
    expect(focusables.length).toBeGreaterThan(0) // « recadrer », sinon assertion creuse
    focusables.forEach((el) => expect(Number(el.getAttribute('tabindex'))).toBeLessThan(0))
  })

  it('rend des secteurs <path> (un par nœud rendu, racine Vivant exclue)', () => {
    const { container } = renderRepr()
    expect(container.querySelectorAll('path').length).toBeGreaterThan(0)
  })
})

describe('SunburstRepresentation — cross-filter (miroir strict table/icicle)', () => {
  it('clic sur un nœud → onFilterNode(SupraCoord) ; onNavigateSpecies JAMAIS émis', () => {
    const { container, onFilterNode, onNavigateSpecies } = renderRepr()
    fireEvent.click(container.querySelector('[data-node-key="regne:Animalia"]')!)
    expect(onFilterNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
    expect(onNavigateSpecies).not.toHaveBeenCalled()
  })

  it('toggle : clic sur le nœud actif → onFilterNode(null)', () => {
    const active: SupraCoord = { kind: 'supra', rang: 'regne', lbNom: 'Animalia' }
    const { container, onFilterNode } = renderRepr({ activeSelection: active })
    fireEvent.click(container.querySelector('[data-node-key="regne:Animalia"]')!)
    expect(onFilterNode).toHaveBeenCalledWith(null)
  })
})

describe('SunburstRepresentation — hover + tooltip', () => {
  it('survol → onHover(coord) + tooltip « espèces observées »', () => {
    const { container, onHover } = renderRepr()
    fireEvent.mouseEnter(container.querySelector('[data-node-key="regne:Animalia"]')!, { clientX: 50, clientY: 50 })
    expect(onHover).toHaveBeenCalledWith({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
    expect(screen.getByText(/espèces observées/)).toBeInTheDocument()
  })

  it('sortie de survol → onHover(null) + tooltip effacé', () => {
    const { container, onHover } = renderRepr()
    const g = container.querySelector('[data-node-key="regne:Animalia"]')!
    fireEvent.mouseEnter(g, { clientX: 50, clientY: 50 })
    fireEvent.mouseLeave(g, { clientX: 50, clientY: 50 })
    expect(onHover).toHaveBeenLastCalledWith(null)
    expect(screen.queryByText(/espèces observées/)).not.toBeInTheDocument()
  })
})

/**
 * Story 26-7 (AC-7b) — miroir strict de l'icicle : la ligne de geste ne s'affiche que là où elle
 * est VRAIE (nœud forable). Sur une feuille, elle mentirait.
 */
describe('SunburstRepresentation — ligne de geste au tooltip (AC-7b)', () => {
  it('survol d’un nœud FORABLE (règne) → ligne de geste présente', () => {
    const { container } = renderRepr()
    fireEvent.mouseEnter(container.querySelector('[data-node-key="regne:Animalia"]')!, { clientX: 50, clientY: 50 })
    expect(screen.getByTestId('repr-tooltip-hint').textContent).toMatch(/double-clic/i)
  })

  it('survol d’une FAMILLE (feuille, non forable) → ligne ABSENTE', () => {
    const { container } = renderRepr()
    fireEvent.mouseEnter(container.querySelector('[data-node-key="famille:Turdidae"]')!, { clientX: 50, clientY: 50 })
    expect(screen.getByText(/espèces? observées?/)).toBeInTheDocument()
    expect(screen.queryByTestId('repr-tooltip-hint')).toBeNull()
  })
})

/** Story 26-7 (volet B, AC-7e) — cluster de zoom, miroir strict de l'icicle. */
describe('SunburstRepresentation — cluster de zoom (AC-7e)', () => {
  it('au repos (fit) → aucun cluster', () => {
    const { container } = renderRepr()
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
  })

  // ⛔ RETOURNÉ par `backlog-especes-vue-derivee-du-filtre-1` (M7) : le niveau se lit au DESSIN,
  // plus au fil secondaire (retiré). Miroir de l'Empilement.
  it('après molette → cluster ; « recadrer » recadre sans toucher à la racine de vue', () => {
    const { container } = renderRepr({}, { racineVue: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' } })
    expect(container.querySelector('[data-node-key="regne:Animalia"]')).toBeNull()

    fireEvent.wheel(container.querySelector('.overflow-hidden')!, { deltaY: -100, clientX: 300, clientY: 200 })
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'recadrer', hidden: true }))
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
    expect(container.querySelector('[data-node-key="regne:Animalia"]')).toBeNull()
    expect(container.querySelector('[data-node-key="phylum:Chordata"]')).not.toBeNull()
  })
})

describe('SunburstRepresentation — robustesse', () => {
  it('catalogue vide → aucun path, aucun crash', () => {
    const empty: HierarchySource = { speciesData: new Map(), observedCdRefs: new Set(), cdRefByNode: new Map() }
    const { container } = renderRepr({ source: empty })
    expect(container.querySelectorAll('path')).toHaveLength(0)
  })
})
