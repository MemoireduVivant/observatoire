// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests présentation PURE `GroupBubblePresentation` (story 18-47, AC1/AC6).
 * Couvre : geste de clic neutre `{dim, value}`, grisage P6 piloté par `activeGroupe`,
 * affordance d'action du tooltip (filterable vs lecture seule), branche comparaison,
 * repli « Aucune donnée ».
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import GroupBubblePresentation from '../GroupBubblePresentation'
import type { GroupBubbleDatum } from '../GroupBubblePresentation'

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111', '#222', '#333'] }))
vi.mock('@/hooks/useStableColors', () => ({
  useStableColors: (items: string[]) => items.map((_, i) => ['#111', '#222', '#333'][i] ?? '#999'),
}))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type Node = { id: string; depth: number; color?: string }
type TooltipFn = (args: { id: string; value: number; color: string }) => React.ReactElement
let capturedColors: ((node: Node) => string) | undefined
let capturedOnClick: ((node: { id: string }) => void) | undefined
let capturedTooltip: TooltipFn | undefined

vi.mock('@nivo/circle-packing', () => ({
  ResponsiveCirclePacking: ({ colors, onClick, tooltip }: {
    colors: (node: Node) => string
    onClick?: (node: { id: string }) => void
    tooltip: TooltipFn
  }) => {
    capturedColors = colors
    capturedOnClick = onClick
    capturedTooltip = tooltip
    return <div data-testid="circle-packing" />
  },
}))

const GRAY = '#d1d5db'

const bubbles: GroupBubbleDatum[] = [
  { id: 'Oiseaux', value: 30 },
  { id: 'Insectes', value: 20 },
  { id: 'Mammifères', value: 10 },
]

function baseProps() {
  return { bubbles, colorKey: 'group2', levelLabel: 'groupe', selectDim: 'group2' as const }
}

describe('GroupBubblePresentation (story 18-47)', () => {
  it('AC1 — bulles vides ⇒ « Aucune donnée disponible »', () => {
    render(<GroupBubblePresentation {...baseProps()} bubbles={[]} />)
    expect(screen.getByTestId('no-data').textContent).toContain('Aucune donnée')
  })

  it('AC5 — clic émet onSelect { dim:"group2", value }', () => {
    const onSelect = vi.fn()
    render(<GroupBubblePresentation {...baseProps()} onSelect={onSelect} />)
    expect(capturedOnClick).toBeTypeOf('function')
    capturedOnClick!({ id: 'Insectes' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'group2', value: 'Insectes' })
  })

  it('AC5 — clic sur "root" ne propage aucun geste', () => {
    const onSelect = vi.fn()
    render(<GroupBubblePresentation {...baseProps()} onSelect={onSelect} />)
    capturedOnClick!({ id: 'root' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('lecture seule (sans onSelect) ⇒ pas de handler de clic Nivo', () => {
    capturedOnClick = undefined
    render(<GroupBubblePresentation {...baseProps()} />)
    expect(capturedOnClick).toBeUndefined()
  })

  it('AC6 — sans activeGroupe : couleurs stables (aucun grisage)', () => {
    render(<GroupBubblePresentation {...baseProps()} />)
    expect(capturedColors!({ id: 'Oiseaux', depth: 1 })).toBe('#111')
    expect(capturedColors!({ id: 'Insectes', depth: 1 })).toBe('#222')
    expect(capturedColors!({ id: 'Mammifères', depth: 1 })).toBe('#333')
  })

  it('AC6 — activeGroupe grise les bulles hors-sélection (P6)', () => {
    render(<GroupBubblePresentation {...baseProps()} activeGroupe="Insectes" />)
    expect(capturedColors!({ id: 'Oiseaux', depth: 1 })).toBe(GRAY)
    expect(capturedColors!({ id: 'Insectes', depth: 1 })).toBe('#222')
    expect(capturedColors!({ id: 'Mammifères', depth: 1 })).toBe(GRAY)
  })

  it('AC1 — tooltip rend l’action quand filterable', () => {
    render(<GroupBubblePresentation {...baseProps()} onSelect={vi.fn()} />)
    const { container } = render(capturedTooltip!({ id: 'Oiseaux', value: 30, color: '#111' }))
    expect(container.textContent).toContain('Oiseaux')
    expect(container.textContent).toContain('Cliquez pour filtrer par groupe')
  })

  it('AC1 — tooltip sans action en lecture seule', () => {
    render(<GroupBubblePresentation {...baseProps()} />)
    const { container } = render(capturedTooltip!({ id: 'Oiseaux', value: 30, color: '#111' }))
    expect(container.textContent).toContain('Oiseaux')
    expect(container.textContent).not.toContain('Cliquez pour filtrer')
  })

  it('comparaison : tooltip miroir rend les deux territoires', () => {
    render(
      <GroupBubblePresentation
        {...baseProps()}
        comparisonValueMap={new Map([['Oiseaux', 12]])}
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />,
    )
    const { container } = render(capturedTooltip!({ id: 'Oiseaux', value: 30, color: '#111' }))
    expect(container.textContent).toContain('Abbeville')
    expect(container.textContent).toContain('Amiens')
  })
})
