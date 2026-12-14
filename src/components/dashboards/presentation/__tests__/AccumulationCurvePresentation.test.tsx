// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story prep-postepic16-9 AC1/AC3 — `<AccumulationCurvePresentation>` props-only (@nivo/line).
 * Monte SANS store ni provider. Mock @nivo/line pour capturer les props. Métrique-agnostique :
 * les fixtures portent un cumul générique (`y`) + `previousY` (delta tooltip).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

interface CapturedLine {
  data: Array<{ id: string; data: Array<{ x: number; y: number; previousY?: number }> }>
  xScale?: { type: string; min?: number | 'auto'; max?: number | 'auto'; nice?: boolean }
  yScale?: { nice?: boolean }
  gridYValues?: number[]
  axisBottom?: { tickValues?: number[]; tickRotation?: number }
  axisLeft?: { legend?: string; tickValues?: number[]; format?: (v: number) => string }
  layers?: unknown[]
  onClick?: (point: { data: { x: number } }) => void
  colors?: unknown
  tooltip?: (arg: { point: { color: string; data: { x: number; y: number; previousY?: number } } }) => React.ReactNode
}
let captured: CapturedLine | null = null
// backlog-mobile-6 — la présentation mesure par `ResponsiveWrapper` : taille fournie par le factice.
vi.mock('@nivo/core', async (orig) => ({
  ...(await orig<typeof import('@nivo/core')>()),
  ResponsiveWrapper: (await import('@/test/nivoTaille')).ResponsiveWrapperFactice,
}))
vi.mock('@nivo/line', () => ({
  Line: (props: CapturedLine) => { captured = props; return <div data-testid="line" /> },
  isPoint: () => true,
}))

import AccumulationCurvePresentation from '../AccumulationCurvePresentation'
import { reglerTailleNivo } from '@/test/nivoTaille'

const FIXTURE = [
  { x: 2010, y: 5 },
  { x: 2015, y: 12, previousY: 5 },
  { x: 2020, y: 20, previousY: 12 },
]

const baseProps = {
  yLegend: 'Observations cumulées',
  cumulUnit: 'observations cumulées',
  deltaLabel: (n: number) => `+${n} observation(s) cette année`,
}

describe('AccumulationCurvePresentation', () => {
  beforeEach(() => { captured = null; reglerTailleNivo() })

  it('rend la courbe cumulative (props-only, série keyée serieId)', () => {
    render(<AccumulationCurvePresentation data={FIXTURE} serieId="Observations cumulées" {...baseProps} />)
    expect(captured!.data[0].id).toBe('Observations cumulées')
    expect(captured!.data[0].data).toHaveLength(3)
    expect(captured!.axisLeft?.legend).toBe('Observations cumulées')
  })

  it('xScale linear borné sur les années (gaps visibles), domaine exact, années à plat', () => {
    render(<AccumulationCurvePresentation data={FIXTURE} {...baseProps} />)
    expect(captured!.xScale).toEqual({ type: 'linear', min: 2010, max: 2020, nice: false })
    // 600 − 80 − 30 = 490 px pour 11 années : toutes, y compris celles sans point (gaps)
    expect(captured!.axisBottom?.tickValues).toEqual([2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020])
    expect(captured!.axisBottom?.tickRotation).toBe(0)
  })

  // backlog-mobile-6 (D4, AC3) — l'ancien pas `ceil(étendue / 6)` + max forcé n'existe plus.
  it('AC3 : faute de place, les années multiples de k (150 px intérieurs, 11 années → k = 5)', () => {
    reglerTailleNivo({ width: 260, height: 360 })
    render(<AccumulationCurvePresentation data={FIXTURE} {...baseProps} />)
    expect(captured!.axisBottom?.tickValues).toEqual([2010, 2015, 2020])
  })

  it('AC5 : domaine 0 à 3 → 0, 1, 2, 3, plus de Math.floor qui duplique', () => {
    render(<AccumulationCurvePresentation data={[{ x: 2019, y: 1 }, { x: 2020, y: 3, previousY: 1 }]} {...baseProps} />)
    expect(captured!.axisLeft?.tickValues).toEqual([0, 1, 2, 3])
    expect(captured!.axisLeft?.tickValues!.map(captured!.axisLeft!.format!)).toEqual(['0', '1', '2', '3'])
    expect(captured!.gridYValues).toEqual([0, 1, 2, 3])
    expect(captured!.yScale?.nice).toBe(false)
  })

  it('sans onSelect : onClick absent (affordance gated — AC3)', () => {
    render(<AccumulationCurvePresentation data={FIXTURE} {...baseProps} />)
    expect(captured!.onClick).toBeUndefined()
  })

  it('clic point → ChartSelection {dim:annee, value:year} (AC3)', () => {
    const onSelect = vi.fn()
    render(<AccumulationCurvePresentation data={FIXTURE} {...baseProps} onSelect={onSelect} />)
    captured!.onClick!({ data: { x: 2020 } })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'annee', value: 2020 })
  })

  it('activeSelection → couche surlignage rendue + atténuation (couleur grise)', () => {
    render(<AccumulationCurvePresentation data={FIXTURE} {...baseProps} activeSelection={{ dim: 'annee', value: 2015 }} />)
    // Atténuation : la série passe en gris quand un surlignage est actif (P6)
    expect(captured!.colors).toEqual(['#d1d5db'])
    // La couche de surlignage est insérée (12 layers de base + 1 highlight = présence d'une fonction)
    const hasCustomLayer = captured!.layers!.some((l) => typeof l === 'function')
    expect(hasCustomLayer).toBe(true)
  })

  it('sans surlignage : pas de couche custom, couleur de rampe', () => {
    render(<AccumulationCurvePresentation data={FIXTURE} {...baseProps} />)
    const hasCustomLayer = captured!.layers!.some((l) => typeof l === 'function')
    expect(hasCustomLayer).toBe(false)
  })

  // AC3 — tooltip standardisé via ChartTooltipContent
  const pointArg = { point: { color: '#2d5016', data: { x: 2020, y: 20, previousY: 12 } } }

  it('tooltip rend label + value + unit + delta + action ssi filterable (AC3)', () => {
    render(<AccumulationCurvePresentation data={FIXTURE} {...baseProps} onSelect={vi.fn()} />)
    const { getByText } = render(<>{captured!.tooltip!(pointArg)}</>)
    expect(getByText('2020')).toBeInTheDocument()
    expect(getByText(/observations cumulées/)).toBeInTheDocument()
    // delta = cumul - previousY = 8
    expect(getByText(/\+8 observation\(s\) cette année/)).toBeInTheDocument()
    expect(getByText(/Cliquez pour filtrer par année/)).toBeInTheDocument()
  })

  it('tooltip sans onSelect → AUCUNE action « Cliquez » (affordance gated — AC3)', () => {
    render(<AccumulationCurvePresentation data={FIXTURE} {...baseProps} />)
    const { queryByText } = render(<>{captured!.tooltip!(pointArg)}</>)
    expect(queryByText(/Cliquez/)).not.toBeInTheDocument()
    // delta reste affiché (informatif, indépendant de l'affordance de clic)
    expect(queryByText(/\+8 observation/)).toBeInTheDocument()
  })

  it('tooltip : pastille couleur = couleur du point (AC3)', () => {
    render(<AccumulationCurvePresentation data={FIXTURE} {...baseProps} />)
    const { container } = render(<>{captured!.tooltip!(pointArg)}</>)
    const dot = container.querySelector('.w-3.h-3') as HTMLElement
    expect(dot).toBeTruthy()
    const probe = render(<div style={{ backgroundColor: '#2d5016' }} />).container.firstChild as HTMLElement
    expect(dot.style.backgroundColor).toBe(probe.style.backgroundColor)
  })

  it('data vide → NoDataAnimation', () => {
    render(<AccumulationCurvePresentation data={[]} {...baseProps} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })
})
