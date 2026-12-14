// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, AC6, AC9) : `AccumulationCurvePresentation` au doigt et à la
 * souris (point d'une aire cumulée, territoire et fiches).
 *
 * Même méthode que `etiquetteTactile.lot.test.tsx` : le `pointerdown` est simulé sur la racine,
 * puis le `onClick` Nivo capturé est appelé comme Nivo le fait.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))
vi.mock('@nivo/core', async (orig) => ({
  ...(await orig<typeof import('@nivo/core')>()),
  ResponsiveWrapper: (await import('@/test/nivoTaille')).ResponsiveWrapperFactice,
}))

let ligne: any = null
vi.mock('@nivo/line', () => ({
  Line: (props: any) => { ligne = props; return <div data-testid="line" /> },
  isPoint: () => true,
}))

import AccumulationCurvePresentation from '../AccumulationCurvePresentation'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { reglerTailleNivo } from '@/test/nivoTaille'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'

const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const toucher = (pointerType = 'touch') =>
  fireEvent.pointerDown(screen.getByTestId('line'), { pointerType, clientX: 10, clientY: 10 })

const DONNEES = [
  { x: 2010, y: 5 },
  { x: 2015, y: 12, previousY: 5 },
  { x: 2020, y: 20, previousY: 12 },
]

/** Ce que `@nivo/line` passe à `onClick` et au tooltip : le point du maillage. */
const point = (annee: number, y: number, previousY?: number) =>
  ({ id: `Accumulation.${annee}`, x: 40, y: 60, color: '#2d5016', data: { x: annee, y, previousY } })

const rendre = (props: Partial<React.ComponentProps<typeof AccumulationCurvePresentation>> = {}) =>
  render(
    <AccumulationCurvePresentation
      data={DONNEES}
      yLegend="Espèces cumulées"
      cumulUnit="espèces cumulées"
      deltaLabel={(n) => `+${n} espèce(s) cette année`}
      {...props}
    />,
  )

describe('étiquette tactile : AccumulationCurve (point d\'une aire cumulée)', () => {
  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); ligne = null; reglerTailleNivo() })

  it('doigt : le clic ouvre l\'étiquette, aucun filtre ; le bandeau lit ce que lit l\'infobulle', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher()
    act(() => ligne.onClick(point(2015, 12, 5)))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe(2015)
    expect(ouverte()?.contenu).toMatchObject({ color: '#2d5016', label: '2015', value: 12, unit: 'espèces cumulées' })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur 2015')
  })

  it('AC3 : le bouton rejoue exactement le geste du clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucher('mouse')
    act(() => ligne.onClick(point(2015, 12, 5)))
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher()
    act(() => ligne.onClick(point(2015, 12, 5)))
    ouverte()!.action!.run()

    expect(doigt).toHaveBeenCalledTimes(1)
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'annee', value: 2015 })
  })

  it('AC6, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher('mouse')
    act(() => ligne.onClick(point(2015, 12, 5)))
    act(() => ligne.onClick(point(2020, 20, 12)))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('infobulle Nivo : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucher('mouse')
    const souris = render(<>{ligne.tooltip({ point: point(2015, 12, 5) })}</>)
    expect(souris.container.textContent).toContain('Cliquez pour filtrer par année')
    expect(souris.container.textContent).toContain('+7 espèce(s) cette année')
    souris.unmount()
    toucher()
    const doigt = render(<>{ligne.tooltip({ point: point(2015, 12, 5) })}</>)
    expect(doigt.container.innerHTML).toBe('')
  })

  it('re-toucher le même point ferme ; un autre déplace ; le fond du graphique ferme', () => {
    rendre({ onSelect: vi.fn() })
    toucher()
    act(() => ligne.onClick(point(2015, 12, 5)))
    toucher()
    act(() => ligne.onClick(point(2015, 12, 5)))
    expect(ouverte()).toBeNull()

    toucher()
    act(() => ligne.onClick(point(2015, 12, 5)))
    toucher()
    act(() => ligne.onClick(point(2020, 20, 12)))
    expect(ouverte()?.valeur).toBe(2020)

    toucher()
    fireEvent.click(screen.getByTestId('line'))
    expect(ouverte()).toBeNull()
  })

  it('année déjà filtrée : aucun bouton qui bascule, `onSelect` jamais appelé', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeSelection: { dim: 'annee', value: [2015] } })
    toucher()
    act(() => ligne.onClick(point(2015, 12, 5)))
    expect(ouverte()?.valeur).toBe(2015)
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('sans `onSelect` : aucun geste, aucune étiquette', () => {
    rendre()
    expect(ligne.onClick).toBeUndefined()
  })

  it('halo : autour du point étiqueté, au tableau de bord seulement, retiré à la fermeture', () => {
    const couches = () => ligne.layers.filter((l: unknown) => typeof l === 'function')
    rendre({ onSelect: vi.fn() })
    expect(couches()).toHaveLength(0)
    toucher()
    act(() => ligne.onClick(point(2015, 12, 5)))
    expect(couches()).toHaveLength(1)
    const halo = couches()[0]
    const points = [
      { id: 'a', x: 10, y: 80, data: { x: 2010 } },
      { id: 'b', x: 40, y: 60, data: { x: 2015 } },
    ]
    const { container } = render(<svg>{halo({ points })}</svg>)
    const g = container.querySelector('[data-halo-etiquette]')!
    expect(g.getAttribute('pointer-events')).toBe('none')
    const cercles = g.querySelectorAll('circle')
    expect(cercles).toHaveLength(2)
    expect(cercles[0].getAttribute('cx')).toBe('40')
    expect(cercles[0].getAttribute('cy')).toBe('60')
    expect(cercles[0].getAttribute('fill')).toBe('none')

    toucher()
    act(() => ligne.onClick(point(2015, 12, 5)))
    expect(couches()).toHaveLength(0)
  })

  it('halo absent d\'une capture PNG', () => {
    render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <AccumulationCurvePresentation
          data={DONNEES}
          yLegend="Espèces cumulées"
          cumulUnit="espèces cumulées"
          deltaLabel={(n) => `+${n}`}
          onSelect={vi.fn()}
        />
      </ChartRenderProvider>,
    )
    toucher()
    act(() => ligne.onClick(point(2015, 12, 5)))
    expect(ouverte()).not.toBeNull()
    expect(ligne.layers.filter((l: unknown) => typeof l === 'function')).toHaveLength(0)
  })
})
