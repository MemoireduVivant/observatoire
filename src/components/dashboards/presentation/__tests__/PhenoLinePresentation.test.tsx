// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-5 AC2/AC3/AC7 — `<PhenoLinePresentation>` props-only (@nivo/line).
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
  data: any[]
  onClick?: (point: any) => void
  colors: any
  markers: any[]
  tooltip?: (arg: any) => any
}
let captured: CapturedLine | null = null
vi.mock('@nivo/line', () => ({
  ResponsiveLine: (props: CapturedLine) => { captured = props; return <div data-testid="line" /> },
  isPoint: () => true,
}))

import PhenoLinePresentation from '../PhenoLinePresentation'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'

const serie = (overrides?: Partial<Record<string, number>>) => [{
  id: 'Observations',
  data: [
    'Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre',
  ].map((x, i) => ({ x, y: overrides?.[x] ?? (i === 2 ? 12 : 1) })),
}]

describe('PhenoLinePresentation', () => {
  beforeEach(() => { captured = null })

  it('rend la courbe phéno (props-only)', () => {
    render(<PhenoLinePresentation data={serie()} />)
    expect(captured!.data[0].data.length).toBe(12)
  })

  it('série toute à 0 → NoDataAnimation', () => {
    const zero = [{ id: 'Observations', data: Array.from({ length: 12 }, (_, i) => ({ x: String(i), y: 0 })) }]
    render(<PhenoLinePresentation data={zero} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('sans onSelect : onClick absent (affordance gated)', () => {
    render(<PhenoLinePresentation data={serie()} />)
    expect(captured!.onClick).toBeUndefined()
  })

  it('clic point → ChartSelection {dim:mois, value:monthIndex}', () => {
    const onSelect = vi.fn()
    render(<PhenoLinePresentation data={serie()} onSelect={onSelect} />)
    captured!.onClick!({ data: { x: 'Mars' } })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'mois', value: 3 })
  })

  it('activeSelection (mois) → couleur grisée + marker posé', () => {
    render(<PhenoLinePresentation data={serie()} onSelect={vi.fn()} activeSelection={{ dim: 'mois', value: 3 }} />)
    expect(captured!.colors).toEqual(['#d1d5db'])
    expect(captured!.markers.length).toBe(1)
  })

  // 16-4 — tooltip standardisé via ChartTooltipContent
  const pointArg = { point: { data: { x: 'Mars', xFormatted: 'Mars', y: 12, yFormatted: '12' } } }

  it('tooltip rend label + value via ChartTooltipContent + action ssi filterable (16-4)', () => {
    render(<PhenoLinePresentation data={serie()} onSelect={vi.fn()} />)
    const { getByText } = render(<>{captured!.tooltip!(pointArg)}</>)
    expect(getByText('Mars')).toBeInTheDocument()
    expect(getByText(/12/)).toBeInTheDocument()
    expect(getByText(/Cliquez pour filtrer par ce mois/)).toBeInTheDocument()
  })

  it('tooltip sans onSelect → AUCUNE action (affordance gated — 16-4)', () => {
    render(<PhenoLinePresentation data={serie()} />)
    const { queryByText } = render(<>{captured!.tooltip!(pointArg)}</>)
    expect(queryByText(/Cliquez/)).not.toBeInTheDocument()
  })

  it("coupe le crosshair en mode export-capture, le garde en dashboard (spec-export-png-sans-infobulle)", () => {
    // Test de COMPORTEMENT, complémentaire du contrat statique de `hoverDecorations.test.ts` :
    // il prouve que la prop atteint réellement Nivo avec la bonne valeur selon le mode. Le gate est
    // au RENDU parce que le crosshair est un `<line>` DANS le SVG — `html-to-image` ne visite pas
    // l'intérieur d'un `<svg>`, donc aucun `filter` de capture ne pourra jamais l'écarter.
    render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <PhenoLinePresentation data={serie()} />
      </ChartRenderProvider>,
    )
    expect((captured as unknown as Record<string, unknown>).enableCrosshair).toBe(false)

    captured = null
    render(<PhenoLinePresentation data={serie()} />)
    expect((captured as unknown as Record<string, unknown>).enableCrosshair).toBe(true)
  })

  it('tooltip : pastille couleur = couleur de la ligne (AC2)', () => {
    render(<PhenoLinePresentation data={serie()} />)
    const lineColor = (captured!.colors as string[])[0]
    const { container } = render(<>{captured!.tooltip!(pointArg)}</>)
    const dot = container.querySelector('.w-3.h-3') as HTMLElement
    expect(dot).toBeTruthy()
    // probe normalisant le hex → rgb par jsdom, à l'identique de la pastille
    const probe = render(<div style={{ backgroundColor: lineColor }} />).container.firstChild as HTMLElement
    expect(dot.style.backgroundColor).toBe(probe.style.backgroundColor)
  })
})
