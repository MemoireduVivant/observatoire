// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import RadarComparaisonPresentation from '../RadarComparaisonPresentation'
import type { RadarPresentationDatum, RadarRawValues } from '../RadarComparaisonPresentation'

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

// Capture des props passées à Nivo radar (keys/colors/legends/layers/sliceTooltip).
let captured: Record<string, unknown> | null = null
vi.mock('@nivo/radar', () => ({
  ResponsiveRadar: (props: Record<string, unknown>) => {
    captured = props
    return <div data-testid="radar" />
  },
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

const AXIS_LABELS = {
  nb_esp: 'Richesse\nspécifique',
  nb_obs: 'Abondance\n(nb obs)',
  taux_menacees: 'Espèces\nmenacées (%)',
  saisonnalite: 'Saisonnalité\n(nb mois)',
  anciennete: 'Ancienneté\n(nb années)',
}

// 3 familles, 1 ligne par axe (valeurs normalisées factices).
const MULTI_DATA: RadarPresentationDatum[] = [
  { axe: 'nb_esp', Anatidae: 100, Succineidae: 40, Turdidae: 70 },
  { axe: 'nb_obs', Anatidae: 100, Succineidae: 30, Turdidae: 60 },
  { axe: 'taux_menacees', Anatidae: 20, Succineidae: 100, Turdidae: 50 },
  { axe: 'saisonnalite', Anatidae: 100, Succineidae: 50, Turdidae: 80 },
  { axe: 'anciennete', Anatidae: 80, Succineidae: 100, Turdidae: 60 },
]
const MULTI_KEYS = ['Anatidae', 'Succineidae', 'Turdidae']
const MULTI_RAW: Record<string, RadarRawValues> = {
  Anatidae: { nb_esp: 10, nb_obs: 140, taux_menacees: 10, saisonnalite: 12, anciennete: 8 },
  Succineidae: { nb_esp: 4, nb_obs: 42, taux_menacees: 50, saisonnalite: 6, anciennete: 10 },
  Turdidae: { nb_esp: 7, nb_obs: 84, taux_menacees: 25, saisonnalite: 9, anciennete: 6 },
}

describe('RadarComparaisonPresentation — multi-série fiche (story 18-51, AC1/AC6)', () => {
  beforeEach(() => {
    captured = null
  })

  it('rend N polygones (keys = familles) + légende quand enableLegend', () => {
    render(
      <RadarComparaisonPresentation
        data={MULTI_DATA}
        keys={MULTI_KEYS}
        axisLabels={AXIS_LABELS}
        colors={['#a', '#b', '#c']}
        rawValuesByKey={MULTI_RAW}
        enableLegend
      />,
    )
    expect(screen.getByTestId('radar')).toBeDefined()
    expect(captured!.keys).toEqual(MULTI_KEYS)
    expect(captured!.colors).toEqual(['#a', '#b', '#c'])
    // légende présente (multi-famille).
    expect(Array.isArray(captured!.legends)).toBe(true)
    expect((captured!.legends as unknown[]).length).toBeGreaterThan(0)
  })

  // backlog-mobile-3 (AC1, D4) — fiche à une seule famille : un polygone, une couleur, pas de légende.
  // La marge (80) porte les libellés d'axes : elle ne bouge pas.
  it('une seule famille avec enableLegend : légende retirée, marge des libellés d\'axes intacte', () => {
    render(
      <RadarComparaisonPresentation
        data={MULTI_DATA}
        keys={['Anatidae']}
        axisLabels={AXIS_LABELS}
        colors={['#a']}
        rawValuesByKey={MULTI_RAW}
        enableLegend
      />,
    )
    expect(captured!.legends).toEqual([])
    expect((captured!.margin as { right: number; left: number })).toMatchObject({ right: 80, left: 80 })
  })

  it('DISPLAY-ONLY : aucun handler de clic émis (pas de onClick sur le radar)', () => {
    render(
      <RadarComparaisonPresentation
        data={MULTI_DATA}
        keys={MULTI_KEYS}
        axisLabels={AXIS_LABELS}
        colors={['#a', '#b', '#c']}
        rawValuesByKey={MULTI_RAW}
        enableLegend
      />,
    )
    expect(captured!.onClick).toBeUndefined()
  })

  it('tooltip multi-série : liste la valeur BRUTE de chaque famille via rawValuesByKey', () => {
    render(
      <RadarComparaisonPresentation
        data={MULTI_DATA}
        keys={MULTI_KEYS}
        axisLabels={AXIS_LABELS}
        colors={['#a', '#b', '#c']}
        rawValuesByKey={MULTI_RAW}
        enableLegend
      />,
    )
    const sliceTooltip = captured!.sliceTooltip as (a: {
      index: string
      data: { id: string; color: string }[]
    }) => React.ReactElement
    const { container } = render(
      sliceTooltip({
        index: 'nb_obs',
        data: [
          { id: 'Anatidae', color: '#a' },
          { id: 'Succineidae', color: '#b' },
        ],
      }),
    )
    expect(container.textContent).toContain('Abondance')
    // Série `backlog-noms-fr` (story 4, D4-1) : la famille nommée en français (« Anatidés ») ; une
    // famille absente du fichier des noms (Succineidae) reste en latin.
    expect(container.textContent).toContain('Anatidés')
    expect(container.textContent).toContain('140') // brut Anatidae nb_obs
    expect(container.textContent).toContain('Succineidae')
    expect(container.textContent).toContain('42') // brut Succineidae nb_obs
  })

  it('RawValuesLayer ABSENT en multi-série (showRawValueLabels off par défaut — illisible)', () => {
    render(
      <RadarComparaisonPresentation
        data={MULTI_DATA}
        keys={MULTI_KEYS}
        axisLabels={AXIS_LABELS}
        colors={['#a', '#b', '#c']}
        rawValuesByKey={MULTI_RAW}
        enableLegend
      />,
    )
    expect((captured!.layers as unknown[]).some((l) => typeof l === 'function')).toBe(false)
  })

  it('NoDataAnimation si keys vide', () => {
    render(
      <RadarComparaisonPresentation
        data={[]}
        keys={[]}
        axisLabels={AXIS_LABELS}
        colors={[]}
        rawValuesByKey={{}}
      />,
    )
    expect(screen.getByTestId('no-data')).toBeDefined()
  })
})

describe('RadarComparaisonPresentation — mono-série territoire (régression-zéro, story 18-51 AC2)', () => {
  beforeEach(() => {
    captured = null
  })

  const MONO_DATA: RadarPresentationDatum[] = [
    { axe: 'nb_esp', '80021': 33 },
    { axe: 'nb_obs', '80021': 50 },
  ]
  const MONO_RAW: Record<string, RadarRawValues> = { '80021': { nb_esp: 2, nb_obs: 7 } }

  it('RawValuesLayer PRÉSENT quand showRawValueLabels (mono-série territoire)', () => {
    render(
      <RadarComparaisonPresentation
        data={MONO_DATA}
        keys={['80021']}
        axisLabels={AXIS_LABELS}
        colors={['#2d5016']}
        rawValuesByKey={MONO_RAW}
        showRawValueLabels
      />,
    )
    expect((captured!.layers as unknown[]).some((l) => typeof l === 'function')).toBe(true)
  })

  it('tooltip mono-série + comparison : ChartTooltipContent avec ligne miroir', () => {
    render(
      <RadarComparaisonPresentation
        data={MONO_DATA}
        keys={['80021']}
        axisLabels={AXIS_LABELS}
        colors={['#2d5016']}
        rawValuesByKey={MONO_RAW}
        showRawValueLabels
        comparison={{ rawValues: { nb_esp: 5, nb_obs: 17 } }}
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />,
    )
    const sliceTooltip = captured!.sliceTooltip as (a: {
      index: string
      data: { id: string; color: string }[]
    }) => React.ReactElement
    const { container } = render(sliceTooltip({ index: 'nb_esp', data: [{ id: '80021', color: '#2d5016' }] }))
    expect(container.textContent).toContain('Richesse')
    expect(container.textContent).toContain('Abbeville')
    expect(container.textContent).toContain('Amiens')
  })
})
