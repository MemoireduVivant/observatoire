// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, AC6) : le nuage richesse × abondance, au doigt et à la souris.
 *
 * Même méthode que le lot (`etiquetteTactile.lot.test.tsx`) : le `pointerdown` est simulé sur la
 * racine, puis le `onClick` Nivo capturé est appelé comme Nivo le fait (un nœud par famille).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111', '#222', '#333'] }))
vi.mock('@/hooks/useStableColors', () => ({
  useStableColors: (items: string[]) => items.map((_, i) => ['#111', '#222', '#333'][i] ?? '#999'),
}))
vi.mock('@/contexts/ComparisonScaleContext', () => ({ useComparisonScale: () => undefined }))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

let nuage: any = null
vi.mock('@nivo/scatterplot', () => ({
  ResponsiveScatterPlot: (props: any) => { nuage = props; return <div data-testid="scatter" /> },
}))

import ScatterRichesseAbondancePresentation from '../ScatterRichesseAbondancePresentation'
import type { ScatterRichessePoint } from '../ScatterRichesseAbondancePresentation'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'
import { MultipliciteFiltreProvider } from '@/contexts/MultipliciteFiltreContext'
import { dimensionEstMultipleFiche } from '@/components/dashboards/presentation/translators'

const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const toucher = (pointerType = 'touch') =>
  fireEvent.pointerDown(screen.getByTestId('scatter'), { pointerType, clientX: 10, clientY: 10 })

const POINTS: ScatterRichessePoint[] = [
  { id: 'Turdidae', richesse: 5, nbObs: 50, groupe: 'Oiseaux' },
  { id: 'Carabidae', richesse: 3, nbObs: 20, groupe: 'Insectes' },
]

/** Le nœud que `@nivo/scatterplot` passe à `onClick` et à `tooltip` (`{ node }`). */
const noeud = (famille: string, nbObs = 50, richesse = 5, groupe = 'Oiseaux') => ({
  serieId: famille,
  color: '#111',
  data: { x: richesse, y: nbObs, originalY: nbObs, groupe },
})

const rendre = (props: Partial<React.ComponentProps<typeof ScatterRichesseAbondancePresentation>> = {}) =>
  render(<ScatterRichesseAbondancePresentation points={POINTS} {...props} />)

const couches = () => (nuage.layers ?? []).filter((l: unknown) => typeof l === 'function')

describe('étiquette tactile : ScatterRichesseAbondance (point, territoire et fiche taxon)', () => {
  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); nuage = null })

  it('doigt : le clic ouvre l\'étiquette, aucun filtre ; le bandeau lit ce que lit l\'infobulle', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher()
    act(() => nuage.onClick(noeud('Turdidae')))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe('Turdidae')
    // Série `backlog-noms-fr` (story 4) : « Turdidés » en titre, « Turdidae » en surtitre romain ;
    // la valeur de l'étiquette (et du geste) reste le `lb_nom` latin (D-N2).
    expect(ouverte()?.contenu).toMatchObject({
      color: '#111',
      label: 'Turdidés',
      surtitre: { texte: 'Turdidae', italique: false },
      value: 50,
      unit: 'observations',
      context: { key: 'Groupe', value: 'Oiseaux · 5 espèces' },
    })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur Turdidés')
  })

  it('AC3 : le bouton rejoue exactement le geste du clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucher('mouse')
    act(() => nuage.onClick(noeud('Turdidae')))
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher()
    act(() => nuage.onClick(noeud('Turdidae')))
    ouverte()!.action!.run()

    expect(doigt).toHaveBeenCalledTimes(1)
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'famille', value: 'Turdidae' })
  })

  it('AC6, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher('mouse')
    act(() => nuage.onClick(noeud('Turdidae')))
    act(() => nuage.onClick(noeud('Carabidae', 20, 3, 'Insectes')))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('infobulle Nivo : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucher('mouse')
    const souris = render(nuage.tooltip({ node: noeud('Turdidae') }))
    expect(souris.container.textContent).toContain('Cliquez pour filtrer par famille')
    souris.unmount()
    toucher()
    const doigt = render(<>{nuage.tooltip({ node: noeud('Turdidae') })}</>)
    expect(doigt.container.innerHTML).toBe('')
  })

  it('re-toucher le même point ferme ; un autre déplace ; le fond du graphique ferme', () => {
    rendre({ onSelect: vi.fn() })
    toucher()
    act(() => nuage.onClick(noeud('Turdidae')))
    toucher()
    act(() => nuage.onClick(noeud('Turdidae')))
    expect(ouverte()).toBeNull()

    toucher()
    act(() => nuage.onClick(noeud('Turdidae')))
    toucher()
    act(() => nuage.onClick(noeud('Carabidae', 20, 3, 'Insectes')))
    expect(ouverte()?.valeur).toBe('Carabidae')

    toucher()
    fireEvent.click(screen.getByTestId('scatter'))
    expect(ouverte()).toBeNull()
  })

  it('famille déjà filtrée : aucun bouton qui bascule, `onSelect` jamais appelé', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeFamille: ['Turdidae'] })
    toucher()
    act(() => nuage.onClick(noeud('Turdidae')))
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('famille : « Ajouter … au filtre » au territoire, « Filtrer sur … » en fiche (l\'axe remplace)', () => {
    rendre({ onSelect: vi.fn(), activeFamille: ['Carabidae'] })
    toucher()
    act(() => nuage.onClick(noeud('Turdidae')))
    expect(ouverte()?.action?.label).toBe('Ajouter Turdidés au filtre')
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    render(
      <MultipliciteFiltreProvider value={dimensionEstMultipleFiche}>
        <ScatterRichesseAbondancePresentation points={POINTS} onSelect={vi.fn()} activeFamille="Carabidae" />
      </MultipliciteFiltreProvider>,
    )
    toucher()
    act(() => nuage.onClick(noeud('Turdidae')))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Turdidés')
  })

  it('sans `onSelect` : aucun geste, aucune étiquette', () => {
    rendre()
    expect(nuage.onClick).toBeUndefined()
  })

  it('halo : un anneau autour du point étiqueté, au tableau de bord seulement, retiré à la fermeture', () => {
    rendre({ onSelect: vi.fn() })
    expect(couches()).toHaveLength(0)
    toucher()
    act(() => nuage.onClick(noeud('Turdidae')))
    expect(couches()).toHaveLength(1)
    const nodes = [
      { serieId: 'Turdidae', x: 100, y: 40, size: 9 },
      { serieId: 'Carabidae', x: 60, y: 80, size: 9 },
    ]
    const { container } = render(<svg>{couches()[0]({ nodes })}</svg>)
    const g = container.querySelector('[data-halo-etiquette]')!
    expect(g.getAttribute('pointer-events')).toBe('none')
    const cercles = g.querySelectorAll('circle')
    expect(cercles).toHaveLength(2)
    expect(cercles[0].getAttribute('cx')).toBe('100')
    expect(cercles[0].getAttribute('cy')).toBe('40')
    expect(cercles[0].getAttribute('fill')).toBe('none')

    toucher()
    act(() => nuage.onClick(noeud('Turdidae')))
    expect(couches()).toHaveLength(0)
  })

  it('halo absent d\'une capture PNG', () => {
    render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <ScatterRichesseAbondancePresentation points={POINTS} onSelect={vi.fn()} />
      </ChartRenderProvider>,
    )
    toucher()
    act(() => nuage.onClick(noeud('Turdidae')))
    expect(ouverte()).not.toBeNull()
    expect(couches()).toHaveLength(0)
  })
})
