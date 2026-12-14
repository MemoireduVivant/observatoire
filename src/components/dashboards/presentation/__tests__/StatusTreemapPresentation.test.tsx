// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-5 AC2/AC3/AC7 — `<StatusTreemapPresentation>` props-only (@nivo/treemap).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

interface CapturedTm { data: any; onClick?: (n: any) => void; colors: any; tooltip?: (arg: any) => any }
let captured: CapturedTm | null = null
vi.mock('@nivo/treemap', () => ({
  ResponsiveTreeMap: (props: CapturedTm) => { captured = props; return <div data-testid="treemap" /> },
}))

import StatusTreemapPresentation from '../StatusTreemapPresentation'

const FIXTURE = {
  id: 'Statuts Réglementaires',
  value: 0,
  children: [
    { id: 'Protégé', value: 6 },
    { id: 'Déterminant ZNIEFF', value: 4 },
  ],
}

describe('StatusTreemapPresentation', () => {
  beforeEach(() => { captured = null })

  it('rend le treemap plat (props-only)', () => {
    render(<StatusTreemapPresentation data={FIXTURE} />)
    expect(captured!.data.children.length).toBe(2)
  })

  it('data null → NoDataAnimation', () => {
    render(<StatusTreemapPresentation data={null} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('sans onSelect : onClick absent (affordance gated)', () => {
    render(<StatusTreemapPresentation data={FIXTURE} />)
    expect(captured!.onClick).toBeUndefined()
  })

  it('clic statut → ChartSelection {dim:statutReglementaire, value:id}', () => {
    const onSelect = vi.fn()
    render(<StatusTreemapPresentation data={FIXTURE} onSelect={onSelect} />)
    captured!.onClick!({ id: 'Protégé' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'statutReglementaire', value: 'Protégé' })
  })

  it('clic nœud racine `root` ignoré (garde défensive préservée à l\'identique)', () => {
    const onSelect = vi.fn()
    render(<StatusTreemapPresentation data={FIXTURE} onSelect={onSelect} />)
    captured!.onClick!({ id: 'root' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('activeSelection : statuts hors-sélection grisés', () => {
    render(<StatusTreemapPresentation data={FIXTURE} onSelect={vi.fn()} activeSelection={{ dim: 'statutReglementaire', value: 'Protégé' }} />)
    expect(typeof captured!.colors).toBe('function')
    expect(captured!.colors({ id: 'Déterminant ZNIEFF' })).toBe('#d1d5db')
    expect(captured!.colors({ id: 'Protégé' })).not.toBe('#d1d5db')
  })

  // 16-4 — tooltip standardisé via ChartTooltipContent
  const tipArg = { node: { id: 'Protégé', value: 6, color: '#2d5016' } }

  it('tooltip rend label + value + action ssi filterable (16-4)', () => {
    render(<StatusTreemapPresentation data={FIXTURE} onSelect={vi.fn()} />)
    const { getByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(getByText('Protégé')).toBeInTheDocument()
    expect(getByText(/Cliquez pour filtrer par statut/)).toBeInTheDocument()
  })

  it('tooltip sans onSelect → AUCUNE action (affordance gated — 16-4)', () => {
    render(<StatusTreemapPresentation data={FIXTURE} />)
    const { queryByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(queryByText(/Cliquez/)).not.toBeInTheDocument()
  })

  it('tooltip : garde racine conservée AVANT ChartTooltipContent (AC7)', () => {
    render(<StatusTreemapPresentation data={FIXTURE} onSelect={vi.fn()} />)
    const { container: rootC } = render(<>{captured!.tooltip!({ node: { id: 'root', value: 0, color: '#000' } })}</>)
    expect(rootC.querySelector('.w-3.h-3')).toBeNull()
    const { container: labelC } = render(<>{captured!.tooltip!({ node: { id: 'Statuts réglementaires', value: 0, color: '#000' } })}</>)
    expect(labelC.querySelector('.w-3.h-3')).toBeNull()
  })

  it('tooltip : badge "Filtré" quand statut sélectionné (AC5)', () => {
    render(<StatusTreemapPresentation data={FIXTURE} onSelect={vi.fn()} activeSelection={{ dim: 'statutReglementaire', value: 'Protégé' }} />)
    const { getByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(getByText('Filtré')).toBeInTheDocument()
  })

  it('tooltip : pastille = couleur survol (AC2)', () => {
    render(<StatusTreemapPresentation data={FIXTURE} />)
    const { container } = render(<>{captured!.tooltip!({ node: { id: 'Protégé', value: 6, color: '#123456' } })}</>)
    const dot = container.querySelector('.w-3.h-3') as HTMLElement
    expect(dot.style.backgroundColor).toBe('rgb(18, 52, 86)')
  })
})
