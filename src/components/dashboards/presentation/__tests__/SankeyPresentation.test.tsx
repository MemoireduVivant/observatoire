// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-6 AC2/AC3/AC13 — `<SankeyPresentation>` props-only (@nivo/sankey).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))
vi.mock('@/hooks/useStableColors', () => ({ useStableColors: () => ['#2d5016', '#4a7c59'] }))

interface Captured { data: any; onClick?: (d: any) => void; colors: any }
let captured: Captured | null = null
vi.mock('@nivo/sankey', () => ({
  ResponsiveSankey: (props: Captured) => { captured = props; return <div data-testid="sankey" /> },
}))

import SankeyPresentation from '../SankeyPresentation'

const NODES = [{ id: 'Oiseaux' }, { id: 'VU' }, { id: 'Insectes' }, { id: 'Non évalué' }]
const LINKS = [
  { source: 'Oiseaux', target: 'VU', value: 2 },
  { source: 'Insectes', target: 'Non évalué', value: 1 },
]
const node = (id: string) => ({ id, sourceLinks: [], targetLinks: [] })
const link = (s: string, t: string) => ({ source: { id: s }, target: { id: t }, value: 1 })

describe('SankeyPresentation', () => {
  beforeEach(() => { captured = null })

  it('rend le sankey (props-only)', () => {
    render(<SankeyPresentation nodes={NODES} links={LINKS} />)
    expect(captured!.data.links.length).toBe(2)
  })

  it('données vides → NoDataAnimation', () => {
    render(<SankeyPresentation nodes={[]} links={[]} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('sans onSelect : onClick absent (affordance gated)', () => {
    render(<SankeyPresentation nodes={NODES} links={LINKS} />)
    expect(captured!.onClick).toBeUndefined()
  })

  it('clic nœud groupe → {dim:groupe}', () => {
    const onSelect = vi.fn()
    render(<SankeyPresentation nodes={NODES} links={LINKS} onSelect={onSelect} />)
    captured!.onClick!(node('Oiseaux'))
    expect(onSelect).toHaveBeenCalledWith({ dim: 'groupe', value: 'Oiseaux' })
  })

  it('clic nœud LR → {dim:redListCategory}', () => {
    const onSelect = vi.fn()
    render(<SankeyPresentation nodes={NODES} links={LINKS} onSelect={onSelect} />)
    captured!.onClick!(node('VU'))
    expect(onSelect).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'VU' })
  })

  it('clic lien biaxial → DEUX gestes (groupe + redListCategory)', () => {
    const onSelect = vi.fn()
    render(<SankeyPresentation nodes={NODES} links={LINKS} onSelect={onSelect} />)
    captured!.onClick!(link('Oiseaux', 'VU'))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(onSelect).toHaveBeenCalledWith({ dim: 'groupe', value: 'Oiseaux' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'VU' })
  })

  it('activeLR : nœud LR hors-sélection grisé', () => {
    render(<SankeyPresentation nodes={NODES} links={LINKS} onSelect={vi.fn()} activeLR="VU" />)
    expect(captured!.colors({ id: 'EN' })).toBe('#d1d5db')
    expect(captured!.colors({ id: 'VU' })).not.toBe('#d1d5db')
  })
})
