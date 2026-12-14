// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests présentation PURE `AreaBumpFamillesPresentation` (story 18-46, AC1/AC6/AC9).
 * Couvre : grisage P6 piloté par `activeFamille` (sur l'`id`, pas sur `y`), gate « min 3 années »,
 * repli « Aucune donnée », `y:0` préservé (valeurs brutes), affordance de clic (`onSelect`) et mode
 * lecture seule (sans `onSelect`).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import AreaBumpFamillesPresentation from '../AreaBumpFamillesPresentation'
import type { AreaBumpFamilleSerie } from '../AreaBumpFamillesPresentation'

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
let capturedData: AreaBumpFamilleSerie[] | null = null
let capturedOnClick: ((datum: { id: string }) => void) | undefined
vi.mock('@nivo/bump', () => ({
  ResponsiveAreaBump: ({ colors, data, onClick }: { colors: unknown; data: AreaBumpFamilleSerie[]; onClick?: (d: { id: string }) => void }) => {
    capturedColors = colors
    capturedData = data
    capturedOnClick = onClick
    return <div data-testid="area-bump" />
  },
}))

const GRAY = '#d1d5db'

// 3 familles × 3 années (passe le gate ≥ 3 ans). Valeurs brutes, certaines à 0.
const series3: AreaBumpFamilleSerie[] = [
  { id: 'A', data: [{ x: 2020, y: 100 }, { x: 2021, y: 90 }, { x: 2022, y: 0 }] },
  { id: 'B', data: [{ x: 2020, y: 40 }, { x: 2021, y: 70 }, { x: 2022, y: 95 }] },
  { id: 'C', data: [{ x: 2020, y: 5 }, { x: 2021, y: 0 }, { x: 2022, y: 12 }] },
]

describe('AreaBumpFamillesPresentation (story 18-46)', () => {
  it('AC9 — < 3 années distinctes ⇒ message « Données insuffisantes »', () => {
    const series2: AreaBumpFamilleSerie[] = [
      { id: 'A', data: [{ x: 2020, y: 10 }, { x: 2021, y: 12 }] },
      { id: 'B', data: [{ x: 2020, y: 20 }, { x: 2021, y: 22 }] },
    ]
    render(<AreaBumpFamillesPresentation series={series2} />)
    expect(screen.getByTestId('no-data').textContent).toContain('minimum 3 années')
  })

  it('AC9 — séries vides ⇒ « Aucune donnée disponible »', () => {
    render(<AreaBumpFamillesPresentation series={[]} />)
    expect(screen.getByTestId('no-data').textContent).toContain('Aucune donnée')
  })

  it('AC3/G — y:0 préservé (valeurs brutes, jamais null)', () => {
    render(<AreaBumpFamillesPresentation series={series3} />)
    expect(screen.getByTestId('area-bump')).toBeDefined()
    const zeroPoint = capturedData!.find((s) => s.id === 'A')!.data.find((d) => d.x === 2022)!
    expect(zeroPoint.y).toBe(0)
  })

  it('AC6 — sans activeFamille : couleurs stables (aucun grisage)', () => {
    render(<AreaBumpFamillesPresentation series={series3} />)
    expect(capturedColors).toEqual(['#111', '#222', '#333'])
  })

  it('AC6 — activeFamille grise les rubans hors-sélection (P6, sur l\'id)', () => {
    render(<AreaBumpFamillesPresentation series={series3} activeFamille="B" />)
    // seule B garde sa couleur ; A et C sont grisées.
    expect(capturedColors).toEqual([GRAY, '#222', GRAY])
  })

  it('AC5 — clic émet onSelect { dim:"famille", value }', () => {
    const onSelect = vi.fn()
    render(<AreaBumpFamillesPresentation series={series3} onSelect={onSelect} />)
    expect(capturedOnClick).toBeTypeOf('function')
    capturedOnClick!({ id: 'B' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'famille', value: 'B' })
  })

  it('lecture seule (sans onSelect) ⇒ pas de handler de clic Nivo', () => {
    capturedOnClick = undefined
    render(<AreaBumpFamillesPresentation series={series3} />)
    expect(capturedOnClick).toBeUndefined()
  })
})
