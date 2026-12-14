// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-6 AC2/AC3/AC13 — `<SunburstTaxonomiquePresentation>` props-only (@nivo/sunburst).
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

interface Captured { data: any; onClick?: (n: any) => void; colors: any }
let captured: Captured | null = null
vi.mock('@nivo/sunburst', () => ({
  ResponsiveSunburst: (props: Captured) => { captured = props; return <div data-testid="sunburst" /> },
}))

import SunburstTaxonomiquePresentation from '../SunburstTaxonomiquePresentation'

const TREE = {
  id: 'root',
  children: [{ id: 'Animalia', color: '#111', children: [{ id: 'Aves', color: '#222', value: 5 }] }],
}

describe('SunburstTaxonomiquePresentation', () => {
  beforeEach(() => { captured = null })

  it('rend le sunburst (props-only)', () => {
    render(<SunburstTaxonomiquePresentation data={TREE} />)
    expect(captured!.data.id).toBe('root')
  })

  it('data null → NoDataAnimation', () => {
    render(<SunburstTaxonomiquePresentation data={null} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('clic profondeur 3 → {dim:ordre}', () => {
    const onSelect = vi.fn()
    render(<SunburstTaxonomiquePresentation data={TREE} onSelect={onSelect} />)
    captured!.onClick!({ depth: 3, id: 'Passeriformes|Aves|Animalia' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'ordre', value: 'Passeriformes' })
  })

  it('clic profondeur 4 sans ordre actif → ordre parent + famille', () => {
    const onSelect = vi.fn()
    render(<SunburstTaxonomiquePresentation data={TREE} onSelect={onSelect} activeOrdre={null} />)
    captured!.onClick!({ depth: 4, id: 'Turdidae|Passeriformes|Aves|Animalia' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'ordre', value: 'Passeriformes' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'famille', value: 'Turdidae' })
  })

  it('clic profondeur 4 avec ordre déjà actif → famille seule', () => {
    const onSelect = vi.fn()
    render(<SunburstTaxonomiquePresentation data={TREE} onSelect={onSelect} activeOrdre="Passeriformes" />)
    captured!.onClick!({ depth: 4, id: 'Turdidae|Passeriformes|Aves|Animalia' })
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith({ dim: 'famille', value: 'Turdidae' })
  })

  it('nœud sans couleur → fallback couleur calculée (chemin fiche)', () => {
    render(<SunburstTaxonomiquePresentation data={TREE} />)
    const color = captured!.colors({ id: 'Famille X', depth: 5, data: {} })
    expect(typeof color).toBe('string')
    expect(color).toMatch(/^#/)
  })
})
