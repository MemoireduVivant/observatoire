// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-pilule-zoom-encre-et-parite-zoomables` (AC5) — **la Couronne récupère la pilule.**
 *
 * Elle montait un `PanZoomViewport` depuis 26-11 **sans aucun `controlsRef`** : le visiteur pouvait
 * zoomer et paner jusqu'à se perdre, sans un seul retour au cadre. C'est le fait n°1 de la story,
 * côté Couronne — et c'est la seule des deux reprs manquantes qui exigeait un ajout DANS le
 * viewport (D5).
 *
 * ⚠️ **Fichier FRÈRE de `RadialTreeRepresentation.cadrageStable.test.tsx`, jamais son extension** :
 * celui-là MOCKE `PanZoomViewport` pour espionner ses `resetKey`, ce qui rend impossible tout test
 * de la pilule (le vrai viewport, donc le vrai `PanZoomZoomContext`, n'y existent pas). Les deux
 * exigences sont contradictoires dans un même module ; deux fichiers, deux régimes de mock.
 */
import React from 'react'
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import RadialTreeRepresentation from '../RadialTreeRepresentation'
import { AUCUN_SIGNAL_VUE, TreeViewSignalsProvider } from '../TreeViewSignalsContext'
import type { HierarchySource, TaxoSpecies } from '../types'

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))
vi.mock('@/hooks/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => false }))

function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: null, phylum: null, classe: null, ordre: null, famille: null, ...o }
}

const source: HierarchySource = {
  speciesData: new Map<string, TaxoSpecies>([
    ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
    ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 2 })],
    ['3', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Canidae', cdRefSp: 3 })],
    ['4', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Rosales', famille: 'Rosaceae', cdRefSp: 4 })],
  ]),
  observedCdRefs: new Set(['1', '2', '3', '4']),
  cdRefByNode: new Map(),
}

let widthSpy: PropertyDescriptor | undefined
let heightSpy: PropertyDescriptor | undefined
beforeAll(() => {
  // ⚠️ Sans ce stub, jsdom rend une boîte 0×0 : le viewport n'est jamais mesuré, `fitScale` n'existe
  // pas, et TOUS les tests de ce fichier passeraient à vide (le cluster est absent par construction).
  widthSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  heightSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 900 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
})
afterAll(() => {
  vi.unstubAllGlobals()
  if (widthSpy) Object.defineProperty(HTMLElement.prototype, 'clientWidth', widthSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
  if (heightSpy) Object.defineProperty(HTMLElement.prototype, 'clientHeight', heightSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight
})
afterEach(cleanup)

function monter() {
  return render(
    <RadialTreeRepresentation
      source={source}
      activeSelection={null}
      onFilterNode={() => {}}
      onNavigateSpecies={() => {}}
      onHover={() => {}}
    />
  )
}

describe('AC5 — la Couronne monte la pilule de zoom', () => {
  it('au repos (fit) → AUCUNE pilule (AC8 : le chrome est la conséquence d’un geste, pas son invitation)', () => {
    const { container } = monter()
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
  })

  it('un cran de molette → « ×N recadrer » ; le clic recadre', () => {
    const { container } = monter()
    fireEvent.wheel(container.querySelector('.overflow-hidden')!, { deltaY: -100, clientX: 450, clientY: 300 })
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).not.toBeNull()
    // La Couronne a un `zoomIndicator: true` : son fit dérive de la BOÎTE, pas des données — le
    // zoom relatif y est fidèle au geste, contrairement à l'Arbre.
    expect(container.querySelector('[data-testid="repr-zoom-level"]')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'recadrer', hidden: true }))
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
  })

  /**
   * ⭐ Même intention que le cas de 26-11 (« recadrer ne défait pas la branche dépliée »), dans le
   * nouveau modèle (`backlog-especes-vue-derivee-du-filtre-2`) : la Couronne se re-roote sur la
   * racine de la PAGE, qui arrive par le contexte. La pilule recadre la VUE ; elle ne touche ni la
   * racine ni les nœuds montés. Le retour de NIVEAU est le fil d'Ariane principal, jamais la pilule.
   */
  it('⭐ `recadrer` recadre la VUE sans défaire le re-root (ni la racine ni les nœuds montés)', () => {
    const onZoomNode = vi.fn()
    const { container } = render(
      <TreeViewSignalsProvider
        signals={{ ...AUCUN_SIGNAL_VUE, racineVue: { kind: 'supra', rang: 'classe', lbNom: 'Aves' }, onZoomNode }}
      >
        <RadialTreeRepresentation
          source={source}
          activeSelection={{ kind: 'supra', rang: 'classe', lbNom: 'Aves' }}
          onFilterNode={() => {}}
          onNavigateSpecies={() => {}}
          onHover={() => {}}
        />
      </TreeViewSignalsProvider>
    )
    const montes = () => [...container.querySelectorAll('g[data-node-key]')].map((g) => g.getAttribute('data-node-key'))
    const avant = montes()
    expect(avant, 'la vue doit être rootée sur Aves').toContain('classe:Aves')
    expect(avant).not.toContain('regne:Animalia')

    fireEvent.wheel(container.querySelector('.overflow-hidden')!, { deltaY: -100, clientX: 450, clientY: 300 })
    fireEvent.click(screen.getByRole('button', { name: 'recadrer', hidden: true }))

    expect(montes()).toEqual(avant)
    expect(onZoomNode).not.toHaveBeenCalled()
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
  })

  it('le `controlsRef` est bien BRANCHÉ sur le viewport (sans lui, le clic serait un no-op MUET)', () => {
    // ⚠️ Sans `controlsRef`, `reset()` n'est jamais appelé : le bouton reste, le clic ne fait RIEN,
    // et **aucun test de présence ne rougirait**. C'est le seul vrai coût de la Couronne (D5), et
    // c'est pourquoi on l'éprouve par son EFFET (la pilule disparaît) et non par sa présence.
    const { container } = monter()
    fireEvent.wheel(container.querySelector('.overflow-hidden')!, { deltaY: -100, clientX: 450, clientY: 300 })
    const avant = container.querySelector('[data-testid="repr-zoom-level"]')?.textContent
    expect(avant).toMatch(/^×/)
    fireEvent.click(screen.getByRole('button', { name: 'recadrer', hidden: true }))
    expect(container.querySelector('[data-testid="repr-zoom-level"]')).toBeNull()
  })
})
