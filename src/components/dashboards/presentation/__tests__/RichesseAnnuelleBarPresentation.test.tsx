// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-5 AC2/AC3/AC7 — `<RichesseAnnuelleBarPresentation>` props-only.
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
  animate?: boolean
  data: any[]
  keys: string[]
  onClick?: (bar: { data: any }) => void
  colors: any
  legends: any[]
  margin: { right: number }
  tooltip?: (arg: any) => any
  valueScale: { nice?: boolean }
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
  Bar: (props: CapturedBar) => { captured = props; return <div data-testid="bar" /> },
}))

import RichesseAnnuelleBarPresentation from '../RichesseAnnuelleBarPresentation'
import { reglerTailleNivo } from '@/test/nivoTaille'

const FIXTURE = [
  { year: '2019', 'Espèces': 4 },
  { year: '2020', 'Espèces': 7 },
]

describe('RichesseAnnuelleBarPresentation', () => {
  beforeEach(() => { captured = null; reglerTailleNivo() })

  it('rend la série richesse (props-only)', () => {
    render(<RichesseAnnuelleBarPresentation data={FIXTURE} keys={['Espèces']} />)
    expect(captured!.data.length).toBe(2)
    expect(captured!.keys).toEqual(['Espèces'])
  })

  it('data vide → NoDataAnimation', () => {
    render(<RichesseAnnuelleBarPresentation data={[]} keys={[]} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('sans onSelect : onClick absent (affordance gated)', () => {
    render(<RichesseAnnuelleBarPresentation data={FIXTURE} keys={['Espèces']} />)
    expect(captured!.onClick).toBeUndefined()
  })

  it('clic barre → ChartSelection {dim:annee, value:year}', () => {
    const onSelect = vi.fn()
    render(<RichesseAnnuelleBarPresentation data={FIXTURE} keys={['Espèces']} onSelect={onSelect} />)
    captured!.onClick!({ data: { year: '2019' } })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'annee', value: 2019 })
  })

  // backlog-mobile-3 (AC1, AC2)
  it('mono-série sans geste (fiche) : pas de légende, marge droite libérée à 20 (AC1)', () => {
    render(<RichesseAnnuelleBarPresentation data={FIXTURE} keys={['Espèces']} onSelect={vi.fn()} />)
    expect(captured!.legends).toEqual([])
    expect(captured!.margin.right).toBe(20)
  })

  it('multi-série : légende et réserve de 180 inchangées (AC2)', () => {
    render(<RichesseAnnuelleBarPresentation data={[{ year: '2020', A: 1, B: 2 }]} keys={['A', 'B']} />)
    expect(captured!.legends).toHaveLength(1)
    expect(captured!.legends[0]).toMatchObject({ dataFrom: 'keys', translateX: 160, itemWidth: 140 })
    expect(captured!.margin.right).toBe(180)
  })

  it('clic légende → ChartSelection {dim:legendDim, value:id}', () => {
    const onSelect = vi.fn()
    render(<RichesseAnnuelleBarPresentation data={FIXTURE} keys={['Espèces']} onSelect={onSelect} legendDim="famille" />)
    captured!.legends[0].onClick({ id: 'Paridae' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'famille', value: 'Paridae' })
  })

  it('activeSelection atténue les années hors-sélection', () => {
    render(<RichesseAnnuelleBarPresentation data={FIXTURE} keys={['Espèces']} onSelect={vi.fn()} activeSelection={{ dim: 'annee', value: 2020 }} />)
    expect(captured!.colors({ indexValue: '2019', id: 'Espèces' })).toBe('#d1d5db')
    expect(captured!.colors({ indexValue: '2020', id: 'Espèces' })).not.toBe('#d1d5db')
  })

  // 16-4 — tooltip standardisé via ChartTooltipContent (cas à 2 badges)
  const tipArg = { id: 'Paridae', value: 7, color: '#2d5016', data: { year: '2020', 'Espèces': 7 } }

  it('tooltip rend label + contexte Année + 2 actions ssi filterable (16-4)', () => {
    render(<RichesseAnnuelleBarPresentation data={FIXTURE} keys={['Espèces']} onSelect={vi.fn()} legendDim="famille" />)
    const { getByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(getByText('Paridae')).toBeInTheDocument()
    expect(getByText('Année :')).toBeInTheDocument()
    expect(getByText(/Cliquez sur la barre pour filtrer par année/)).toBeInTheDocument()
    expect(getByText(/Cliquez sur la légende pour filtrer par groupe/)).toBeInTheDocument()
  })

  it('tooltip sans onSelect → AUCUNE action (affordance gated — 16-4)', () => {
    render(<RichesseAnnuelleBarPresentation data={FIXTURE} keys={['Espèces']} />)
    const { queryByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(queryByText(/Cliquez/)).not.toBeInTheDocument()
  })

  it('tooltip : badge titre seul quand groupe filtré (legendActiveValue) (AC5)', () => {
    render(<RichesseAnnuelleBarPresentation data={FIXTURE} keys={['Espèces']} onSelect={vi.fn()} legendActiveValue="Paridae" />)
    const { getAllByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(getAllByText('Filtré')).toHaveLength(1)
  })

  it('tooltip : badge année seul quand année surlignée (AC5)', () => {
    render(<RichesseAnnuelleBarPresentation data={FIXTURE} keys={['Espèces']} onSelect={vi.fn()} activeSelection={{ dim: 'annee', value: 2020 }} />)
    const { getAllByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(getAllByText('Filtré')).toHaveLength(1)
  })

  it('tooltip : DEUX badges (groupe titre + année contexte) simultanés (AC5 — cas risque)', () => {
    render(
      <RichesseAnnuelleBarPresentation
        data={FIXTURE}
        keys={['Espèces']}
        onSelect={vi.fn()}
        legendActiveValue="Paridae"
        activeSelection={{ dim: 'annee', value: 2020 }}
      />,
    )
    const { getAllByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(getAllByText('Filtré')).toHaveLength(2)
  })

  it('tooltip : aucun badge hors filtre groupe/année (AC5)', () => {
    render(<RichesseAnnuelleBarPresentation data={FIXTURE} keys={['Espèces']} onSelect={vi.fn()} />)
    const { queryByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(queryByText('Filtré')).not.toBeInTheDocument()
  })

  it('tooltip : pastille = couleur survol (AC2)', () => {
    render(<RichesseAnnuelleBarPresentation data={FIXTURE} keys={['Espèces']} />)
    const { container } = render(<>{captured!.tooltip!({ ...tipArg, color: '#123456' })}</>)
    const dot = container.querySelector('.w-3.h-3') as HTMLElement
    expect(dot.style.backgroundColor).toBe('rgb(18, 52, 86)')
  })
  it('seuil d\'animation : animé sous le seuil de barres, figé au-delà (backlog-gel-fratrie-famille-sans-ordre, AC5)', () => {
    const annees = Array.from({ length: 27 }, (_, i) => String(2000 + i))
    const cles = (n: number) => Array.from({ length: n }, (_, i) => `Famille ${i}`)
    const donnees = (n: number) => annees.map(year => Object.fromEntries([['year', year], ...cles(n).map(k => [k, 0])]))

    render(<RichesseAnnuelleBarPresentation data={donnees(30)} keys={cles(30)} />)
    expect(captured!.animate).toBe(true)

    render(<RichesseAnnuelleBarPresentation data={donnees(272)} keys={cles(272)} />)
    expect(captured!.animate).toBe(false)
  })
  // backlog-mobile-6 — graduations depuis la taille mesurée (capture 11 : « 55000 » sans séparateur).
  it('AC2 : valeurs espacées selon la hauteur, écrites comme les chiffres clés', () => {
    const data = [{ year: '2020', 'Espèces': 55000 }]
    reglerTailleNivo({ width: 600, height: 256 }) // 256 − 10 − 40 = 206 px
    render(<RichesseAnnuelleBarPresentation data={data} keys={['Espèces']} />)
    expect(captured!.axisLeft.tickValues).toEqual([0, 20000, 40000])
    expect(captured!.axisLeft.format(40000)).toBe('40\u202f000')
    expect(captured!.gridYValues).toEqual([0, 20000, 40000])
    expect(captured!.valueScale.nice).toBe(false)
  })

  it('AC3 : 26 années, une sur cinq à 290 px, toutes à 1 000 px, jamais pivotées', () => {
    const data = Array.from({ length: 26 }, (_, i) => ({ year: String(2000 + i), 'Espèces': i, Autres: 1 }))
    reglerTailleNivo({ width: 550, height: 360 }) // multi-série : 550 − 80 − 180 = 290 px
    render(<RichesseAnnuelleBarPresentation data={data} keys={['Espèces', 'Autres']} />)
    expect(captured!.axisBottom.tickRotation).toBe(0)
    expect(captured!.axisBottom.tickValues).toEqual(['2000', '2005', '2010', '2015', '2020', '2025'])

    reglerTailleNivo({ width: 1260, height: 360 }) // 1 260 − 260 = 1 000 px
    render(<RichesseAnnuelleBarPresentation data={data} keys={['Espèces', 'Autres']} />)
    expect(captured!.axisBottom.tickValues).toHaveLength(26)
  })
})
