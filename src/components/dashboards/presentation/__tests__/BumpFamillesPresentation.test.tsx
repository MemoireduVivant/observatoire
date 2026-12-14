// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests présentation PURE `BumpFamillesPresentation` (story 18-45, AC1/AC6/AC9).
 * Couvre : grisage P6 piloté par `activeFamille`, gate « min 3 années », repli « Aucune donnée »,
 * affordance de clic (`onSelect`) et mode lecture seule (sans `onSelect`).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import BumpFamillesPresentation from '../BumpFamillesPresentation'
import type { BumpFamilleSerie } from '../BumpFamillesPresentation'

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111', '#222', '#333'] }))
vi.mock('@/hooks/useStableColors', () => ({
  // couleur stable distincte par index (A=#111, B=#222, C=#333)
  useStableColors: (items: string[]) => items.map((_, i) => ['#111', '#222', '#333'][i] ?? '#999'),
}))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

let capturedColors: unknown = null
let capturedOnClick: ((serie: { id: string }) => void) | undefined
vi.mock('@nivo/bump', () => ({
  ResponsiveBump: ({ colors, onClick }: { colors: unknown; onClick?: (s: { id: string }) => void }) => {
    capturedColors = colors
    capturedOnClick = onClick
    return <div data-testid="bump" />
  },
}))

const GRAY = '#d1d5db'

// 3 familles × 3 années (passe le gate ≥ 3 ans).
const series3: BumpFamilleSerie[] = [
  { id: 'A', data: [{ x: 2020, y: 1 }, { x: 2021, y: 1 }, { x: 2022, y: 2 }] },
  { id: 'B', data: [{ x: 2020, y: 2 }, { x: 2021, y: 2 }, { x: 2022, y: 1 }] },
  { id: 'C', data: [{ x: 2020, y: 3 }, { x: 2021, y: 3 }, { x: 2022, y: 3 }] },
]

describe('BumpFamillesPresentation (story 18-45)', () => {
  it('AC9 — < 3 années distinctes ⇒ message « Données insuffisantes »', () => {
    const series2: BumpFamilleSerie[] = [
      { id: 'A', data: [{ x: 2020, y: 1 }, { x: 2021, y: 1 }] },
      { id: 'B', data: [{ x: 2020, y: 2 }, { x: 2021, y: 2 }] },
    ]
    render(<BumpFamillesPresentation series={series2} />)
    expect(screen.getByTestId('no-data').textContent).toContain('minimum 3 années')
  })

  it('AC9 — séries vides ⇒ « Aucune donnée disponible »', () => {
    render(<BumpFamillesPresentation series={[]} />)
    expect(screen.getByTestId('no-data').textContent).toContain('Aucune donnée')
  })

  it('AC6 — sans activeFamille : couleurs stables (aucun grisage)', () => {
    render(<BumpFamillesPresentation series={series3} />)
    expect(screen.getByTestId('bump')).toBeDefined()
    expect(capturedColors).toEqual(['#111', '#222', '#333'])
  })

  it('AC6 — activeFamille grise les séries hors-sélection (P6)', () => {
    render(<BumpFamillesPresentation series={series3} activeFamille="B" />)
    // seule B garde sa couleur ; A et C sont grisées.
    expect(capturedColors).toEqual([GRAY, '#222', GRAY])
  })

  it('AC5 — clic émet onSelect { dim:"famille", value }', () => {
    const onSelect = vi.fn()
    render(<BumpFamillesPresentation series={series3} onSelect={onSelect} />)
    expect(capturedOnClick).toBeTypeOf('function')
    capturedOnClick!({ id: 'B' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'famille', value: 'B' })
  })

  it('lecture seule (sans onSelect) ⇒ pas de handler de clic Nivo', () => {
    capturedOnClick = undefined
    render(<BumpFamillesPresentation series={series3} />)
    expect(capturedOnClick).toBeUndefined()
  })
})
