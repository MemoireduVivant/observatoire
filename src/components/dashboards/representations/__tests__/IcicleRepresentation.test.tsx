// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-5 — `IcicleRepresentation` (wrapper CONTRACT-NATIVE, enregistré id `icicle`). Prouve
 * en jsdom : SVG `aria-hidden`, clic → `onFilterNode`, toggle → `null`, hover → tooltip overlay
 * (« X espèces observées »), bucket Inconnu non cliquable, `onNavigateSpecies` JAMAIS émis.
 *
 * ⚠️ jsdom ne donne ni `clientWidth`/`clientHeight` (→ 0) ni `ResizeObserver` : on les STUBBE pour
 * que `PartitionChart` reçoive une taille non nulle et rende des rectangles interactifs.
 */
import React from 'react'
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { render, fireEvent, screen } from '@testing-library/react'
import IcicleRepresentation from '../IcicleRepresentation'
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
  overrides: Partial<React.ComponentProps<typeof IcicleRepresentation>> = {},
  { racineVue }: { racineVue?: SupraCoord } = {}
) {
  const onFilterNode = vi.fn()
  const onNavigateSpecies = vi.fn()
  const onHover = vi.fn()
  const repr = (
    <IcicleRepresentation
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

describe('IcicleRepresentation — rendu SVG a11y', () => {
  it('rend un SVG aria-hidden (backbone a11y = table, pas ce SVG)', () => {
    const { container } = renderRepr()
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('aria-hidden')).toBe('true')
  })

  /**
   * ⚠️ **Story 26-7 (AC-7f) — cette sonde était AVEUGLE et verte.** Elle ne interrogeait que
   * `[tabindex]` : **un `<button>` nu n'a pas d'attribut `tabindex`**, il passait donc à travers.
   * Les boutons du fil d'Ariane, focusables sous `aria-hidden="true"` depuis
   * `backlog-especes-repr-polish`, étaient une violation WCAG 4.1.2 qu'aucun test ne voyait — le
   * motif « échec muet » que l'Epic 26 chasse partout.
   *
   * La sonde durcie énumère les focusables NATURELS en plus de l'attribut explicite. Elle est
   * exercée DEUX fois : en vue complète, et surtout **en vue drillée** (le fil d'Ariane n'existe
   * qu'après un re-root — c'est là, et seulement là, que le défaut se voyait).
   */
  const FOCUSABLES = 'button, a[href], input, select, textarea, [tabindex]'

  it('aucun focusable sous aria-hidden (WCAG 4.1.2) — vue complète', () => {
    const { container } = renderRepr()
    // ⚠️ **Assertion EXPLICITE sur zéro, pas un `forEach` sur une liste vide** (code-review 26-7).
    // En vue complète il n'existe aucun focusable (fil d'Ariane absent, cluster absent au fit, chip
    // sans bouton) : le `forEach` n'itérait sur rien et le test était *vacuously true* — il serait
    // resté vert avec une faute de frappe dans `FOCUSABLES`. C'est exactement le défaut que cette
    // story corrige ailleurs ; il ne peut pas survivre ici.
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

  it('rend des rectangles (un par nœud rendu, racine Vivant exclue)', () => {
    const { container } = renderRepr()
    // 2 règnes + 2 phylums + 2 classes + 2 ordres + 3 familles = 11 nœuds (Vivant exclu).
    expect(container.querySelectorAll('rect').length).toBeGreaterThan(0)
  })
})

describe('IcicleRepresentation — cross-filter (miroir strict table)', () => {
  it('clic sur un nœud → onFilterNode(SupraCoord) ; onNavigateSpecies JAMAIS émis', () => {
    const { container, onFilterNode, onNavigateSpecies } = renderRepr()
    const g = container.querySelector('[data-node-key="regne:Animalia"]')!
    fireEvent.click(g)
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

describe('IcicleRepresentation — hover + tooltip', () => {
  it('survol → onHover(coord) + tooltip « espèces observées »', () => {
    const { container, onHover } = renderRepr()
    const g = container.querySelector('[data-node-key="regne:Animalia"]')!
    fireEvent.mouseEnter(g, { clientX: 50, clientY: 50 })
    expect(onHover).toHaveBeenCalledWith({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
    // Tooltip overlay : Animalia = 2 espèces (Turdidae + Corvidae).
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
 * Story 26-7 (AC-7b) — **la ligne de geste dit la vérité, ou ne dit rien.** Le tooltip ne porte le
 * hint que sur un nœud FORABLE : sur une famille (feuille) le double-clic ne fait rien, l'annoncer
 * serait un mensonge. Le prédicat consommé ici est le MÊME que le gate du double-clic (D2), donc
 * promesse et comportement ne peuvent pas diverger.
 */
describe('IcicleRepresentation — ligne de geste au tooltip (AC-7b)', () => {
  it('survol d’un nœud FORABLE (règne) → ligne de geste présente', () => {
    const { container } = renderRepr()
    fireEvent.mouseEnter(container.querySelector('[data-node-key="regne:Animalia"]')!, { clientX: 50, clientY: 50 })
    expect(screen.getByTestId('repr-tooltip-hint').textContent).toMatch(/double-clic/i)
  })

  it('survol d’une FAMILLE (feuille, non forable) → ligne ABSENTE', () => {
    const { container } = renderRepr()
    fireEvent.mouseEnter(container.querySelector('[data-node-key="famille:Turdidae"]')!, { clientX: 50, clientY: 50 })
    expect(screen.getByText(/espèces? observées?/)).toBeInTheDocument() // le tooltip est bien là…
    expect(screen.queryByTestId('repr-tooltip-hint')).toBeNull() // …mais sans promesse mensongère
  })
})

/**
 * Story 26-7 (volet B, AC-7e) — le cluster de bout en bout, sur le vrai viewport : absent au repos,
 * présent après un cran de molette, et « recadrer » qui ramène au cadre **SANS** perdre le niveau
 * drillé (`reset()` recadre la VUE ; le retour de NIVEAU est le fil d'Ariane PRINCIPAL, et lui seul).
 */
describe('IcicleRepresentation — cluster de zoom (AC-7e)', () => {
  const viewportOf = (container: HTMLElement) => container.querySelector('.overflow-hidden')!

  it('au repos (fit) → aucun cluster rendu', () => {
    const { container } = renderRepr()
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
  })

  // ⛔ RETOURNÉ par `backlog-especes-vue-derivee-du-filtre-1` (M7) : le « niveau drillé » ne se lit
  // plus au fil secondaire (retiré), il se lit au DESSIN, la racine reste omise, ses descendants
  // restent seuls à l'écran après le recadrage.
  it('après un cran de molette → cluster présent ; « recadrer » ramène au cadre SANS toucher à la racine de vue', () => {
    const { container } = renderRepr({}, { racineVue: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' } })
    expect(container.querySelector('[data-node-key="regne:Animalia"]')).toBeNull()
    expect(container.querySelector('[data-node-key="phylum:Chordata"]')).not.toBeNull()

    fireEvent.wheel(viewportOf(container), { deltaY: -100, clientX: 300, clientY: 200 })
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'recadrer', hidden: true }))
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull() // retour au cadre
    expect(container.querySelector('[data-node-key="regne:Animalia"]')).toBeNull() // racine INTACTE
    expect(container.querySelector('[data-node-key="phylum:Chordata"]')).not.toBeNull()
  })

})

describe('IcicleRepresentation — robustesse', () => {
  it('catalogue vide → aucun rect, aucun crash', () => {
    const empty: HierarchySource = { speciesData: new Map(), observedCdRefs: new Set(), cdRefByNode: new Map() }
    const { container } = renderRepr({ source: empty })
    expect(container.querySelectorAll('rect')).toHaveLength(0)
  })
})

/**
 * Story 26-0 (AC-0a) — **verrou du correctif T2** : `usePanZoom` mesure le viewport en
 * `clientWidth`/`clientHeight` (LAYOUT), et non plus en `getBoundingClientRect()` (post-transform).
 *
 * ⚠️ Ce fichier est le SEUL endroit où ce correctif est exerçable, et c'est un accident heureux :
 * les stubs `beforeAll` ci-dessus posent `clientWidth = 600` / `clientHeight = 400` sur
 * `HTMLElement.prototype`, tandis que `getBoundingClientRect()` reste à `0` en jsdom. Le contenu
 * (`containerRef` d'`IcicleRepresentation`) et le viewport (`viewportRef` de `PanZoomViewport`)
 * mesurent donc **la même boîte 600×400**, exactement comme en navigateur.
 *
 * Conséquence : `computeFitWhole(600, 400, 600, 400)` s'exécute et rend `scale(0.94)`.
 * AVANT le correctif, le viewport valait `0×0` (rect jsdom) ⇒ l'effet de fit sortait en
 * early-return et le transform restait figé sur l'état initial `scale(minScale)`, `translate(0,0)`.
 * **Un revert des 2 lignes de `usePanZoom` fait donc rougir ce test** — ce qui n'était le cas
 * d'aucun test avant celui-ci (le garde-fou d'AC-0e ne surveille qu'une classe CSS).
 */
describe('IcicleRepresentation — fit du cadre (story 26-0, AC-0a)', () => {
  it('le contenu est cadré à 0,94 du viewport (mesure de LAYOUT des deux côtés)', () => {
    const { container } = renderRepr()
    // Enfant direct du viewport `PanZoomViewport` : c'est lui qui porte le transform pan/zoom.
    const scaled = container.querySelector('[style*="transform-origin"]') as HTMLElement | null
    expect(scaled).toBeTruthy()
    // 600×400 de chaque côté ⇒ scale = 0,94 pile ; tx = (600 − 564)/2 = 18 ; ty = (400 − 376)/2 = 12.
    expect(scaled!.style.transform).toBe('translate(18px, 12px) scale(0.94)')
  })
})
