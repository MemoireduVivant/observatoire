// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-8 AC5/AC6/AC10/AC11 — `<FunnelFraicheurPresentation>` props-only.
 *
 * Vérifie : paramètre `metricType` (unité tooltip + suffixe layer mobile),
 * affordance `onSelect` gated, `activeSelection` grise, cohorte 0 → rendu digne,
 * et l'absence structurelle de tout import store / `filterObservations`.
 */
import React from 'react'
import fs from 'fs'
import path from 'path'
import url from 'url'
import { stripComments } from '@/test/stripComments'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

// matchMedia → mobile (active le layer mobile, testable pour le suffixe métrique).
vi.stubGlobal('matchMedia', (query: string) => ({
  matches: true,
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59'] }))

type Part = { data: { id: string; value: number; label: string }; color: string }
type TooltipFn = (args: { part: Part }) => React.ReactElement
type LayerFn = (args: { parts: Array<{ data: { id: string; value: number }; x: number; y: number; labelColor: string }> }) => React.ReactElement

interface CapturedFunnel {
  colors: string[]
  onClick?: (part: { data: { id: string } }) => void
  tooltip: TooltipFn
  layers?: Array<unknown>
}
let captured: CapturedFunnel | null = null
vi.mock('@nivo/funnel', () => ({
  ResponsiveFunnel: (props: CapturedFunnel) => { captured = props; return <div data-testid="funnel" /> },
}))

import FunnelFraicheurPresentation from '../FunnelFraicheurPresentation'

const GRAY = '#d1d5db'
const FIXTURE = { total_historique: 100, depuis_10_ans: 60, depuis_5_ans: 30, cette_annee: 5 }

function tooltipText(metricType?: 'especes' | 'observations'): string {
  render(<FunnelFraicheurPresentation data={FIXTURE} metricType={metricType} />)
  const out = render(captured!.tooltip({ part: { color: '#2d5016', data: { id: '10a-60', value: 60, label: '10 dernières années (60)' } } }))
  return out.container.textContent ?? ''
}

function mobileLayerText(metricType?: 'especes' | 'observations'): string {
  render(<FunnelFraicheurPresentation data={FIXTURE} metricType={metricType} />)
  const layerFn = captured!.layers!.find((l) => typeof l === 'function') as LayerFn
  const out = render(layerFn({ parts: [{ data: { id: '10a-60', value: 60 }, x: 10, y: 10, labelColor: '#000' }] }))
  return out.container.textContent ?? ''
}

describe('FunnelFraicheurPresentation', () => {
  beforeEach(() => { captured = null })

  it('metricType=observations → unité « observations » (tooltip)', () => {
    expect(tooltipText('observations')).toContain('observations')
  })

  it('metricType par défaut (especes) → unité « espèces » (tooltip)', () => {
    expect(tooltipText()).toContain('espèces')
  })

  it('metricType=observations → suffixe « obs. » (layer mobile)', () => {
    expect(mobileLayerText('observations')).toContain('obs.')
  })

  it('metricType=especes → suffixe « esp. » (layer mobile)', () => {
    expect(mobileLayerText('especes')).toContain('esp.')
  })

  it('sans onSelect : onClick absent (display-only, affordance gated)', () => {
    render(<FunnelFraicheurPresentation data={FIXTURE} />)
    expect(captured!.onClick).toBeUndefined()
  })

  it('avec onSelect : clic → ChartSelection {dim:freshnessPeriod, value}', () => {
    const onSelect = vi.fn()
    render(<FunnelFraicheurPresentation data={FIXTURE} onSelect={onSelect} />)
    captured!.onClick!({ data: { id: '10a-60' } })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'freshnessPeriod', value: '10a' })
  })

  it('activeSelection grise les tranches hors-sélection', () => {
    render(
      <FunnelFraicheurPresentation
        data={FIXTURE}
        activeSelection={{ dim: 'freshnessPeriod', value: '10a' }}
      />
    )
    // PERIOD_KEYS = ['hist','10a','5a','ya'] → hist grisé, 10a coloré
    expect(captured!.colors[0]).toBe(GRAY)
    expect(captured!.colors[1]).not.toBe(GRAY)
  })

  it('sans activeSelection : aucune tranche grisée', () => {
    render(<FunnelFraicheurPresentation data={FIXTURE} />)
    expect(captured!.colors.every((c) => c !== GRAY)).toBe(true)
  })

  it('cohorte historique 0 (annuel vide) → NoDataAnimation (rendu digne)', () => {
    const { getByTestId } = render(
      <FunnelFraicheurPresentation
        data={{ total_historique: 0, depuis_10_ans: 0, depuis_5_ans: 0, cette_annee: 0 }}
      />
    )
    expect(getByTestId('no-data')).toBeInTheDocument()
  })

  it('n\'importe AUCUN store / dérivation couplée (vérification structurelle)', () => {
    const here = path.dirname(url.fileURLToPath(import.meta.url))
    const source = fs.readFileSync(path.join(here, '..', 'FunnelFraicheurPresentation.tsx'), 'utf8')
    const importLines = source.split('\n').filter((l) => /^import\b/.test(l)).join('\n')
    expect(importLines).not.toMatch(
      /useAppStore|useFicheStore|useFicheEspeceData|useFicheTaxonData|applyFilterEvent|applyYearRangeEvent|setFilter\b|filterObservations/
    )
    expect(stripComments(source).trimStart().startsWith("'use client'")).toBe(true)
  })
})
