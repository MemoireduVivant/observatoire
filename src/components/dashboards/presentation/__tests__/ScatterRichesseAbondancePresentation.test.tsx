// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests présentation PURE `ScatterRichesseAbondancePresentation` (story 18-49, AC1/AC5/AC6).
 * Couvre : projection brute → point Nivo, grisage P6 piloté par `activeFamille`, affordance de
 * clic (`onSelect` → `{ dim:'famille', value }`), mode lecture seule (sans `onSelect` ⇒ pas
 * d'action tooltip ni de handler), tooltip miroir comparaison.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import ScatterRichesseAbondancePresentation from '../ScatterRichesseAbondancePresentation'
import type { ScatterRichessePoint } from '../ScatterRichesseAbondancePresentation'

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111', '#222', '#333'] }))
vi.mock('@/hooks/useStableColors', () => ({
  // couleur stable distincte par index (A=#111, B=#222, C=#333)
  useStableColors: (items: string[]) => items.map((_, i) => ['#111', '#222', '#333'][i] ?? '#999'),
}))
vi.mock('@/contexts/ComparisonScaleContext', () => ({ useComparisonScale: () => undefined }))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type ScatterNode = { data: { x: number; y: number; originalY: number; groupe: string }; color: string; serieId: string }
type TooltipFn = (args: { node: ScatterNode }) => React.ReactElement

let capturedColors: unknown = null
let capturedOnClick: ((node: { serieId: string }) => void) | undefined
let capturedTooltip: TooltipFn | null = null
vi.mock('@nivo/scatterplot', () => ({
  ResponsiveScatterPlot: ({ colors, onClick, tooltip }: { colors: unknown; onClick?: (n: { serieId: string }) => void; tooltip: TooltipFn }) => {
    capturedColors = colors
    capturedOnClick = onClick
    capturedTooltip = tooltip
    return <div data-testid="scatter" />
  },
}))

const GRAY = '#d1d5db'

// 3 familles (1 point chacune).
const points3: ScatterRichessePoint[] = [
  { id: 'A', richesse: 5, nbObs: 50, groupe: 'Oiseaux' },
  { id: 'B', richesse: 3, nbObs: 20, groupe: 'Insectes' },
  { id: 'C', richesse: 8, nbObs: 120, groupe: 'Plantes' },
]

describe('ScatterRichesseAbondancePresentation (story 18-49)', () => {
  it('points vides ⇒ « Aucune donnée disponible »', () => {
    render(<ScatterRichesseAbondancePresentation points={[]} />)
    expect(screen.getByTestId('no-data').textContent).toContain('Aucune donnée')
  })

  it('AC6 — sans activeFamille : couleurs stables (aucun grisage)', () => {
    render(<ScatterRichesseAbondancePresentation points={points3} />)
    expect(screen.getByTestId('scatter')).toBeDefined()
    expect(capturedColors).toEqual(['#111', '#222', '#333'])
  })

  it('AC6 — activeFamille grise les points hors-sélection (P6)', () => {
    render(<ScatterRichesseAbondancePresentation points={points3} activeFamille="B" />)
    // seule B garde sa couleur ; A et C sont grisées.
    expect(capturedColors).toEqual([GRAY, '#222', GRAY])
  })

  it('AC5 — clic point émet onSelect { dim:"famille", value }', () => {
    const onSelect = vi.fn()
    render(<ScatterRichesseAbondancePresentation points={points3} onSelect={onSelect} />)
    expect(capturedOnClick).toBeTypeOf('function')
    capturedOnClick!({ serieId: 'B' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'famille', value: 'B' })
  })

  it('lecture seule (sans onSelect) ⇒ pas de handler de clic Nivo + pas d’action tooltip', () => {
    capturedOnClick = undefined
    capturedTooltip = null
    render(<ScatterRichesseAbondancePresentation points={points3} />)
    expect(capturedOnClick).toBeUndefined()
    expect(capturedTooltip).not.toBeNull()
    const node: ScatterNode = { data: { x: 5, y: 50, originalY: 50, groupe: 'Oiseaux' }, color: '#111', serieId: 'A' }
    const { container } = render(capturedTooltip!({ node }))
    expect(container.textContent).not.toContain('Cliquez pour filtrer')
  })

  it('AC5 — tooltip filtrable rend l’action « Cliquez pour filtrer par famille »', () => {
    render(<ScatterRichesseAbondancePresentation points={points3} onSelect={vi.fn()} />)
    const node: ScatterNode = { data: { x: 5, y: 50, originalY: 50, groupe: 'Oiseaux' }, color: '#111', serieId: 'A' }
    const { container } = render(capturedTooltip!({ node }))
    expect(container.textContent).toContain('Cliquez pour filtrer par famille')
  })

  it('tooltip miroir comparaison rend les deux territoires', () => {
    render(
      <ScatterRichesseAbondancePresentation
        points={points3}
        onSelect={vi.fn()}
        comparison={{ valueMap: new Map([['A', 99]]) }}
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />,
    )
    const node: ScatterNode = { data: { x: 5, y: 50, originalY: 50, groupe: 'Oiseaux' }, color: '#111', serieId: 'A' }
    const { container } = render(capturedTooltip!({ node }))
    expect(container.textContent).toContain('Abbeville')
    expect(container.textContent).toContain('Amiens')
  })
})
