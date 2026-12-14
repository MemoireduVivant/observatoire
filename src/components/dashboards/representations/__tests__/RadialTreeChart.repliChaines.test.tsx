// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-couronne-labels-1` (AC5 à AC9) : le repli des chaînes et le titre central de la
 * Couronne, au RENDU. Le repli pur est prouvé par `src/lib/especes/__tests__/radialChaines.test.ts`.
 *
 * Fixture herpéto : `Animalia > Chordata` est une chaîne au centre, `Urodela > Salamandridae` une
 * chaîne en profondeur, et `Squamata` pend sous `Chordata` sans classe (trou de TaxRef).
 */
import React from 'react'
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { render, fireEvent, screen } from '@testing-library/react'
import RadialTreeRepresentation from '../RadialTreeRepresentation'
import TaxoTreeTable from '../TaxoTreeTable'
import { GESTE_DRILL_TOOLTIP, GESTE_DRILL_TRONQUE_TOOLTIP } from '../gestureAffordance'
import { AUCUN_SIGNAL_VUE, TreeViewSignalsProvider } from '../TreeViewSignalsContext'
import type { HierarchySource, SupraCoord, TaxoSpecies } from '../types'

function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: null, phylum: null, classe: null, ordre: null, famille: null, ...o }
}
const source = (especes: TaxoSpecies[]): HierarchySource => ({
  speciesData: new Map(especes.map((e, i) => [String(i + 1), { ...e, cdRefSp: i + 1 }])),
  observedCdRefs: new Set(especes.map((_, i) => String(i + 1))),
  cdRefByNode: new Map(),
})
const HERPETO = source([
  sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Anura', famille: 'Ranidae' }),
  sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Anura', famille: 'Bufonidae' }),
  sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Urodela', famille: 'Salamandridae' }),
  sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Lacertidae' }),
  sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Colubridae' }),
])
const MULTI_REGNE = source([
  sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae' }),
  sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae' }),
  sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Rosales', famille: 'Rosaceae' }),
])

const c = (rang: SupraCoord['rang'], lbNom: string): SupraCoord => ({ kind: 'supra', rang, lbNom })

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
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
  if (heightSpy) Object.defineProperty(HTMLElement.prototype, 'clientHeight', heightSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight
})
beforeEach(() => vi.clearAllMocks())

function monter(
  src: HierarchySource,
  { racineVue = null, activeSelection = null }: { racineVue?: SupraCoord | null; activeSelection?: SupraCoord | null } = {}
) {
  const onFilterNode = vi.fn()
  const onZoomNode = vi.fn()
  const utils = render(
    <TreeViewSignalsProvider signals={{ ...AUCUN_SIGNAL_VUE, racineVue, onZoomNode }}>
      <RadialTreeRepresentation
        source={src}
        activeSelection={activeSelection}
        onFilterNode={onFilterNode}
        onNavigateSpecies={() => {}}
      />
    </TreeViewSignalsProvider>
  )
  const noeud = (cle: string) => utils.container.querySelector(`[data-node-key="${cle}"]`)
  /** Libellés RADIAUX écrits (passe texte, hors titre central). */
  const radiaux = () =>
    [...utils.container.querySelectorAll('[data-passe="texte"] > text')].map((t) => ({
      texte: t.textContent,
      transform: t.getAttribute('transform') ?? '',
    }))
  const titre = () => utils.container.querySelector('[data-passe="texte"] [data-titre-centre]')
  return { ...utils, onFilterNode, onZoomNode, noeud, radiaux, titre }
}

describe('AC5 : aucun libellé de la chaîne n’est superposé', () => {
  it('les maillons repliés ne sont pas dessinés, ni en nœud, ni en libellé radial', () => {
    const { noeud, radiaux } = monter(HERPETO)
    expect(noeud('regne:Animalia')).toBeNull()
    expect(noeud('ordre:Urodela')).toBeNull()
    expect(noeud('phylum:Chordata')).not.toBeNull()
    expect(noeud('famille:Salamandridae')).not.toBeNull()
    const textes = radiaux().map((l) => l.texte)
    expect(textes).not.toContain('Animaux')
    expect(textes).not.toContain('Urodèles')
    // Le centre n'est jamais un libellé RADIAL : il a son titre.
    expect(textes).not.toContain('Chordés')
  })

  it('le titre central est horizontal, centré, et porte « Chordés » sous « Animaux »', () => {
    const { titre } = monter(HERPETO)
    const t = titre()!
    expect(t).not.toBeNull()
    const lignes = [...t.querySelectorAll('text')]
    expect(lignes.map((l) => l.textContent)).toEqual(['Animaux', 'Chordés'])
    for (const l of lignes) {
      expect(l.getAttribute('transform') ?? '').not.toMatch(/rotate/)
      expect(l.getAttribute('text-anchor')).toBe('middle')
    }
  })

  it('le titre a aussi son halo, dans la passe des halos', () => {
    const { container } = monter(HERPETO)
    const halos = [...container.querySelectorAll('[data-passe="halo"] [data-titre-centre] text')].map((t) => t.textContent)
    expect(halos).toEqual(['Animaux', 'Chordés'])
  })
})

describe('AC6 : le titre central', () => {
  it('vue zoomée sur Squamates : titre « Squamates », sans surtitre', () => {
    const { titre } = monter(HERPETO, { racineVue: c('ordre', 'Squamata') })
    expect([...titre()!.querySelectorAll('text')].map((l) => l.textContent)).toEqual(['Squamates'])
  })

  it('vue globale multi-règne : `Vivant` reste muet, aucun titre', () => {
    const { titre } = monter(MULTI_REGNE)
    expect(titre()).toBeNull()
  })

  it('le titre n’ajoute aucun geste : `pointer-events: none`', () => {
    const { titre } = monter(HERPETO)
    expect(titre()!.getAttribute('pointer-events')).toBe('none')
  })
})

describe('AC7 : les gestes', () => {
  it('clic sur le centre replié : filtre sur le nœud dessiné (Chordata)', () => {
    const { noeud, onFilterNode } = monter(HERPETO)
    fireEvent.click(noeud('phylum:Chordata')!)
    expect(onFilterNode).toHaveBeenCalledWith(c('phylum', 'Chordata'))
  })

  it('clic sur une chaîne en profondeur : la coordonnée du nœud dessiné, le plus profond', () => {
    const { noeud, onFilterNode } = monter(HERPETO)
    fireEvent.click(noeud('famille:Salamandridae')!)
    expect(onFilterNode).toHaveBeenCalledWith(c('famille', 'Salamandridae'))
  })

  it('le centre n’est pas forable : son double clic ne demande aucun zoom, son infobulle ne le promet pas', () => {
    const { noeud, onZoomNode, container } = monter(HERPETO)
    fireEvent.doubleClick(noeud('phylum:Chordata')!)
    expect(onZoomNode).not.toHaveBeenCalled()
    fireEvent.mouseEnter(noeud('phylum:Chordata')!, { clientX: 10, clientY: 10 })
    expect(container.textContent).not.toContain(GESTE_DRILL_TOOLTIP)
    expect(container.textContent).not.toContain(GESTE_DRILL_TRONQUE_TOOLTIP)
  })

  it('une sélection posée sur un maillon replié allume le nœud qui l’a absorbé', () => {
    const centre = monter(HERPETO, { activeSelection: c('regne', 'Animalia') })
    expect(centre.noeud('phylum:Chordata')!.getAttribute('data-active')).toBe('true')
    centre.unmount()
    const profond = monter(HERPETO, { activeSelection: c('ordre', 'Urodela') })
    expect(profond.noeud('famille:Salamandridae')!.getAttribute('data-active')).toBe('true')
    expect(profond.noeud('ordre:Anura')!.getAttribute('data-active')).toBeNull()
  })
})

describe('AC8 : l’infobulle dit le chemin replié', () => {
  it('survol du centre : « Animaux › Chordés »', () => {
    const { noeud } = monter(HERPETO)
    fireEvent.mouseEnter(noeud('phylum:Chordata')!, { clientX: 10, clientY: 10 })
    expect(screen.getByTestId('repr-tooltip-chemin').textContent).toBe('Animaux › Chordés')
  })

  it('survol d’un nœud sans chaîne : aucune ligne de chemin', () => {
    const { noeud } = monter(HERPETO)
    fireEvent.mouseEnter(noeud('ordre:Anura')!, { clientX: 10, clientY: 10 })
    expect(screen.queryByTestId('repr-tooltip-chemin')).toBeNull()
  })
})

describe('AC9 : le Tableau n’est pas replié', () => {
  it('Animalia et Chordata y ont chacun leur ligne', () => {
    render(<TaxoTreeTable source={HERPETO} activeSelection={null} onFilterNode={() => {}} onNavigateSpecies={() => {}} />)
    expect(screen.getByRole('treeitem', { name: /^Animaux/ })).toBeInTheDocument()
    expect(screen.getByRole('treeitem', { name: /^Chordés/ })).toBeInTheDocument()
  })
})
