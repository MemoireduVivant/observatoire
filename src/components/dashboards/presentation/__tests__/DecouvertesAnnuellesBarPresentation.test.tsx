// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 18-58 AC3/AC6 — `<DecouvertesAnnuellesBarPresentation>` props-only.
 * Monte SANS store ni provider. Mock @nivo/bar pour capturer les props.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

interface CapturedBar {
  data: any[]
  keys: string[]
  indexBy: string
  onClick?: (bar: { indexValue: string }) => void
  colors: any
  tooltip?: (arg: any) => any
  gridYValues?: number[]
  axisBottom: { tickRotation: number; tickValues: string[] }
  axisLeft: { tickValues: number[]; format: (v: number) => string }
}
let captured: CapturedBar | null = null
// backlog-mobile-6 — la présentation mesure par `ResponsiveWrapper` : taille fournie par le factice.
vi.mock('@nivo/core', async (orig) => ({
  ...(await orig<typeof import('@nivo/core')>()),
  ResponsiveWrapper: (await import('@/test/nivoTaille')).ResponsiveWrapperFactice,
}))
vi.mock('@nivo/bar', () => ({
  Bar: (props: CapturedBar) => {
    captured = props
    return <div data-testid="bar">{props.data.length} rows / {props.keys.join(',')}</div>
  },
}))

import DecouvertesAnnuellesBarPresentation from '../DecouvertesAnnuellesBarPresentation'
import { reglerTailleNivo } from '@/test/nivoTaille'

const FIXTURE = [
  { année: '2019', 'Nouvelles espèces': 4 },
  { année: '2020', 'Nouvelles espèces': 12 },
]

describe('DecouvertesAnnuellesBarPresentation', () => {
  beforeEach(() => { captured = null; reglerTailleNivo() })

  it('rend la série fiche (props-only, sans crash) — keys/indexBy parité territoire', () => {
    render(<DecouvertesAnnuellesBarPresentation points={FIXTURE} />)
    expect(captured!.data.length).toBe(2)
    expect(captured!.keys).toEqual(['Nouvelles espèces'])
    expect(captured!.indexBy).toBe('année')
  })

  it('points vides → NoDataAnimation', () => {
    render(<DecouvertesAnnuellesBarPresentation points={[]} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('sans onSelect : onClick absent (affordance gated — AC3)', () => {
    render(<DecouvertesAnnuellesBarPresentation points={FIXTURE} />)
    expect(captured!.onClick).toBeUndefined()
  })

  it('clic barre → ChartSelection {dim:annee, value:year} (AC3/AC6)', () => {
    const onSelect = vi.fn()
    render(<DecouvertesAnnuellesBarPresentation points={FIXTURE} onSelect={onSelect} />)
    captured!.onClick!({ indexValue: '2020' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'annee', value: 2020 })
  })

  it('activeSelection grise les années hors-sélection (surlignage P6 — AC6)', () => {
    render(
      <DecouvertesAnnuellesBarPresentation
        points={FIXTURE}
        onSelect={vi.fn()}
        activeSelection={{ dim: 'annee', value: 2020 }}
      />,
    )
    expect(typeof captured!.colors).toBe('function')
    expect(captured!.colors({ indexValue: '2019', data: FIXTURE[0] })).toBe('#d1d5db')
    expect(captured!.colors({ indexValue: '2020', data: FIXTURE[1] })).not.toBe('#d1d5db')
  })

  const tipArg = { indexValue: '2020', value: 12, color: '#2d5016' }

  it('tooltip rend label + contexte Année + action ssi filterable (AC3)', () => {
    render(<DecouvertesAnnuellesBarPresentation points={FIXTURE} onSelect={vi.fn()} />)
    const { getByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(getByText('Nouvelles espèces')).toBeInTheDocument()
    expect(getByText('Année :')).toBeInTheDocument()
    expect(getByText(/2020/)).toBeInTheDocument()
    expect(getByText(/Cliquez pour filtrer par année/)).toBeInTheDocument()
  })

  it('tooltip sans onSelect → AUCUNE action (affordance gated)', () => {
    render(<DecouvertesAnnuellesBarPresentation points={FIXTURE} />)
    const { queryByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(queryByText(/Cliquez/)).not.toBeInTheDocument()
  })

  it('effortDisclaimer rendu en légende quand fourni (P-EFFORT — Décision J)', () => {
    render(<DecouvertesAnnuellesBarPresentation points={FIXTURE} effortDisclaimer="Un creux peut refléter un moindre effort de prospection." />)
    expect(screen.getByText(/moindre effort de prospection/)).toBeInTheDocument()
  })

  it('effortDisclaimer absent → aucune légende parasite', () => {
    render(<DecouvertesAnnuellesBarPresentation points={FIXTURE} />)
    expect(screen.queryByText(/effort de prospection/)).not.toBeInTheDocument()
  })
  // backlog-mobile-6 (AC5) — source n° 1 de l'item « Ticks d'axe Y dupliqués » (Epic 28) :
  // `Math.floor` sans `tickValues` écrivait « 0, 0, 1, 1, 2… » sur un petit domaine.
  it('AC5 : domaine 0 à 3 → 0, 1, 2, 3, sans doublon ni ligne de grille muette', () => {
    render(<DecouvertesAnnuellesBarPresentation points={[{ année: '2019', 'Nouvelles espèces': 1 }, { année: '2020', 'Nouvelles espèces': 3 }]} />)
    expect(captured!.axisLeft.tickValues).toEqual([0, 1, 2, 3])
    expect(captured!.axisLeft.tickValues.map(captured!.axisLeft.format)).toEqual(['0', '1', '2', '3'])
    expect(captured!.gridYValues).toEqual([0, 1, 2, 3])
  })

  it('AC3 : années à plat, étiquetées selon la place', () => {
    const points = Array.from({ length: 26 }, (_, i) => ({ année: String(2000 + i), 'Nouvelles espèces': i }))
    reglerTailleNivo({ width: 370, height: 360 }) // 370 − 60 − 20 = 290 px
    render(<DecouvertesAnnuellesBarPresentation points={points} />)
    expect(captured!.axisBottom.tickRotation).toBe(0)
    expect(captured!.axisBottom.tickValues).toEqual(['2000', '2005', '2010', '2015', '2020', '2025'])
  })
})
