// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, AC6) : `HeatmapMoisGroupePresentation` au doigt et à la souris.
 *
 * Même méthode que `etiquetteTactile.lot.test.tsx` : le `pointerdown` est simulé sur la racine, puis
 * le `onClick` Nivo capturé est appelé comme Nivo le fait.
 *
 * La cellule émet la dimension du niveau de drill courant (`drillDim`) : au territoire `ordre` et
 * `famille` empilent, en fiche ils remplacent (axe `taxo`), d'où le cas sous fournisseur.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59'] }))

let heatmap: any = null
vi.mock('@nivo/heatmap', () => ({
  ResponsiveHeatMap: (props: any) => { heatmap = props; return <div data-testid="heatmap" /> },
}))

import HeatmapMoisGroupePresentation from '../HeatmapMoisGroupePresentation'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'
import { MultipliciteFiltreProvider } from '@/contexts/MultipliciteFiltreContext'
import { dimensionEstMultipleFiche } from '@/components/dashboards/presentation/translators'

const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const toucher = (pointerType = 'touch') =>
  fireEvent.pointerDown(screen.getByTestId('heatmap'), { pointerType, clientX: 10, clientY: 10 })

const ROWS = [
  { id: 'Oiseaux', data: [{ x: 'Mars', y: 1.9, rawY: 6 }, { x: 'Juin', y: 0.7, rawY: 1 }] },
  { id: 'Insectes', data: [{ x: 'Mars', y: 0, rawY: 0 }, { x: 'Juin', y: 1.1, rawY: 2 }] },
]

/** Ce que `@nivo/heatmap` passe à son `onClick` et à son infobulle : la cellule calculée. */
const cellule = (groupe = 'Oiseaux', mois = 'Mars', rawY = 6) =>
  ({ serieId: groupe, color: '#2d5016', data: { x: mois, y: Math.log1p(rawY), rawY } })
const cliquer = (c = cellule()) => act(() => heatmap.onClick(c))

describe('étiquette tactile : HeatmapMoisGroupe (cellule, territoire et fiche taxon)', () => {
  const rendre = (props: Partial<React.ComponentProps<typeof HeatmapMoisGroupePresentation>> = {}) =>
    render(
      <HeatmapMoisGroupePresentation
        rows={ROWS}
        drillDim="groupe"
        drillLevelLabel="groupe taxonomique"
        canDrillDown
        {...props}
      />,
    )

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); heatmap = null })

  it('doigt : le clic ouvre l\'étiquette, aucun filtre ; le bandeau lit ce que lit l\'infobulle', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher()
    cliquer()
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe('Oiseaux')
    expect(ouverte()?.contenu).toMatchObject({
      label: 'Oiseaux', value: 6, unit: 'observation(s)', context: { key: 'Mois', value: 'Mars' },
    })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur Oiseaux')
  })

  it('AC3 : le bouton rejoue exactement le geste du clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucher('mouse')
    cliquer()
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher()
    cliquer()
    ouverte()!.action!.run()

    expect(doigt).toHaveBeenCalledTimes(1)
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'groupe', value: 'Oiseaux' })
  })

  it('groupe déjà filtré : aucun bouton qui bascule, `onSelect` jamais appelé', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, selectedGroupe: 'Oiseaux' })
    toucher()
    cliquer()
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('`ordre` : « Ajouter … au filtre » au territoire, « Filtrer sur … » en fiche (l\'axe taxo remplace)', () => {
    const lepido = cellule('Lepidoptera', 'Juin', 2)
    const surOrdre = vi.fn()
    rendre({ onSelect: surOrdre, drillDim: 'ordre', selectedGroupe: 'Coleoptera' })
    toucher()
    cliquer(lepido)
    // Série `backlog-noms-fr` (story 4) : le bouton nomme l'ordre en français, l'étiquette porte le
    // latin en surtitre ; le geste rejoué pose le `lb_nom` latin (D-N2).
    expect(ouverte()?.action?.label).toBe('Ajouter Papillons au filtre')
    expect(ouverte()?.contenu).toMatchObject({ label: 'Papillons', surtitre: { texte: 'Lepidoptera', italique: false } })
    ouverte()!.action!.run()
    expect(surOrdre).toHaveBeenCalledWith({ dim: 'ordre', value: 'Lepidoptera' })
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    render(
      <MultipliciteFiltreProvider value={dimensionEstMultipleFiche}>
        <HeatmapMoisGroupePresentation
          rows={ROWS}
          onSelect={vi.fn()}
          drillDim="ordre"
          drillLevelLabel="ordre"
          canDrillDown
          selectedGroupe="Coleoptera"
        />
      </MultipliciteFiltreProvider>,
    )
    toucher()
    cliquer(lepido)
    expect(ouverte()?.action?.label).toBe('Filtrer sur Papillons')
  })

  it('AC6, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher('mouse')
    cliquer()
    cliquer(cellule('Insectes', 'Juin', 2))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('infobulle Nivo : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucher('mouse')
    const souris = render(heatmap.tooltip({ cell: cellule() }))
    expect(souris.container.textContent).toContain('Cliquez pour filtrer par groupe taxonomique')
    souris.unmount()
    toucher()
    const doigt = render(<>{heatmap.tooltip({ cell: cellule() })}</>)
    expect(doigt.container.innerHTML).toBe('')
  })

  it('re-toucher le même groupe ferme ; un autre déplace ; le fond du graphique ferme', () => {
    rendre({ onSelect: vi.fn() })
    toucher()
    cliquer()
    toucher()
    cliquer(cellule('Oiseaux', 'Juin', 1))
    expect(ouverte()).toBeNull()

    toucher()
    cliquer()
    toucher()
    cliquer(cellule('Insectes', 'Juin', 2))
    expect(ouverte()?.valeur).toBe('Insectes')

    toucher()
    fireEvent.click(screen.getByTestId('heatmap'))
    expect(ouverte()).toBeNull()
  })

  it('niveau non drillable : aucun geste, aucune étiquette', () => {
    rendre({ onSelect: vi.fn(), canDrillDown: false })
    expect(heatmap.onClick).toBeUndefined()
  })

  it('halo : un cadre autour de la LIGNE du groupe étiqueté, au tableau de bord, retiré à la fermeture', () => {
    const couches = () => heatmap.layers.filter((l: unknown) => typeof l === 'function')
    rendre({ onSelect: vi.fn() })
    expect(couches()).toHaveLength(0)
    toucher()
    cliquer()
    expect(couches()).toHaveLength(1)
    const halo = couches()[0]
    // Cellules au format Nivo : `x`/`y` au CENTRE de la cellule.
    const cells = [
      { id: 'Oiseaux.Mars', serieId: 'Oiseaux', x: 30, y: 20, width: 20, height: 20, data: { x: 'Mars' } },
      { id: 'Oiseaux.Juin', serieId: 'Oiseaux', x: 50, y: 20, width: 20, height: 20, data: { x: 'Juin' } },
      { id: 'Insectes.Mars', serieId: 'Insectes', x: 30, y: 40, width: 20, height: 20, data: { x: 'Mars' } },
    ]
    const { container } = render(<svg>{halo({ cells })}</svg>)
    const g = container.querySelector('[data-halo-etiquette]')!
    expect(g.getAttribute('pointer-events')).toBe('none')
    const rects = g.querySelectorAll('rect')
    expect(rects).toHaveLength(2)
    // La ligne Oiseaux va de x 20 à 60, y 10 à 30 : le cadre l'entoure (AN2).
    expect(Number(rects[0].getAttribute('x'))).toBe(16)
    expect(Number(rects[0].getAttribute('width'))).toBe(48)
    expect(Number(rects[0].getAttribute('height'))).toBe(28)
    expect(rects[0].getAttribute('fill')).toBe('none')

    toucher()
    cliquer()
    expect(couches()).toHaveLength(0)
  })

  it('halo absent d\'une capture PNG', () => {
    render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <HeatmapMoisGroupePresentation rows={ROWS} onSelect={vi.fn()} drillDim="groupe" canDrillDown />
      </ChartRenderProvider>,
    )
    toucher()
    cliquer()
    expect(heatmap.layers.filter((l: unknown) => typeof l === 'function')).toHaveLength(0)
  })
})
