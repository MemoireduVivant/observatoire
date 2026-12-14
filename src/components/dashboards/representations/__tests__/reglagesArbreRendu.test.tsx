// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-3` (AC9, D3-8) : **le réglage atteint les charts.** Un
 * `ReglagesArbreProvider` en mode lignée change la couleur PEINTE d'un enfant d'ancre (Anura, sous
 * Amphibia) dans l'Empilement, le Rayonnement, la Mosaïque et la Couronne ; l'ancre garde la sienne ;
 * sans provider, le défaut.
 *
 * Lu au `fill` du DOM (`data-node-key`), comme `couleurPariteGalaxieMosaique.test.tsx` : une règle
 * de couleur locale posée dans un chart, ou un `reglages` oublié entre la représentation et le chart,
 * ferait rougir ce test.
 */
import React from 'react'
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import type { HierarchySource, RepresentationProps, TaxoSpecies } from '../types'
import { ReglagesArbreProvider } from '@/components/ReglagesArbreProvider'
import { REGLAGES_ARBRE_DEFAUT, type ReglagesArbre } from '@/lib/especes/reglagesArbre'

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
vi.mock('@/hooks/useChartRamp', () => ({
  useChartRamp: () => ['#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b'],
}))
vi.mock('@/hooks/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => true }))

import IcicleRepresentation from '../IcicleRepresentation'
import SunburstRepresentation from '../SunburstRepresentation'
import TreemapRepresentation from '../TreemapRepresentation'
import RadialTreeRepresentation from '../RadialTreeRepresentation'

const sp = (o: Partial<TaxoSpecies>): TaxoSpecies => ({ regne: null, phylum: null, classe: null, ordre: null, famille: null, ...o })

const source: HierarchySource = {
  speciesData: new Map<string, TaxoSpecies>([
    ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Anura', famille: 'Ranidae', cdRefSp: 1 })],
    // Story `backlog-couronne-labels-1` : sans cette espèce, Anura (une seule famille) était une
    // chaîne d'enfants uniques, que la Couronne replie sur Ranidae : `ordre:Anura` n'y était plus
    // dessiné. Le repli est prouvé par `radialChaines.test.ts`.
    ['5', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Anura', famille: 'Bufonidae', cdRefSp: 5 })],
    ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Urodela', famille: 'Salamandridae', cdRefSp: 2 })],
    ['3', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Lacertidae', cdRefSp: 3 })],
    ['4', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Colubridae', cdRefSp: 4 })],
  ]),
  observedCdRefs: new Set(['1', '2', '3', '4', '5']),
  cdRefByNode: new Map(),
}

const LIGNEE: ReglagesArbre = { mode: 'lignee', tirage: 1, largeur: 'moyenne' }

const REPRESENTATIONS: Array<[string, React.ComponentType<RepresentationProps>]> = [
  ['Empilement', IcicleRepresentation],
  ['Rayonnement', SunburstRepresentation],
  ['Mosaïque', TreemapRepresentation],
  ['Couronne', RadialTreeRepresentation],
]

/** Rend la représentation, avec ou sans provider, et lit le premier `fill` peint d'un nœud. */
function peint(Repr: React.ComponentType<RepresentationProps>, reglages: ReglagesArbre | null) {
  const repr = <Repr source={source} activeSelection={null} onFilterNode={() => {}} onNavigateSpecies={() => {}} onHover={() => {}} />
  const { container, unmount } = render(reglages ? <ReglagesArbreProvider valeur={reglages}>{repr}</ReglagesArbreProvider> : repr)
  const fill = (cle: string) => {
    const g = container.querySelector(`[data-node-key="${cle}"]`)
    const forme = g && [g, ...g.querySelectorAll('[fill]')].find((e) => (e.getAttribute('fill') ?? 'none') !== 'none')
    return forme?.getAttribute('fill') ?? null
  }
  const out = { anura: fill('ordre:Anura'), amphibia: fill('classe:Amphibia') }
  unmount()
  return out
}

let widthSpy: PropertyDescriptor | undefined
let heightSpy: PropertyDescriptor | undefined
beforeAll(() => {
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

describe.each(REPRESENTATIONS)('AC9 : %s', (_nom, Repr) => {
  it('sans provider = provider au défaut ; en lignée, Anura change, Amphibia reste', () => {
    const sans = peint(Repr, null)
    expect(sans.anura).toMatch(/^#[0-9a-f]{6}$/i)
    expect(sans.amphibia).toMatch(/^#[0-9a-f]{6}$/i)
    expect(peint(Repr, REGLAGES_ARBRE_DEFAUT)).toEqual(sans)

    const lignee = peint(Repr, LIGNEE)
    expect(lignee.anura).not.toBe(sans.anura)
    // Tirage 1 : l'ancre bouge aussi ; à tirage 0, elle garde sa couleur de mode classe.
    expect(peint(Repr, { ...LIGNEE, tirage: 0 }).amphibia).toBe(sans.amphibia)
    expect(peint(Repr, { ...REGLAGES_ARBRE_DEFAUT, tirage: 1 }).amphibia).toBe(lignee.amphibia)
  })
})
