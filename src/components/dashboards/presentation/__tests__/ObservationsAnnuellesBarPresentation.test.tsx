// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-5 AC2/AC3/AC7 — `<ObservationsAnnuellesBarPresentation>` props-only.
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
  animate?: boolean
  data: any[]
  keys: string[]
  onClick?: (bar: { data: any }) => void
  colors: any
  legends: any[]
  margin: { top: number; right: number; bottom: number; left: number }
  tooltip?: (arg: any) => any
  valueScale: { type: string; max: number | 'auto'; nice?: boolean }
  gridYValues?: number[]
  axisBottom: { tickRotation: number; tickValues: (string | number)[] }
  axisLeft: { tickRotation: number; tickValues: number[]; format: (v: number) => string }
}
let captured: CapturedBar | null = null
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

import ObservationsAnnuellesBarPresentation from '../ObservationsAnnuellesBarPresentation'
import { ficheAnnuelToObservationsProps } from '@/lib/fiches/ficheChartAdapters'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'
import { reglerTailleNivo } from '@/test/nivoTaille'

const FIXTURE = [
  { year: '2019', Observations: 10 },
  { year: '2020', Observations: 30 },
]

describe('ObservationsAnnuellesBarPresentation', () => {
  beforeEach(() => { captured = null; reglerTailleNivo() })

  it('rend la série fiche (props-only, sans crash)', () => {
    render(<ObservationsAnnuellesBarPresentation data={FIXTURE} keys={['Observations']} />)
    expect(captured!.data.length).toBe(2)
    expect(captured!.keys).toEqual(['Observations'])
  })

  it('data vide → NoDataAnimation', () => {
    render(<ObservationsAnnuellesBarPresentation data={[]} keys={[]} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('sans onSelect : onClick absent (affordance gated — AC3)', () => {
    render(<ObservationsAnnuellesBarPresentation data={FIXTURE} keys={['Observations']} />)
    expect(captured!.onClick).toBeUndefined()
  })

  it('clic barre → ChartSelection {dim:annee, value:year} (AC3)', () => {
    const onSelect = vi.fn()
    render(<ObservationsAnnuellesBarPresentation data={FIXTURE} keys={['Observations']} onSelect={onSelect} />)
    captured!.onClick!({ data: { year: '2020', Observations: 30 } })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'annee', value: 2020 })
  })

  it('clic légende → ChartSelection {dim:legendDim, value:id}', () => {
    const onSelect = vi.fn()
    render(<ObservationsAnnuellesBarPresentation data={FIXTURE} keys={['Observations']} onSelect={onSelect} legendDim="groupe" />)
    captured!.legends[0].onClick({ id: 'Oiseaux' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'groupe', value: 'Oiseaux' })
  })

  it('activeSelection atténue les années hors-sélection (surlignage — AC3)', () => {
    render(
      <ObservationsAnnuellesBarPresentation
        data={FIXTURE}
        keys={['Observations']}
        onSelect={vi.fn()}
        activeSelection={{ dim: 'annee', value: 2020 }}
      />,
    )
    expect(typeof captured!.colors).toBe('function')
    // année non sélectionnée → gris ; année sélectionnée → couleur stable (≠ gris)
    expect(captured!.colors({ indexValue: '2019', id: 'Observations' })).toBe('#d1d5db')
    expect(captured!.colors({ indexValue: '2020', id: 'Observations' })).not.toBe('#d1d5db')
  })

  // 16-4 — tooltip standardisé via ChartTooltipContent
  const tipArg = { id: 'Oiseaux', value: 30, color: '#2d5016', data: { year: '2020', Observations: 30 } }

  it('tooltip rend label + contexte Année + 2 actions ssi filterable (16-4)', () => {
    render(<ObservationsAnnuellesBarPresentation data={FIXTURE} keys={['Observations']} onSelect={vi.fn()} legendDim="groupe" />)
    const { getByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(getByText('Oiseaux')).toBeInTheDocument()
    expect(getByText('Année :')).toBeInTheDocument()
    expect(getByText(/2020/)).toBeInTheDocument()
    expect(getByText(/Cliquez sur la barre pour filtrer par année/)).toBeInTheDocument()
    expect(getByText(/Cliquez sur la légende pour filtrer par groupe/)).toBeInTheDocument()
  })

  it('tooltip sans onSelect → AUCUNE action (affordance gated — 16-4)', () => {
    render(<ObservationsAnnuellesBarPresentation data={FIXTURE} keys={['Observations']} />)
    const { queryByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(queryByText(/Cliquez/)).not.toBeInTheDocument()
  })

  it('tooltip : badge "Filtré" sur la ligne Année quand année surlignée (AC5)', () => {
    render(<ObservationsAnnuellesBarPresentation data={FIXTURE} keys={['Observations']} onSelect={vi.fn()} activeSelection={{ dim: 'annee', value: 2020 }} />)
    const { getByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(getByText('Filtré')).toBeInTheDocument()
  })

  it('tooltip : pas de badge si année hors-sélection (AC5)', () => {
    render(<ObservationsAnnuellesBarPresentation data={FIXTURE} keys={['Observations']} onSelect={vi.fn()} activeSelection={{ dim: 'annee', value: 2019 }} />)
    const { queryByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(queryByText('Filtré')).not.toBeInTheDocument()
  })

  it('tooltip : pastille = couleur survol (AC2)', () => {
    render(<ObservationsAnnuellesBarPresentation data={FIXTURE} keys={['Observations']} />)
    const { container } = render(<>{captured!.tooltip!({ ...tipArg, color: '#123456' })}</>)
    const dot = container.querySelector('.w-3.h-3') as HTMLElement
    expect(dot.style.backgroundColor).toBe('rgb(18, 52, 86)')
  })
  // backlog-mobile-3 (AC1, AC2) — la légende ne se dessine que si elle distingue ou fait quelque chose.
  it('fiche espèce (mono-série, sans geste) : pas de légende, la réserve de 180 part avec elle (AC1)', () => {
    const props = ficheAnnuelToObservationsProps([{ an_obs: 2019, nb_obs: 10 }, { an_obs: 2020, nb_obs: 30 }])
    render(<ObservationsAnnuellesBarPresentation {...props} onSelect={vi.fn()} />)
    expect(captured!.legends).toEqual([])
    expect(captured!.margin.right).toBe(20)
  })

  it('multi-série : légende et marge inchangées (AC2)', () => {
    const data = [{ year: '2020', Oiseaux: 3, Insectes: 5 }]
    render(<ObservationsAnnuellesBarPresentation data={data} keys={['Oiseaux', 'Insectes']} />)
    expect(captured!.legends).toHaveLength(1)
    expect(captured!.legends[0]).toMatchObject({ dataFrom: 'keys', anchor: 'bottom-right', translateX: 160, itemWidth: 140 })
    expect(captured!.margin.right).toBe(180)
  })

  it('export PNG et plein écran : la règle vaut dans chaque mode de rendu (AC9, capture du DOM vivant)', () => {
    const props = ficheAnnuelToObservationsProps([{ an_obs: 2020, nb_obs: 30 }])
    for (const mode of ['export-capture', 'export-fullscreen'] as const) {
      render(
        <ChartRenderProvider value={{ mode }}>
          <ObservationsAnnuellesBarPresentation {...props} />
        </ChartRenderProvider>,
      )
      expect(captured!.legends).toEqual([])
      expect(captured!.margin.right).toBe(20)
    }
  })

  it('mono-série au plancher de descente (légende terminale, plus de geste) : légende retirée', () => {
    render(<ObservationsAnnuellesBarPresentation data={FIXTURE} keys={['Observations']} onSelect={vi.fn()} legendDim="groupe" legendTerminal />)
    expect(captured!.legends).toEqual([])
  })

  it('seuil d\'animation : animé sous le seuil de barres, figé au-delà (backlog-gel-fratrie-famille-sans-ordre, AC5)', () => {
    const annees = Array.from({ length: 27 }, (_, i) => String(2000 + i))
    const cles = (n: number) => Array.from({ length: n }, (_, i) => `Famille ${i}`)
    const donnees = (n: number) => annees.map(year => Object.fromEntries([['year', year], ...cles(n).map(k => [k, 0])]))

    render(<ObservationsAnnuellesBarPresentation data={donnees(30)} keys={cles(30)} />)
    expect(captured!.animate).toBe(true)

    render(<ObservationsAnnuellesBarPresentation data={donnees(272)} keys={cles(272)} />)
    expect(captured!.animate).toBe(false)
  })
  // backlog-mobile-6-axes-lisibles — graduations depuis la taille mesurée par Nivo.
  describe('axes lisibles (backlog-mobile-6)', () => {
    const vingtSixAnnees = Array.from({ length: 26 }, (_, i) => ({ year: String(2000 + i), Observations: 100 * (i + 1) }))

    it('AC2 : un même max rend deux densités à deux hauteurs, écrites comme les chiffres clés', () => {
      const data = [{ year: '2020', Observations: 2400 }]
      reglerTailleNivo({ width: 600, height: 360 })
      render(<ObservationsAnnuellesBarPresentation data={data} keys={['Observations']} />)
      // 360 − 10 − 40 = 310 px de hauteur intérieure
      expect(captured!.axisLeft.tickValues).toEqual([0, 500, 1000, 1500, 2000])
      expect(captured!.gridYValues).toEqual(captured!.axisLeft.tickValues)
      expect(captured!.axisLeft.format(2000)).toBe('2\u202f000')

      reglerTailleNivo({ width: 600, height: 170 })
      render(<ObservationsAnnuellesBarPresentation data={data} keys={['Observations']} />)
      expect(captured!.axisLeft.tickValues).toEqual([0, 1000, 2000])
    })

    it('le domaine reste exact : pas de nice, le max partagé est la décision', () => {
      render(<ObservationsAnnuellesBarPresentation data={[{ year: '2020', Observations: 2437 }]} keys={['Observations']} />)
      expect(captured!.valueScale).toEqual({ type: 'linear', max: 2437, nice: false })
    })

    it('AC3 : 26 années à 290 px intérieurs → une sur cinq, à plat', () => {
      // multi-série : marge droite 180, gauche 80 → 550 − 260 = 290 px
      const data = vingtSixAnnees.map(d => ({ ...d, Oiseaux: 1 }))
      reglerTailleNivo({ width: 550, height: 360 })
      render(<ObservationsAnnuellesBarPresentation data={data} keys={['Observations', 'Oiseaux']} />)
      expect(captured!.axisBottom.tickRotation).toBe(0)
      expect(captured!.axisBottom.tickValues).toEqual(['2000', '2005', '2010', '2015', '2020', '2025'])
    })

    it('AC3 : 26 années à 1 000 px intérieurs → toutes', () => {
      reglerTailleNivo({ width: 1100, height: 360 })
      render(<ObservationsAnnuellesBarPresentation data={vingtSixAnnees} keys={['Observations']} />)
      // mono-série sans geste : marge droite 20 → 1 100 − 100 = 1 000 px
      expect(captured!.axisBottom.tickValues).toHaveLength(26)
    })

    it('AC5 : domaine 0 à 3 → 0, 1, 2, 3, aucune ligne de grille sans étiquette', () => {
      render(<ObservationsAnnuellesBarPresentation data={[{ year: '2020', Observations: 3 }]} keys={['Observations']} />)
      expect(captured!.axisLeft.tickValues).toEqual([0, 1, 2, 3])
      expect(captured!.axisLeft.tickValues.map(captured!.axisLeft.format)).toEqual(['0', '1', '2', '3'])
      expect(captured!.gridYValues).toEqual([0, 1, 2, 3])
    })
  })
})
