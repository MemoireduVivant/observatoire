// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-6 AC2/AC3/AC13 — `<BumpStatutsLRPresentation>` props-only (@nivo/line).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

interface Captured { data: any; onClick?: (p: any) => void; colors: any; legends: any[]; margin: { right: number } }
let captured: Captured | null = null
vi.mock('@nivo/line', () => ({
  ResponsiveLine: (props: Captured) => { captured = props; return <div data-testid="line" /> },
  isPoint: () => true,
}))

import BumpStatutsLRPresentation from '../BumpStatutsLRPresentation'

const SERIES = [
  { id: 'VU', data: [{ x: 2010, y: 1 }, { x: 2011, y: 2 }] },
  { id: 'LC', data: [{ x: 2010, y: 1 }, { x: 2011, y: null }] },
]

describe('BumpStatutsLRPresentation', () => {
  beforeEach(() => { captured = null })

  it('rend la ligne (props-only)', () => {
    render(<BumpStatutsLRPresentation series={SERIES} yMax={2} />)
    expect(captured!.data.length).toBe(2)
  })

  // backlog-mobile-3 (AC1, AC2) — la légende du bump n'a pas de geste : elle ne vit que multi-série.
  it('une seule catégorie LR : pas de légende, marge droite libérée à 20 (AC1)', () => {
    render(<BumpStatutsLRPresentation series={[SERIES[0]]} yMax={2} />)
    expect(captured!.legends).toEqual([])
    expect(captured!.margin.right).toBe(20)
  })

  it('plusieurs catégories : légende et réserve de 110 inchangées (AC2)', () => {
    render(<BumpStatutsLRPresentation series={SERIES} yMax={2} />)
    expect(captured!.legends).toHaveLength(1)
    expect(captured!.legends[0]).toMatchObject({ anchor: 'right', translateX: 105, itemWidth: 85 })
    expect(captured!.margin.right).toBe(110)
  })

  it('séries vides → NoDataAnimation', () => {
    render(<BumpStatutsLRPresentation series={[]} yMax={10} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('sans onSelect : onClick absent (affordance gated)', () => {
    render(<BumpStatutsLRPresentation series={SERIES} yMax={2} />)
    expect(captured!.onClick).toBeUndefined()
  })

  it('clic point → {dim:redListCategory}', () => {
    const onSelect = vi.fn()
    render(<BumpStatutsLRPresentation series={SERIES} yMax={2} onSelect={onSelect} />)
    captured!.onClick!({ seriesId: 'VU', data: { x: 2011, y: 2 } })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'VU' })
  })

  it('activeLR : série hors-sélection grisée', () => {
    render(<BumpStatutsLRPresentation series={SERIES} yMax={2} onSelect={vi.fn()} activeLR="VU" />)
    expect(captured!.colors({ id: 'LC' })).toBe('#d1d5db')
    expect(captured!.colors({ id: 'VU' })).not.toBe('#d1d5db')
  })
})
