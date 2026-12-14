// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock ResizeObserver (requis par Nivo)
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

// Capture des props transmises à ResponsiveLine
type NormPoint = { x: number; y: number; rawValue: number }
type NormSerie = { id: string; data: NormPoint[] }
let capturedProps: Record<string, unknown> | null = null

vi.mock('@nivo/line', () => ({
  ResponsiveLine: (props: { data: NormSerie[]; [k: string]: unknown }) => {
    capturedProps = props
    return <div data-testid="responsive-line">{props.data.map((s) => s.id).join(',')}</div>
  },
  isPoint: () => true,
}))

import EffortRichesseLinePresentation, {
  EFFORT_RICHESSE_SERIE_IDS,
  type EffortRichesseRawSerie,
} from '../EffortRichesseLinePresentation'
import type { ChartSelection } from '../types'

const GRAY_COLOR = '#d1d5db'

// 2 séries brutes [richesse (Espèces), effort (Observations)] sur 3 années.
//  richesse : 2010→2, 2015→1, 2020→2   (max 2)
//  effort   : 2010→8, 2015→2, 2020→11  (max 11)
const series: EffortRichesseRawSerie[] = [
  { id: EFFORT_RICHESSE_SERIE_IDS.richesse, data: [{ an_obs: 2010, value: 2 }, { an_obs: 2015, value: 1 }, { an_obs: 2020, value: 2 }] },
  { id: EFFORT_RICHESSE_SERIE_IDS.effort, data: [{ an_obs: 2010, value: 8 }, { an_obs: 2015, value: 2 }, { an_obs: 2020, value: 11 }] },
]

beforeEach(() => {
  capturedProps = null
})

describe('EffortRichesseLinePresentation', () => {
  it('rend deux séries (Espèces, Observations) à ResponsiveLine, sans provider comparaison', () => {
    render(<EffortRichesseLinePresentation series={series} />)
    expect(screen.getByTestId('responsive-line')).toBeInTheDocument()
    const data = capturedProps!.data as NormSerie[]
    expect(data).toHaveLength(2)
    expect(data[0].id).toBe('Espèces')
    expect(data[1].id).toBe('Observations')
  })

  // backlog-mobile-3 (D4) — branché sur la règle, sans effet : deux séries par construction.
  it('la légende des deux séries reste, marge du bas inchangée', () => {
    render(<EffortRichesseLinePresentation series={series} />)
    const legends = capturedProps!.legends as unknown[]
    expect(legends).toHaveLength(1)
    expect(legends[0]).toMatchObject({ anchor: 'bottom', translateY: 60, itemWidth: 120 })
    expect((capturedProps!.margin as { bottom: number }).bottom).toBe(70)
  })

  it('absorbe la normalisation % du max par série (valeurs brutes conservées)', () => {
    render(<EffortRichesseLinePresentation series={series} />)
    const data = capturedProps!.data as NormSerie[]
    const esp = data.find((s) => s.id === 'Espèces')!
    const obs = data.find((s) => s.id === 'Observations')!
    // richesse max=2 : 2→100, 1→50, 2→100
    expect(esp.data.find((d) => d.x === 2010)!.y).toBe(100)
    expect(esp.data.find((d) => d.x === 2015)!.y).toBe(50)
    // effort max=11 : 8→73, 2→18, 11→100
    expect(obs.data.find((d) => d.x === 2010)!.y).toBe(73)
    expect(obs.data.find((d) => d.x === 2015)!.y).toBe(18)
    expect(obs.data.find((d) => d.x === 2020)!.y).toBe(100)
    // valeurs brutes conservées
    expect(obs.data.find((d) => d.x === 2020)!.rawValue).toBe(11)
    expect(esp.data.find((d) => d.x === 2010)!.rawValue).toBe(2)
  })

  it('émet onSelect({dim:"annee", value}) au clic point (affordance ON)', () => {
    const onSelect = vi.fn<(sel: ChartSelection) => void>()
    render(<EffortRichesseLinePresentation series={series} onSelect={onSelect} />)
    expect(capturedProps!.onClick).toBeDefined()
    ;(capturedProps!.onClick as (p: { data: { x: number } }) => void)({ data: { x: 2015 } })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'annee', value: 2015 })
  })

  it('désactive le clic (onClick undefined) sans onSelect (affordance OFF)', () => {
    render(<EffortRichesseLinePresentation series={series} />)
    expect(capturedProps!.onClick).toBeUndefined()
  })

  it('grise les séries (colors=[GRAY,GRAY]) + ajoute un layer de surlignage quand activeSelection est posé', () => {
    render(
      <EffortRichesseLinePresentation
        series={series}
        onSelect={vi.fn()}
        activeSelection={{ dim: 'annee', value: 2020 }}
      />,
    )
    expect(capturedProps!.colors).toEqual([GRAY_COLOR, GRAY_COLOR])
    // Le layer custom de surlignage est inséré (fonction) en plus des layers nommés.
    const layers = capturedProps!.layers as unknown[]
    expect(layers.some((l) => typeof l === 'function')).toBe(true)
  })

  it('garde les couleurs normales (pas de grisage) sans activeSelection', () => {
    render(<EffortRichesseLinePresentation series={series} onSelect={vi.fn()} />)
    expect(capturedProps!.colors).not.toEqual([GRAY_COLOR, GRAY_COLOR])
    const layers = capturedProps!.layers as unknown[]
    expect(layers.every((l) => typeof l === 'string')).toBe(true)
  })

  it('tooltip rend les valeurs brutes + « Cliquez pour filtrer par année » quand filtrable', () => {
    render(<EffortRichesseLinePresentation series={series} onSelect={vi.fn()} />)
    const Tooltip = capturedProps!.tooltip as React.ComponentType<{ point: { data: { x: number } } }>
    render(<Tooltip point={{ data: { x: 2010 } }} />)
    expect(screen.getByText('2010')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument() // 2 espèces (brut)
    expect(screen.getByText('8')).toBeInTheDocument() // 8 observations (brut)
    expect(screen.getByText('Cliquez pour filtrer par année')).toBeInTheDocument()
  })

  it('tooltip n\'affiche PAS « Cliquez pour filtrer » sans onSelect (lecture seule)', () => {
    render(<EffortRichesseLinePresentation series={series} />)
    const Tooltip = capturedProps!.tooltip as React.ComponentType<{ point: { data: { x: number } } }>
    render(<Tooltip point={{ data: { x: 2010 } }} />)
    expect(screen.queryByText('Cliquez pour filtrer par année')).not.toBeInTheDocument()
  })

  it('affiche NoDataAnimation quand aucune série', () => {
    render(<EffortRichesseLinePresentation series={[]} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
    expect(screen.getByText('Aucune donnée disponible pour cette comparaison')).toBeInTheDocument()
  })

  it('affiche NoDataAnimation quand les 2 séries sont présentes mais vides (cas adaptateur fiche)', () => {
    // ficheAnnuelToEffortRichesseProps émet toujours 2 séries, vides quand le
    // taxon n'a aucune donnée annuelle → la garde doit porter sur les points.
    const emptySeries: EffortRichesseRawSerie[] = [
      { id: EFFORT_RICHESSE_SERIE_IDS.richesse, data: [] },
      { id: EFFORT_RICHESSE_SERIE_IDS.effort, data: [] },
    ]
    render(<EffortRichesseLinePresentation series={emptySeries} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('yScale max=100 et curve monotoneX (échelle % normalisée)', () => {
    render(<EffortRichesseLinePresentation series={series} onSelect={vi.fn()} />)
    expect((capturedProps!.yScale as { max: number }).max).toBe(100)
    expect(capturedProps!.curve).toBe('monotoneX')
  })
})
