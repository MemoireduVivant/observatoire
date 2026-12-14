// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests présentation PURE `GroupsEvolutionStreamPresentation` (story 18-53, AC1/AC5/AC6/AC7).
 * Couvre : geste neutre clic LÉGENDE `{dim:'group2'}` (onSelectGroupe), grisage P6 piloté par
 * `activeGroupe` (colors), overlay `YearHighlightLayer` (highlightedYears), affordance d'action
 * du tooltip (filterable vs lecture seule), branche comparaison miroir, repli « Aucune donnée ».
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import GroupsEvolutionStreamPresentation from '../GroupsEvolutionStreamPresentation'
import type { StreamDatum } from '../GroupsEvolutionStreamPresentation'

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111', '#222', '#333'] }))
vi.mock('@/hooks/useStableColors', () => ({
  useStableColors: (items: string[]) => items.map((_, i) => ['#111', '#222', '#333'][i] ?? '#999'),
}))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type Layer = { id: string | number; color: string; data: { value: number }[] }
type TooltipFn = (args: { layer: Layer }) => React.ReactElement
type LegendDef = { onClick?: (d: { id: string | number }) => void }
let captured: {
  colors?: string[]
  legends?: LegendDef[]
  margin?: { left: number; right: number }
  tooltip?: TooltipFn
  layers?: unknown[]
} = {}

vi.mock('@nivo/stream', () => ({
  ResponsiveStream: ({ colors, legends, tooltip, layers, margin }: {
    colors: string[]
    legends: LegendDef[]
    margin: { left: number; right: number }
    tooltip: TooltipFn
    layers: unknown[]
  }) => {
    captured = { colors, legends, tooltip, layers, margin }
    return <div data-testid="stream" />
  },
}))

const GRAY = '#d1d5db'

const data: StreamDatum[] = [
  { year: '2020', Oiseaux: 10, Insectes: 5 },
  { year: '2021', Oiseaux: 20, Insectes: 3 },
]
const keys = ['Oiseaux', 'Insectes']
const years = [2020, 2021]

function baseProps() {
  return { data, keys, years, colorKey: 'group2' }
}

describe('GroupsEvolutionStreamPresentation (story 18-53)', () => {
  it('AC1 — data/keys vides ⇒ « Aucune donnée d’évolution »', () => {
    render(<GroupsEvolutionStreamPresentation {...baseProps()} data={[]} keys={[]} years={[]} />)
    expect(screen.getByTestId('no-data').textContent).toContain('Aucune donnée')
  })

  it('AC5 — clic LÉGENDE émet onSelectGroupe { dim:"group2", value }', () => {
    const onSelectGroupe = vi.fn()
    render(<GroupsEvolutionStreamPresentation {...baseProps()} onSelectGroupe={onSelectGroupe} />)
    expect(captured.legends?.[0].onClick).toBeTypeOf('function')
    captured.legends![0].onClick!({ id: 'Insectes' })
    expect(onSelectGroupe).toHaveBeenCalledWith({ dim: 'group2', value: 'Insectes' })
  })

  it('AC5 — lecture seule (sans onSelectGroupe) ⇒ pas de handler de clic légende', () => {
    render(<GroupsEvolutionStreamPresentation {...baseProps()} />)
    expect(captured.legends?.[0].onClick).toBeUndefined()
  })

  // backlog-mobile-3 (AC1, AC4)
  it('mono-série sans geste de légende : pas de légende, marge droite libérée à 20 (AC1)', () => {
    render(<GroupsEvolutionStreamPresentation {...baseProps()} keys={['Oiseaux']} />)
    expect(captured.legends).toEqual([])
    expect(captured.margin?.right).toBe(20)
  })

  it('légende retirée : le clic tombe sur l\'année sous le curseur, avec la marge RÉSOLUE (AC4, D5)', () => {
    const onSelectYear = vi.fn()
    const { container } = render(
      <GroupsEvolutionStreamPresentation
        {...baseProps()}
        keys={['Oiseaux']}
        years={[2020, 2021, 2022]}
        onSelectYear={onSelectYear}
      />,
    )
    const zone = container.querySelector('.cursor-crosshair') as HTMLDivElement
    zone.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 300, right: 600, bottom: 300, x: 0, y: 0, toJSON: () => ({}) })
    // Tracé = 600 − 60 (gauche) − 20 (droite résolue) = 520 px. À 90 % du tracé : 2022.
    // Avec la marge brute de la table (180), ce point tomberait HORS tracé et le clic serait perdu.
    fireEvent.click(zone, { clientX: 60 + 520 * 0.9 })
    expect(onSelectYear).toHaveBeenCalledWith({ dim: 'annee', value: 2022 })
  })

  it('AC7 — sans activeGroupe : couleurs stables (aucun grisage)', () => {
    render(<GroupsEvolutionStreamPresentation {...baseProps()} />)
    expect(captured.colors).toEqual(['#111', '#222'])
  })

  it('AC7 — activeGroupe grise les séries hors-sélection (P6)', () => {
    render(<GroupsEvolutionStreamPresentation {...baseProps()} activeGroupe="Oiseaux" />)
    expect(captured.colors).toEqual(['#111', GRAY])
  })

  it('AC6 — highlightedYears rend le YearHighlightLayer (bande verticale)', () => {
    render(<GroupsEvolutionStreamPresentation {...baseProps()} highlightedYears={[2020]} />)
    const layerFn = captured.layers!.find((l) => typeof l === 'function') as
      | ((a: { xScale: (i: number) => number; yScale: { range: () => number[] } }) => React.ReactElement | null)
      | undefined
    expect(layerFn).toBeTypeOf('function')
    const el = layerFn!({ xScale: (i) => i * 100, yScale: { range: () => [0, 300] } })
    const { container } = render(el as React.ReactElement)
    expect(container.querySelector('rect')).not.toBeNull()
  })

  it('AC6 — sans highlightedYears : YearHighlightLayer ne peint rien (null)', () => {
    render(<GroupsEvolutionStreamPresentation {...baseProps()} />)
    const layerFn = captured.layers!.find((l) => typeof l === 'function') as
      | ((a: { xScale: (i: number) => number; yScale: { range: () => number[] } }) => React.ReactElement | null)
    expect(layerFn({ xScale: (i) => i * 100, yScale: { range: () => [0, 300] } })).toBeNull()
  })

  it('AC1 — tooltip rend les actions quand filterable (légende + année)', () => {
    render(
      <GroupsEvolutionStreamPresentation
        {...baseProps()}
        onSelectGroupe={vi.fn()}
        onSelectYear={vi.fn()}
      />,
    )
    const { container } = render(
      captured.tooltip!({ layer: { id: 'Oiseaux', color: '#111', data: [{ value: 10 }, { value: 20 }] } }),
    )
    expect(container.textContent).toContain('Oiseaux')
    expect(container.textContent).toContain('Cliquez sur la légende pour explorer')
    expect(container.textContent).toContain('mettre en valeur une année')
  })

  it('AC1 — tooltip sans action en lecture seule', () => {
    render(<GroupsEvolutionStreamPresentation {...baseProps()} />)
    const { container } = render(
      captured.tooltip!({ layer: { id: 'Oiseaux', color: '#111', data: [{ value: 10 }] } }),
    )
    expect(container.textContent).toContain('Oiseaux')
    expect(container.textContent).not.toContain('Cliquez sur la légende')
  })

  it('comparaison : tooltip miroir rend les deux territoires', () => {
    const comparisonSeriesValues = new Map<string, Map<number, number>>([
      ['Oiseaux', new Map<number, number>([[2020, 12], [2021, 8]])],
    ])
    render(
      <GroupsEvolutionStreamPresentation
        {...baseProps()}
        comparisonSeriesValues={comparisonSeriesValues}
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />,
    )
    const { container } = render(
      captured.tooltip!({ layer: { id: 'Oiseaux', color: '#111', data: [{ value: 10 }, { value: 20 }] } }),
    )
    expect(container.textContent).toContain('Abbeville')
    expect(container.textContent).toContain('Amiens')
  })
})
