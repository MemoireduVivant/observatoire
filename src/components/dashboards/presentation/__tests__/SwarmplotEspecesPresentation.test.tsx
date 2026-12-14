// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests présentation PURE `SwarmplotEspecesPresentation` (story 18-50, AC1/AC6).
 * Couvre : geste de clic neutre `{dim, value:<groupe>}`, grisage P6 piloté par `activeGroupe`,
 * affordance d'action du tooltip (filterable vs lecture seule), branche comparaison,
 * repli « Aucune donnée ».
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import SwarmplotEspecesPresentation from '../SwarmplotEspecesPresentation'
import type { SwarmEspeceDatum } from '../SwarmplotEspecesPresentation'

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111', '#222', '#333'] }))
vi.mock('@/hooks/useStableColors', () => ({
  useStableColors: (items: string[]) => items.map((_, i) => ['#111', '#222', '#333'][i] ?? '#999'),
}))
vi.mock('@/contexts/ComparisonScaleContext', () => ({ useComparisonScale: () => undefined }))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

// Capture l'élément tooltip passé à showTooltipFromEvent (le swarm loge le tooltip dans circleComponent).
let capturedTooltipEl: React.ReactElement | null = null
vi.mock('@nivo/tooltip', () => ({
  useTooltip: () => ({
    showTooltipFromEvent: (el: React.ReactElement) => { capturedTooltipEl = el },
    hideTooltip: vi.fn(),
  }),
}))

type Datum = { data: { id: string; groupe: string; nbObs: number; nomValide: string; nomVern: string }; color: string }
let capturedColors: ((d: Datum) => string) | undefined
let capturedOnClick: ((d: Datum) => void) | undefined
let capturedCircle: ((args: { node: Datum; style: Record<string, number | string> }) => React.ReactElement) | undefined

vi.mock('@nivo/swarmplot', () => ({
  ResponsiveSwarmPlot: ({ colors, onClick, circleComponent }: {
    colors: (d: Datum) => string
    onClick?: (d: Datum) => void
    circleComponent: typeof capturedCircle
  }) => {
    capturedColors = colors
    capturedOnClick = onClick
    capturedCircle = circleComponent
    return <div data-testid="swarmplot" />
  },
}))

const GRAY = '#d1d5db'

const data: SwarmEspeceDatum[] = [
  { id: '1', groupe: 'Oiseaux', nbObs: 30, nomValide: 'Turdus merula', nomVern: 'Merle noir' },
  { id: '2', groupe: 'Insectes', nbObs: 20, nomValide: 'Carabus auratus', nomVern: '' },
  { id: '3', groupe: 'Mammifères', nbObs: 10, nomValide: 'Vulpes vulpes', nomVern: 'Renard' },
]

function baseProps() {
  return { data, colorKey: 'group2', groupFieldLabel: 'groupe', selectDim: 'group2' as const }
}

function nodeFor(d: SwarmEspeceDatum): Datum {
  return { data: d, color: '#111' }
}

/** Rend la présentation puis renvoie le tooltip pour le point `d` (déclenché via circleComponent). */
function renderTooltipFor(props: Parameters<typeof SwarmplotEspecesPresentation>[0], d: SwarmEspeceDatum) {
  render(<SwarmplotEspecesPresentation {...props} />)
  const Circle = capturedCircle!
  const style = { x: 0, y: 0, radius: 5, color: '#111', borderColor: '#000', borderWidth: 1, opacity: 1 }
  const { container } = render(<Circle node={nodeFor(d)} style={style} />)
  const circle = container.querySelector('circle')!
  // mouseEnter → showTooltipFromEvent(createElement(tooltipFn, node))
  fireEvent.mouseEnter(circle)
  return render(capturedTooltipEl!)
}

describe('SwarmplotEspecesPresentation (story 18-50)', () => {
  beforeEach(() => {
    capturedColors = undefined
    capturedOnClick = undefined
    capturedCircle = undefined
    capturedTooltipEl = null
  })

  it('AC1 — data vide ⇒ « Aucune donnée disponible »', () => {
    render(<SwarmplotEspecesPresentation {...baseProps()} data={[]} />)
    expect(screen.getByTestId('no-data').textContent).toContain('Aucune donnée')
  })

  it('AC1 — emptyMessage personnalisé (parité copie territoire)', () => {
    render(<SwarmplotEspecesPresentation {...baseProps()} data={[]} emptyMessage="Aucune donnée disponible pour ce territoire" />)
    expect(screen.getByTestId('no-data').textContent).toContain('pour ce territoire')
  })

  it('AC5 — clic point émet onSelect { dim:"group2", value:<groupe du point> }', () => {
    const onSelect = vi.fn()
    render(<SwarmplotEspecesPresentation {...baseProps()} onSelect={onSelect} />)
    expect(capturedOnClick).toBeTypeOf('function')
    capturedOnClick!(nodeFor(data[1])) // Insectes
    expect(onSelect).toHaveBeenCalledWith({ dim: 'group2', value: 'Insectes' })
  })

  it('lecture seule (sans onSelect) ⇒ pas de handler de clic Nivo', () => {
    render(<SwarmplotEspecesPresentation {...baseProps()} />)
    expect(capturedOnClick).toBeUndefined()
  })

  it('AC6 — sans activeGroupe : couleurs stables (aucun grisage)', () => {
    // groupes triés : Insectes(0)→#111, Mammifères(1)→#222, Oiseaux(2)→#333.
    render(<SwarmplotEspecesPresentation {...baseProps()} />)
    expect(capturedColors!(nodeFor(data[1]))).toBe('#111') // Insectes
    expect(capturedColors!(nodeFor(data[2]))).toBe('#222') // Mammifères
    expect(capturedColors!(nodeFor(data[0]))).toBe('#333') // Oiseaux
  })

  it('AC6 — activeGroupe grise les points hors-sélection (P6)', () => {
    render(<SwarmplotEspecesPresentation {...baseProps()} activeGroupe="Insectes" />)
    expect(capturedColors!(nodeFor(data[0]))).toBe(GRAY) // Oiseaux grisé
    expect(capturedColors!(nodeFor(data[2]))).toBe(GRAY) // Mammifères grisé
    expect(capturedColors!(nodeFor(data[1]))).not.toBe(GRAY) // Insectes coloré
  })

  it('AC1 — tooltip rend label + action quand filterable', () => {
    const { container } = renderTooltipFor({ ...baseProps(), onSelect: vi.fn() }, data[0])
    expect(container.textContent).toContain('Turdus merula')
    expect(container.textContent).toContain('Cliquez pour filtrer par groupe')
  })

  it('AC1 — tooltip sans action en lecture seule', () => {
    const { container } = renderTooltipFor(baseProps(), data[0])
    expect(container.textContent).toContain('Turdus merula')
    expect(container.textContent).not.toContain('Cliquez pour filtrer')
  })

  it('comparaison : tooltip miroir rend les deux territoires', () => {
    const { container } = renderTooltipFor({
      ...baseProps(),
      comparison: {
        valueMap: new Map([['1', 12]]),
        currentTerritoireLabel: 'Abbeville',
        comparisonTerritoireLabel: 'Amiens',
        noValueLabel: 'Hors périmètre',
      },
    }, data[0])
    expect(container.textContent).toContain('Abbeville')
    expect(container.textContent).toContain('Amiens')
  })
})
