// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentType } from 'react'
import type { RepresentationProps, NodeCoord, SupraCoord, HierarchySource, TaxoSpecies } from '../types'
import TaxoTreeTable from '../TaxoTreeTable'
import IcicleRepresentation from '../IcicleRepresentation'
import SunburstRepresentation from '../SunburstRepresentation'
import RadialTreeRepresentation from '../RadialTreeRepresentation'
import TreemapRepresentation from '../TreemapRepresentation'

/**
 * Story 23-2 (AC8) — conformance PARAMÉTRIQUE au contrat `RepresentationProps`. Le squelette
 * 23-1 était VIDE (aucune repr n'adoptait le contrat) ; 23-2 y **inscrit la TABLE**
 * (`TaxoTreeTable`) — 1ᵉʳ consommateur du contrat — et prouve le cross-filter IN/OUT
 * bout-en-bout : `activeSelection` IN reflété (ancêtres dépliés + `aria-current`),
 * `onFilterNode` OUT émis avec le bon `SupraCoord` au clic/Enter, `null` au toggle,
 * `onNavigateSpecies` JAMAIS émis par la table.
 *
 * ⚠️ **Deux listes, deux styles d'assertion (23-5)** : les reprs DOM (`role="tree"`, table)
 * partagent les assertions DOM-tree ci-dessous. Les reprs SVG à AIRE (`icicle`, futures
 * sunburst/treemap/galaxie) sont `aria-hidden` — le backbone a11y reste la TABLE (INV-C) — donc
 * elles s'inscrivent dans une SECONDE liste (`SVG_REPRESENTATIONS_UNDER_CONTRACT`) qui teste le
 * MÊME contrat (IN highlight, OUT `onFilterNode`/toggle/`onNavigateSpecies`-jamais/`onHover`-supra)
 * mais aux termes du SVG (`data-active`, `data-node-key`), pas du `role="tree"`.
 */
function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: null, phylum: null, classe: null, ordre: null, famille: null, ...o }
}
const source: HierarchySource = {
  speciesData: new Map<string, TaxoSpecies>([
    ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
    ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
    ['3', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 3 })],
  ]),
  observedCdRefs: new Set(['1', '2', '3']),
  cdRefByNode: new Map(),
}
const TURDIDAE: SupraCoord = { kind: 'supra', rang: 'famille', lbNom: 'Turdidae' }

const REPRESENTATIONS_UNDER_CONTRACT: Array<{
  name: string
  Component: ComponentType<RepresentationProps>
}> = [{ name: 'TaxoTreeTable', Component: TaxoTreeTable }]

function renderRepr(Component: ComponentType<RepresentationProps>, overrides: Partial<RepresentationProps> = {}) {
  const onFilterNode = vi.fn()
  const onNavigateSpecies = vi.fn()
  const onHover = vi.fn()
  render(
    <Component
      source={source}
      activeSelection={null}
      onFilterNode={onFilterNode}
      onNavigateSpecies={onNavigateSpecies}
      onHover={onHover}
      {...overrides}
    />
  )
  return { onFilterNode, onNavigateSpecies, onHover }
}

beforeEach(() => vi.restoreAllMocks())

describe('RepresentationProps — conformance paramétrique (TABLE inscrite en 23-2)', () => {
  it('exactement une représentation sous contrat en 23-2 (la TABLE)', () => {
    expect(REPRESENTATIONS_UNDER_CONTRACT).toHaveLength(1)
    expect(REPRESENTATIONS_UNDER_CONTRACT[0].name).toBe('TaxoTreeTable')
  })

  describe.each(REPRESENTATIONS_UNDER_CONTRACT)('$name — round-trip cross-filter', ({ Component }) => {
    it('rend un arbre a11y (role="tree")', () => {
      renderRepr(Component)
      expect(screen.getByRole('tree')).toBeInTheDocument()
    })

    it('IN — activeSelection reflété : ancêtres dépliés + aria-current sur la ligne', () => {
      renderRepr(Component, { activeSelection: TURDIDAE })
      const row = screen.getByRole('treeitem', { name: /Turdidae/ })
      expect(row).toHaveAttribute('aria-current', 'true')
    })

    it('OUT — clic sur une ligne non active → onFilterNode(SupraCoord)', () => {
      const { onFilterNode, onNavigateSpecies } = renderRepr(Component)
      // ⚠️ Ciblé par le NOM du règne, jamais par son compteur (`/2 espèces/`) : la fixture n'a
      // qu'un seul règne, donc la table l'ouvre d'emblée (`defaultExpandedKeys`) et son phylum
      // — même sous-arbre, donc même richesse — porte exactement le même compteur. Le test
      // échouait alors sur « multiple elements », pour une raison sans rapport avec le contrat.
      fireEvent.click(screen.getByRole('treeitem', { name: /^Animaux|^Animalia/ }))
      expect(onFilterNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
      expect(onNavigateSpecies).not.toHaveBeenCalled()
    })

    it('OUT — toggle : ré-activer la ligne active émet null (clear)', () => {
      const { onFilterNode } = renderRepr(Component, { activeSelection: TURDIDAE })
      fireEvent.click(screen.getByRole('treeitem', { name: /Turdidae/ }))
      expect(onFilterNode).toHaveBeenCalledWith(null)
    })

    it('OUT — Enter émet onFilterNode ; onNavigateSpecies JAMAIS émis par la table', () => {
      const { onFilterNode, onNavigateSpecies } = renderRepr(Component)
      fireEvent.keyDown(screen.getByRole('tree'), { key: 'Enter' })
      expect(onFilterNode).toHaveBeenCalledTimes(1)
      expect(onNavigateSpecies).not.toHaveBeenCalled()
    })
  })

  it('3 canaux ORTHOGONAUX : filtrer(supra) / naviguer(espèce) / survoler(les deux)', () => {
    const onFilterNode = vi.fn()
    const onNavigateSpecies = vi.fn()
    const onHover = vi.fn()

    // L'annotation `RepresentationProps` force la conformance de type au compilateur :
    // `activeSelection` n'accepte structurellement qu'un `SupraCoord | null` — une espèce
    // y est INTERDITE (invariant du type, aucune branche morte `if kind==='species'`).
    const props: RepresentationProps = {
      source: { speciesData: new Map(), observedCdRefs: new Set(), cdRefByNode: new Map() },
      activeSelection: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' },
      onFilterNode,
      onNavigateSpecies,
      onHover,
    }

    // Filtrer : SEUL un supra (ou null clear).
    const supra: SupraCoord = { kind: 'supra', rang: 'classe', lbNom: 'Aves' }
    props.onFilterNode(supra)
    props.onFilterNode(null)
    // Naviguer : un cd_ref d'espèce (jamais un filtre — règle A6).
    props.onNavigateSpecies(4001)
    // Survoler : les deux kinds.
    const hoverSpecies: NodeCoord = { kind: 'species', cdRef: 4001 }
    props.onHover?.({ kind: 'supra', rang: 'famille', lbNom: 'Turdidae' })
    props.onHover?.(hoverSpecies)
    props.onHover?.(null)

    expect(onFilterNode).toHaveBeenCalledTimes(2)
    expect(onNavigateSpecies).toHaveBeenCalledWith(4001)
    expect(onHover).toHaveBeenCalledTimes(3)
    // Preuve runtime de l'invariant : la sélection active est bien un supra.
    expect(props.activeSelection?.kind).toBe('supra')
  })
})

/**
 * Story 23-5 — inscription des reprs SVG À AIRE au contrat, avec des assertions aux termes du SVG
 * (`aria-hidden`, `data-active`, `data-node-key`) — le même contrat que la table, prouvé sur une
 * repr `aria-hidden` dont l'a11y est déléguée au backbone. jsdom ne fournit ni `clientWidth` ni
 * `ResizeObserver` → stub (comme `IcicleRepresentation.test.tsx`).
 *
 * ⭐ **Story 26-9 — la MOSAÏQUE ENTRE dans cette liste, et c'est la preuve la plus forte du
 * portage.** Ce bloc de doc disait auparavant : *« le treemap n'entre PAS dans cette liste — ce
 * n'est pas un oubli : c'est un chart `@nivo/treemap`, moteur à géométrie interne opaque, il
 * n'émet PAS les `data-node-key`/`data-active` que sondent ces assertions »*. C'était **vrai, et
 * ça ne l'est plus** : la Mosaïque est passée sur un layout `d3.treemap` maison rendu par
 * `TreemapChart` — elle émet exactement les mêmes data-attributs que l'Empilement, et elle est
 * désormais jugée par le **même** test paramétrique, sans exception ni cas particulier.
 *
 * ⚠️ **La GALAXIE, elle, reste dehors — et cette fois c'est bien définitif tant qu'elle est Nivo.**
 * `@nivo/network` calcule sa géométrie par simulation `d3-force` interne : aucun `data-node-key`
 * n'existe dans son DOM. Sa conformance est prouvée à part, aux termes de Nivo (mock du moteur +
 * capture des props), dans `GalaxieRepresentation.test.tsx`. NE PAS l'ajouter ici (les probes
 * échoueraient).
 */
const SVG_REPRESENTATIONS_UNDER_CONTRACT: Array<{
  name: string
  Component: ComponentType<RepresentationProps>
  /** `data-node-key` d'un nœud DESSINÉ (le règne, sauf sur la Couronne) + son `SupraCoord` attendu. */
  probeKey: string
  probeCoord: SupraCoord
}> = [
  {
    name: 'IcicleRepresentation',
    Component: IcicleRepresentation,
    probeKey: 'regne:Animalia',
    probeCoord: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' },
  },
  {
    // Story 23-6 — 2ᵉ repr SVG à aire (sunburst polaire). MÊME contrat, MÊMES probes : la
    // projection polaire n'altère ni les data-attrs ni la sémantique clic/hover (parité stricte
    // avec l'icicle, exigée par ce test paramétrique).
    name: 'SunburstRepresentation',
    Component: SunburstRepresentation,
    probeKey: 'regne:Animalia',
    probeCoord: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' },
  },
  {
    // Story 26-11 — 3ᵉ repr SVG sous contrat, et la 1ʳᵉ qui n'est PAS une projection de
    // `d3.partition` : la COURONNE est un tidy tree polaire (`d3.tree()`), avec ses propres
    // `radialTreeLayout`/`radialTreeAdapter`. MÊMES probes néanmoins — c'est tout l'intérêt du test
    // paramétrique : la sémantique clic/hover/toggle du contrat ne dépend NI du moteur de layout,
    // NI de la géométrie rendue. Un `<circle>` et un secteur annulaire répondent pareil.
    // ⚠️ Story `backlog-couronne-labels-1` : sonde sur une FAMILLE, pas sur le règne. `source` est
    // une lignée unique (Animalia > Chordata > Aves > Passeriformes), que la Couronne replie
    // désormais en un seul nœud central (Passeriformes) : `regne:Animalia` n'y est plus dessiné. Le
    // contrat est le même, il se prouve sur un nœud dessiné ; le repli a ses propres tests
    // (`radialChaines.test.ts`, `RadialTreeChart.repliChaines.test.tsx`).
    name: 'RadialTreeRepresentation',
    Component: RadialTreeRepresentation,
    probeKey: 'famille:Turdidae',
    probeCoord: { kind: 'supra', rang: 'famille', lbNom: 'Turdidae' },
  },
  {
    // Story 26-9 — 4ᵉ repr SVG sous contrat, et la seule qui y ARRIVE par un PORTAGE : la Mosaïque
    // était jugée à part, aux termes de Nivo (mock du moteur + capture des props). Son inscription
    // ici est la mesure du portage — un carreau de `d3.treemap` répond au contrat exactement comme
    // une lamelle d'icicle, un secteur de sunburst et un cercle de couronne.
    name: 'TreemapRepresentation',
    Component: TreemapRepresentation,
    probeKey: 'regne:Animalia',
    probeCoord: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' },
  },
]

describe('RepresentationProps — conformance SVG à aire (icicle 23-5 · sunburst 23-6 · couronne 26-11 · mosaïque 26-9)', () => {
  let widthSpy: PropertyDescriptor | undefined
  let heightSpy: PropertyDescriptor | undefined

  beforeAll(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    widthSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    heightSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 600 })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 400 })
  })
  afterAll(() => {
    vi.unstubAllGlobals()
    if (widthSpy) Object.defineProperty(HTMLElement.prototype, 'clientWidth', widthSpy)
    if (heightSpy) Object.defineProperty(HTMLElement.prototype, 'clientHeight', heightSpy)
  })

  it('exactement QUATRE reprs SVG sous contrat depuis 26-9 (icicle + sunburst + couronne + mosaïque)', () => {
    // ⚠️ Assertion EN DUR (pas dérivée du registre) : c'est volontaire. Elle oblige quiconque
    // ajoute une repr SVG hand-rollée à venir l'INSCRIRE ici, au lieu de la laisser silencieusement
    // hors du contrat paramétrique. Seule la GALAXIE reste dehors — `@nivo/network`, géométrie
    // calculée par simulation `d3-force` interne, aucun `data-node-key` (cf. le bloc de doc ci-dessus).
    expect(SVG_REPRESENTATIONS_UNDER_CONTRACT).toHaveLength(4)
    expect(SVG_REPRESENTATIONS_UNDER_CONTRACT.map((r) => r.name)).toEqual([
      'IcicleRepresentation',
      'SunburstRepresentation',
      'RadialTreeRepresentation',
      'TreemapRepresentation',
    ])
  })

  describe.each(SVG_REPRESENTATIONS_UNDER_CONTRACT)(
    '$name — round-trip cross-filter (SVG aria-hidden)',
    ({ Component, probeKey, probeCoord }) => {
      it('rend un SVG aria-hidden (a11y déléguée au backbone table)', () => {
        const { onFilterNode, onNavigateSpecies, onHover } = { onFilterNode: vi.fn(), onNavigateSpecies: vi.fn(), onHover: vi.fn() }
        const { container } = render(
          <Component source={source} activeSelection={null} onFilterNode={onFilterNode} onNavigateSpecies={onNavigateSpecies} onHover={onHover} />
        )
        expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
      })

      it('IN — activeSelection reflété : le nœud actif porte data-active="true"', () => {
        const { container } = render(
          <Component source={source} activeSelection={probeCoord} onFilterNode={vi.fn()} onNavigateSpecies={vi.fn()} onHover={vi.fn()} />
        )
        const actives = container.querySelectorAll('[data-active="true"]')
        expect(actives).toHaveLength(1)
        expect(actives[0].getAttribute('data-node-key')).toBe(probeKey)
      })

      it('OUT — clic → onFilterNode(SupraCoord) ; onNavigateSpecies JAMAIS émis', () => {
        const onFilterNode = vi.fn()
        const onNavigateSpecies = vi.fn()
        const { container } = render(
          <Component source={source} activeSelection={null} onFilterNode={onFilterNode} onNavigateSpecies={onNavigateSpecies} onHover={vi.fn()} />
        )
        fireEvent.click(container.querySelector(`[data-node-key="${probeKey}"]`)!)
        expect(onFilterNode).toHaveBeenCalledWith(probeCoord)
        expect(onNavigateSpecies).not.toHaveBeenCalled()
      })

      it('OUT — toggle : ré-activer le nœud actif émet null (clear)', () => {
        const onFilterNode = vi.fn()
        const { container } = render(
          <Component source={source} activeSelection={probeCoord} onFilterNode={onFilterNode} onNavigateSpecies={vi.fn()} onHover={vi.fn()} />
        )
        fireEvent.click(container.querySelector(`[data-node-key="${probeKey}"]`)!)
        expect(onFilterNode).toHaveBeenCalledWith(null)
      })

      it('OUT — hover émet un SupraCoord (jamais species)', () => {
        const onHover = vi.fn()
        const { container } = render(
          <Component source={source} activeSelection={null} onFilterNode={vi.fn()} onNavigateSpecies={vi.fn()} onHover={onHover} />
        )
        fireEvent.mouseEnter(container.querySelector(`[data-node-key="${probeKey}"]`)!, { clientX: 20, clientY: 20 })
        expect(onHover).toHaveBeenCalledWith(probeCoord)
        expect(probeCoord.kind).toBe('supra')
      })
    }
  )
})
