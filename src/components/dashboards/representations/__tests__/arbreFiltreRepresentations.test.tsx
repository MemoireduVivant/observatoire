// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-10` (AC1, AC6) — **le filtrage de l'arbre, même contrat pour les
 * quatre représentations SVG à `data-node-key`** (Empilement, Rayonnement, Couronne, Mosaïque).
 * Harnais de `representationContract.test.tsx` (mesure stubée, jsdom n'en fournit pas).
 *
 *  - griser : le nœud hors sélection porte `data-etat="eteint"` + `aria-disabled`, un clic ne fait rien ;
 *  - retirer : le nœud hors sélection n'est pas dessiné ;
 *  - sans filtre : aucun nœud éteint (statu quo).
 *
 * La Galaxie (moteur Nivo), le Tableau (DOM `role="tree"`) et l'Arbre (Nivo) ont leurs propres
 * tests, aux termes de leur rendu.
 */
import React from 'react'
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import type { ComponentType } from 'react'
import type { FiltrageArbre, HierarchySource, RepresentationProps, TaxoSpecies } from '../types'
import IcicleRepresentation from '../IcicleRepresentation'
import SunburstRepresentation from '../SunburstRepresentation'
import RadialTreeRepresentation from '../RadialTreeRepresentation'
import TreemapRepresentation from '../TreemapRepresentation'

const sp = (regne: string, phylum: string, classe: string): TaxoSpecies => ({
  regne,
  phylum,
  classe,
  ordre: null,
  famille: null,
})
const DATA = new Map<string, TaxoSpecies>([
  ['1', sp('Animalia', 'Chordata', 'Aves')],
  ['2', sp('Animalia', 'Arthropoda', 'Insecta')],
  ['3', sp('Plantae', 'Tracheophyta', 'Magnoliopsida')],
  // Story `backlog-couronne-labels-1` : sans ces deux espèces, Plantae (un seul phylum) et Chordata
  // (une seule classe) étaient des chaînes d'enfants uniques, que la Couronne replie : les nœuds visés
  // ici n'y étaient plus dessinés. Le repli est prouvé par `radialChaines.test.ts`.
  ['4', sp('Plantae', 'Bryophyta', 'Bryopsida')],
  ['5', sp('Animalia', 'Chordata', 'Mammalia')],
])
const ANIMAUX = new Set(['1', '2', '5'])

function source(filtrage?: FiltrageArbre): HierarchySource {
  return { speciesData: DATA, observedCdRefs: new Set(DATA.keys()), cdRefByNode: new Map(), ...(filtrage ? { filtrage } : {}) }
}

const REPRS: Array<{ name: string; Component: ComponentType<RepresentationProps> }> = [
  { name: 'Empilement', Component: IcicleRepresentation },
  { name: 'Rayonnement', Component: SunburstRepresentation },
  { name: 'Couronne', Component: RadialTreeRepresentation },
  { name: 'Mosaïque', Component: TreemapRepresentation },
]

function rendre(Component: ComponentType<RepresentationProps>, filtrage?: FiltrageArbre) {
  const onFilterNode = vi.fn()
  const { container } = render(
    <Component source={source(filtrage)} activeSelection={null} onFilterNode={onFilterNode} onNavigateSpecies={vi.fn()} />
  )
  const noeud = (cle: string) => container.querySelector(`[data-node-key="${cle}"]`)
  return { container, noeud, onFilterNode }
}

let widthSpy: PropertyDescriptor | undefined
let heightSpy: PropertyDescriptor | undefined
beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  widthSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  heightSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 800 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
})
afterAll(() => {
  vi.unstubAllGlobals()
  if (widthSpy) Object.defineProperty(HTMLElement.prototype, 'clientWidth', widthSpy)
  if (heightSpy) Object.defineProperty(HTMLElement.prototype, 'clientHeight', heightSpy)
})

describe.each(REPRS)('$name : arbre filtré', ({ Component }) => {
  it('sans filtre : aucun nœud éteint ni désactivé (statu quo)', () => {
    const { container, noeud } = rendre(Component)
    expect(noeud('regne:Plantae')).not.toBeNull()
    expect(container.querySelectorAll('[data-etat="eteint"]')).toHaveLength(0)
    expect(container.querySelectorAll('[aria-disabled]')).toHaveLength(0)
  })

  it('⭐ griser : le nœud hors sélection est éteint et désactivé, un nœud retenu non', () => {
    const { noeud } = rendre(Component, { selection: ANIMAUX, mode: 'griser' })
    expect(noeud('regne:Plantae')).toHaveAttribute('data-etat', 'eteint')
    expect(noeud('regne:Plantae')).toHaveAttribute('aria-disabled', 'true')
    expect(noeud('regne:Animalia')).not.toHaveAttribute('data-etat')
    expect(noeud('regne:Animalia')).not.toHaveAttribute('aria-disabled')
  })

  it('⭐ AC6 : clic et double clic sur un nœud éteint ne font rien ; un nœud retenu filtre', () => {
    const { noeud, onFilterNode } = rendre(Component, { selection: ANIMAUX, mode: 'griser' })
    fireEvent.click(noeud('regne:Plantae')!)
    fireEvent.doubleClick(noeud('regne:Plantae')!)
    expect(onFilterNode).not.toHaveBeenCalled()
    fireEvent.click(noeud('regne:Animalia')!)
    expect(onFilterNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
  })

  it('⭐ retirer : le nœud hors sélection n’est pas dessiné', () => {
    const { noeud, container } = rendre(Component, { selection: ANIMAUX, mode: 'retirer' })
    expect(noeud('regne:Plantae')).toBeNull()
    expect(container.querySelector('[data-node-key="phylum:Chordata"]')).not.toBeNull()
  })
})
