// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-10` (AC1, AC6) — **Galaxie filtrée**, aux termes de Nivo (moteur
 * mocké, props capturées, harnais de `GalaxieRepresentation.test.tsx`). `@nivo/network` ne laisse
 * poser aucun attribut par nœud : pas d'`aria-disabled` ici, la représentation est `aria-hidden`
 * et son accessibilité est déléguée au Tableau, qui le porte.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import type { FiltrageArbre, HierarchySource, TaxoSpecies } from '../types'
import { ETEINT_COULEUR } from '@/lib/especes/segmentPaint'

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))
vi.mock('@/hooks/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => true }))

interface Noeud {
  lbNom: string
  level: number
  rang: string | null
  isUnknown: boolean
}
interface Captured {
  data: { nodes: Noeud[] }
  nodeColor: (n: Noeud) => string
  onClick: (n: { data: Noeud }) => void
}
let captured: Captured | null = null
vi.mock('@nivo/network', () => ({
  ResponsiveNetwork: (props: Captured) => {
    captured = props
    return <div data-testid="network-engine" />
  },
}))

import GalaxieRepresentation from '../GalaxieRepresentation'

const sp = (regne: string, phylum: string): TaxoSpecies => ({ regne, phylum, classe: null, ordre: null, famille: null })
const DATA = new Map<string, TaxoSpecies>([
  ['1', sp('Animalia', 'Chordata')],
  ['2', sp('Plantae', 'Tracheophyta')],
])

function rendre(filtrage?: FiltrageArbre) {
  const onFilterNode = vi.fn()
  const source: HierarchySource = {
    speciesData: DATA,
    observedCdRefs: new Set(DATA.keys()),
    cdRefByNode: new Map(),
    ...(filtrage ? { filtrage } : {}),
  }
  render(<GalaxieRepresentation source={source} activeSelection={null} onFilterNode={onFilterNode} onNavigateSpecies={vi.fn()} />)
  const noeud = (nom: string) => captured!.data.nodes.find((n) => n.lbNom === nom)
  return { noeud, onFilterNode }
}

beforeEach(() => {
  captured = null
})

describe('Galaxie : arbre filtré', () => {
  it('sans filtre : aucun astre gris (statu quo)', () => {
    const { noeud } = rendre()
    expect(captured!.nodeColor(noeud('Plantae')!)).not.toBe(ETEINT_COULEUR)
  })

  it('⭐ griser : l’astre hors sélection est gris, un clic dessus ne fait rien', () => {
    const { noeud, onFilterNode } = rendre({ selection: new Set(['1']), mode: 'griser' })
    expect(captured!.nodeColor(noeud('Plantae')!)).toBe(ETEINT_COULEUR)
    expect(captured!.nodeColor(noeud('Animalia')!)).not.toBe(ETEINT_COULEUR)
    captured!.onClick({ data: noeud('Plantae')! })
    expect(onFilterNode).not.toHaveBeenCalled()
    captured!.onClick({ data: noeud('Animalia')! })
    expect(onFilterNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
  })

  it('⭐ retirer : l’astre hors sélection n’existe pas', () => {
    const { noeud } = rendre({ selection: new Set(['1']), mode: 'retirer' })
    expect(noeud('Plantae')).toBeUndefined()
    expect(noeud('Chordata')).toBeDefined()
  })
})
