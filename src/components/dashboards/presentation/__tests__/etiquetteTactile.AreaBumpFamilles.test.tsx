// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, AC6, AC9) : `AreaBumpFamillesPresentation` au doigt et à la
 * souris (ruban d'une famille, territoire et fiche taxon).
 *
 * Même méthode que `etiquetteTactile.lot.test.tsx` : le `pointerdown` est simulé sur la racine,
 * puis le `onClick` Nivo capturé est appelé comme Nivo le fait.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

const observes: Element[] = []
class ResizeObserverMock { observe(el: Element) { observes.push(el) } unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111', '#222', '#333'] }))
vi.mock('@/hooks/useStableColors', () => ({
  useStableColors: (items: string[]) => items.map((_, i) => ['#111', '#222', '#333'][i] ?? '#999'),
}))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

let rubans: any = null
vi.mock('@nivo/bump', () => ({
  ResponsiveAreaBump: (props: any) => { rubans = props; return <div data-testid="area-bump" /> },
}))

import AreaBumpFamillesPresentation from '../AreaBumpFamillesPresentation'
import type { AreaBumpFamilleSerie } from '../AreaBumpFamillesPresentation'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'
import { MultipliciteFiltreProvider } from '@/contexts/MultipliciteFiltreContext'
import { dimensionEstMultipleFiche } from '@/components/dashboards/presentation/translators'

const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const toucher = (pointerType = 'touch') =>
  fireEvent.pointerDown(screen.getByTestId('area-bump'), { pointerType, clientX: 10, clientY: 10 })

const SERIES: AreaBumpFamilleSerie[] = [
  { id: 'Apidae', data: [{ x: 2020, y: 100 }, { x: 2021, y: 90 }, { x: 2022, y: 0 }] },
  { id: 'Carabidae', data: [{ x: 2020, y: 40 }, { x: 2021, y: 70 }, { x: 2022, y: 95 }] },
]

/** Ce que `@nivo/bump` passe à `onClick` et au tooltip : la série calculée. */
const ruban = (id: string, color = '#222') => ({ id, color })

const rendre = (props: Partial<React.ComponentProps<typeof AreaBumpFamillesPresentation>> = {}) =>
  render(<AreaBumpFamillesPresentation series={SERIES} {...props} />)

describe('étiquette tactile : AreaBumpFamilles (ruban d\'une famille)', () => {
  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); rubans = null })

  it('doigt : le clic ouvre l\'étiquette, aucun filtre ; le bandeau lit ce que lit l\'infobulle', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher()
    act(() => rubans.onClick(ruban('Carabidae')))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe('Carabidae')
    expect(ouverte()?.contenu).toMatchObject({ color: '#222', label: 'Carabidés', value: 205, unit: 'observation(s)' })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur Carabidés')
  })

  it('AC3 : le bouton rejoue exactement le geste du clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucher('mouse')
    act(() => rubans.onClick(ruban('Carabidae')))
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher()
    act(() => rubans.onClick(ruban('Carabidae')))
    ouverte()!.action!.run()

    expect(doigt).toHaveBeenCalledTimes(1)
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'famille', value: 'Carabidae' })
  })

  it('territoire, famille multiple : une autre famille posée ⇒ « Ajouter … au filtre »', () => {
    rendre({ onSelect: vi.fn(), activeFamille: ['Apidae'] })
    toucher()
    act(() => rubans.onClick(ruban('Carabidae')))
    expect(ouverte()?.action?.label).toBe('Ajouter Carabidés au filtre')
  })

  it('fiche, la famille remplace (axe `taxo`) : une autre famille posée ⇒ « Filtrer sur … »', () => {
    render(
      <MultipliciteFiltreProvider value={dimensionEstMultipleFiche}>
        <AreaBumpFamillesPresentation series={SERIES} onSelect={vi.fn()} activeFamille="Apidae" />
      </MultipliciteFiltreProvider>,
    )
    toucher()
    act(() => rubans.onClick(ruban('Carabidae')))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Carabidés')
  })

  it('AC6, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher('mouse')
    act(() => rubans.onClick(ruban('Carabidae')))
    act(() => rubans.onClick(ruban('Apidae', '#111')))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('infobulle Nivo : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucher('mouse')
    const souris = render(<>{rubans.tooltip({ serie: ruban('Carabidae') })}</>)
    expect(souris.container.textContent).toContain('Cliquez pour filtrer par famille')
    souris.unmount()
    toucher()
    const doigt = render(<>{rubans.tooltip({ serie: ruban('Carabidae') })}</>)
    expect(doigt.container.innerHTML).toBe('')
  })

  it('re-toucher le même ruban ferme ; un autre déplace ; le fond du graphique ferme', () => {
    rendre({ onSelect: vi.fn() })
    toucher()
    act(() => rubans.onClick(ruban('Carabidae')))
    toucher()
    act(() => rubans.onClick(ruban('Carabidae')))
    expect(ouverte()).toBeNull()

    toucher()
    act(() => rubans.onClick(ruban('Carabidae')))
    toucher()
    act(() => rubans.onClick(ruban('Apidae', '#111')))
    expect(ouverte()?.valeur).toBe('Apidae')

    toucher()
    fireEvent.click(screen.getByTestId('area-bump'))
    expect(ouverte()).toBeNull()
  })

  it('famille déjà filtrée : aucun bouton qui bascule, `onSelect` jamais appelé', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeFamille: ['Carabidae'] })
    toucher()
    act(() => rubans.onClick(ruban('Carabidae')))
    expect(ouverte()?.valeur).toBe('Carabidae')
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('la mesure de largeur garde son `ref` : la racine du geste ne l\'écrase pas', () => {
    observes.length = 0
    rendre({ onSelect: vi.fn() })
    expect(observes).toHaveLength(1)
    expect(observes[0].contains(screen.getByTestId('area-bump'))).toBe(true)
    expect(observes[0].parentElement?.hasAttribute('data-etiquette-tactile')).toBe(true)
  })

  it('sans `onSelect` : aucun geste, aucune étiquette', () => {
    rendre()
    expect(rubans.onClick).toBeUndefined()
  })

  it('halo : autour du ruban étiqueté, au tableau de bord seulement, retiré à la fermeture', () => {
    const couches = () => (rubans.layers ?? []).filter((l: unknown) => typeof l === 'function')
    rendre({ onSelect: vi.fn() })
    expect(couches()).toHaveLength(0)
    toucher()
    act(() => rubans.onClick(ruban('Carabidae')))
    expect(couches()).toHaveLength(1)
    const halo = couches()[0]
    const series = [
      { id: 'Apidae', areaPoints: ['a'] },
      { id: 'Carabidae', areaPoints: ['c'] },
    ]
    const areaGenerator = (pts: string[]) => (pts[0] === 'c' ? 'M0,0L10,0L10,10Z' : 'M5,5Z')
    const { container } = render(<svg>{halo({ series, areaGenerator })}</svg>)
    const g = container.querySelector('[data-halo-etiquette]')!
    expect(g.getAttribute('pointer-events')).toBe('none')
    const traces = g.querySelectorAll('path')
    expect(traces).toHaveLength(2)
    expect(traces[0].getAttribute('d')).toBe('M0,0L10,0L10,10Z')
    expect(traces[0].getAttribute('fill')).toBe('none')

    toucher()
    act(() => rubans.onClick(ruban('Carabidae')))
    expect(couches()).toHaveLength(0)
  })

  it('halo absent d\'une capture PNG', () => {
    render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <AreaBumpFamillesPresentation series={SERIES} onSelect={vi.fn()} />
      </ChartRenderProvider>,
    )
    toucher()
    act(() => rubans.onClick(ruban('Carabidae')))
    expect(ouverte()).not.toBeNull()
    expect((rubans.layers ?? []).filter((l: unknown) => typeof l === 'function')).toHaveLength(0)
  })
})
