// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-10` (AC1, AC6) — **l'Arbre (dendrogramme Nivo) filtré**, mode
 * espèce. Moteur `@nivo/tree` mocké, props capturées (harnais de `TreeTaxonomique.test.tsx`).
 *
 * ⚠️ L'Arbre pose son filtre DIRECTEMENT au store (`setTaxoFocus`), sans passer par la garde de page
 * (`handleFilterNodeGeste`) : sa garde d'AC6 est donc locale, et ce test la tient.
 */
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, waitFor, act } from '@testing-library/react'
import type { TaxonDatum } from '@/lib/especes/buildTaxoTree'
import type { FiltrageArbre, HierarchySource, TaxoSpecies } from '../representations/types'
import { ETEINT_COULEUR } from '@/lib/especes/segmentPaint'

vi.mock('@/components/NoDataAnimation', () => ({ default: () => <div data-testid="no-data" /> }))
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })

type Clic = (node: { isLeaf: boolean; data: TaxonDatum }, e: unknown) => void
const capture: {
  data: TaxonDatum | null
  onNodeClick: Clic | null
  nodeColor: ((n: { uid: string; data: TaxonDatum }) => string) | null
} = { data: null, onNodeClick: null, nodeColor: null }
vi.mock('@nivo/tree', () => {
  const Mock = ({ data, onNodeClick, nodeColor }: { data: TaxonDatum; onNodeClick?: Clic; nodeColor?: unknown }) => {
    capture.data = data
    capture.onNodeClick = onNodeClick ?? null
    capture.nodeColor = typeof nodeColor === 'function' ? (nodeColor as typeof capture.nodeColor) : null
    return <div data-testid="responsive-tree">{data.name}</div>
  }
  return { ResponsiveTree: Mock, Tree: Mock, useNodeMouseEventHandlers: () => ({}) }
})

const setTaxoFocus = vi.fn()
const etat = {
  communeData: new Map(),
  speciesData: new Map(),
  filters: {},
  applyFilterEvent: vi.fn(),
  setTaxoFocus,
  chartRenderMode: 'dashboard' as const,
  isViewLocked: false,
}
vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn((sel?: (s: typeof etat) => unknown) => (typeof sel === 'function' ? sel(etat) : etat)),
}))

import TreeTaxonomique from '../TreeTaxonomique'

const sp = (regne: string, phylum: string): TaxoSpecies => ({ regne, phylum, classe: null, ordre: null, famille: null })
const DATA = new Map<string, TaxoSpecies>([
  ['1', sp('Animalia', 'Chordata')],
  ['2', sp('Animalia', 'Arthropoda')],
  ['3', sp('Plantae', 'Tracheophyta')],
])
function source(filtrage?: FiltrageArbre): HierarchySource {
  return { speciesData: DATA, observedCdRefs: new Set(DATA.keys()), cdRefByNode: new Map(), ...(filtrage ? { filtrage } : {}) }
}
const enfant = (nom: string) => capture.data?.children?.find((c) => c.name === nom)

beforeEach(() => {
  capture.data = null
  capture.onNodeClick = null
  capture.nodeColor = null
  setTaxoFocus.mockClear()
})

describe('Arbre : arbre filtré (mode espèce)', () => {
  it('⭐ griser : arbre entier, le nœud hors sélection est gris et son clic ne fait rien', async () => {
    render(<TreeTaxonomique codeZone="" treeSource={source({ selection: new Set(['1', '2']), mode: 'griser' })} />)
    await waitFor(() => expect(capture.onNodeClick).not.toBeNull())
    const plantes = enfant('Plantae')!
    expect(plantes.retenues).toBe(0)
    expect(capture.nodeColor!({ uid: 'Vivant.Plantae', data: plantes })).toBe(ETEINT_COULEUR)
    expect(capture.nodeColor!({ uid: 'Vivant.Animalia', data: enfant('Animalia')! })).not.toBe(ETEINT_COULEUR)
    act(() => capture.onNodeClick!({ isLeaf: false, data: plantes }, {}))
    expect(setTaxoFocus).not.toHaveBeenCalled()
    act(() => capture.onNodeClick!({ isLeaf: false, data: enfant('Animalia')! }, {}))
    expect(setTaxoFocus).toHaveBeenCalledWith('selectedRegne', 'Animalia')
  })

  it('⭐ retirer : le nœud hors sélection n’est pas dans les données', async () => {
    render(<TreeTaxonomique codeZone="" treeSource={source({ selection: new Set(['1', '2']), mode: 'retirer' })} />)
    await waitFor(() => expect(capture.data).not.toBeNull())
    // Un seul règne retenu : l'auto-drill du composant descend la chaîne linéaire, la vue
    // s'ouvre sous Animalia (même effet que la racine implicite des autres représentations).
    const noms = JSON.stringify(capture.data)
    expect(noms).not.toContain('Plantae')
    expect(noms).toContain('Chordata')
  })

  it('le nœud éteint porte `aria-disabled` dans le `nodeComponent` (garde statique)', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/dashboards/TreeTaxonomique.tsx'), 'utf8')
    expect(src).toMatch(/data-testid=\{`node\.\$\{node\.uid\}`\}[\s\S]{0,200}\{\.\.\.attributsNoeud\(node\.data\)\}/)
  })
})
