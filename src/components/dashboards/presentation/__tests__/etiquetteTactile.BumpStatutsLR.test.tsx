// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, AC6, AC9) : `BumpStatutsLRPresentation` au doigt et à la
 * souris (point d'une trajectoire de catégorie liste rouge, territoire et fiche taxon).
 *
 * Même méthode que `etiquetteTactile.lot.test.tsx` : le `pointerdown` est simulé sur la racine,
 * puis le `onClick` Nivo capturé est appelé comme Nivo le fait. Le clic porte un anti-rebond de
 * 400 ms (`Date.now`), et le geste lu au `pointerdown` vaut pour le `click` qui suit de près :
 * l'horloge est figée, et chaque toucher l'avance d'une seconde, pour que deux touchers successifs
 * du test comptent comme deux gestes.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

const observes: Element[] = []
class ResizeObserverMock { observe(el: Element) { observes.push(el) } unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

let ligne: any = null
vi.mock('@nivo/line', () => ({
  ResponsiveLine: (props: any) => { ligne = props; return <div data-testid="line" /> },
  isPoint: () => true,
}))

import BumpStatutsLRPresentation from '../BumpStatutsLRPresentation'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'

let horloge = 0
const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const toucher = (pointerType = 'touch') => {
  horloge += 1000
  fireEvent.pointerDown(screen.getByTestId('line'), { pointerType, clientX: 10, clientY: 10 })
}

const SERIES = [
  { id: 'VU', data: [{ x: 2010, y: 1 }, { x: 2011, y: 2 }] },
  { id: 'LC', data: [{ x: 2010, y: 3 }, { x: 2011, y: null }] },
]

/** Ce que `@nivo/line` passe à `onClick` et au tooltip : le point du maillage. */
const point = (serie: string, annee: number, y: number) =>
  ({ id: `${serie}.${annee}`, seriesId: serie, seriesColor: '#abc', x: 40, y: 60, data: { x: annee, y } })

const rendre = (props: Partial<React.ComponentProps<typeof BumpStatutsLRPresentation>> = {}) =>
  render(<BumpStatutsLRPresentation series={SERIES} yMax={3} {...props} />)

describe('étiquette tactile : BumpStatutsLR (point d\'une trajectoire liste rouge)', () => {
  beforeEach(() => {
    useEtiquetteTactileStore.setState({ ouverte: null })
    ligne = null
    horloge = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => horloge)
  })
  afterEach(() => { vi.restoreAllMocks() })

  it('doigt : le clic ouvre l\'étiquette, aucun filtre ; le bandeau lit ce que lit l\'infobulle', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher()
    act(() => ligne.onClick(point('VU', 2011, 2)))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe('VU')
    expect(ouverte()?.contenu).toMatchObject({
      label: 'VU — Vulnérable',
      value: 2,
      unit: 'espèces',
      context: { key: 'Année', value: '2011' },
    })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur Vulnérable')
  })

  it('AC3 : le bouton rejoue exactement le geste du clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucher('mouse')
    act(() => ligne.onClick(point('VU', 2011, 2)))
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher()
    act(() => ligne.onClick(point('VU', 2011, 2)))
    ouverte()!.action!.run()

    expect(doigt).toHaveBeenCalledTimes(1)
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'VU' })
  })

  it('AC6, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher('mouse')
    act(() => ligne.onClick(point('VU', 2011, 2)))
    horloge += 1000
    act(() => ligne.onClick(point('LC', 2010, 3)))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('infobulle Nivo : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucher('mouse')
    const souris = render(<>{ligne.tooltip({ point: point('VU', 2011, 2) })}</>)
    expect(souris.container.textContent).toContain('Cliquez pour filtrer par catégorie liste rouge')
    souris.unmount()
    toucher()
    const doigt = render(<>{ligne.tooltip({ point: point('VU', 2011, 2) })}</>)
    expect(doigt.container.innerHTML).toBe('')
  })

  it('re-toucher la même trajectoire ferme ; une autre déplace ; le fond du graphique ferme', () => {
    rendre({ onSelect: vi.fn() })
    toucher()
    act(() => ligne.onClick(point('VU', 2011, 2)))
    toucher()
    act(() => ligne.onClick(point('VU', 2011, 2)))
    expect(ouverte()).toBeNull()

    toucher()
    act(() => ligne.onClick(point('VU', 2011, 2)))
    toucher()
    act(() => ligne.onClick(point('LC', 2010, 3)))
    expect(ouverte()?.valeur).toBe('LC')

    toucher()
    fireEvent.click(screen.getByTestId('line'))
    expect(ouverte()).toBeNull()
  })

  it('catégorie déjà filtrée : aucun bouton qui bascule, `onSelect` jamais appelé', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeLR: ['VU'] })
    toucher()
    act(() => ligne.onClick(point('VU', 2011, 2)))
    expect(ouverte()?.valeur).toBe('VU')
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('la mesure de largeur garde son `ref` : la racine du geste ne l\'écrase pas', () => {
    observes.length = 0
    rendre({ onSelect: vi.fn() })
    expect(observes).toHaveLength(1)
    expect(observes[0].contains(screen.getByTestId('line'))).toBe(true)
    expect(observes[0].parentElement?.hasAttribute('data-etiquette-tactile')).toBe(true)
  })

  it('sans `onSelect` : aucun geste, aucune étiquette', () => {
    rendre()
    expect(ligne.onClick).toBeUndefined()
  })

  it('halo : autour du point touché, au tableau de bord seulement, retiré à la fermeture', () => {
    // La couche des lignes bornées est déjà une fonction : le halo est la seconde.
    const couches = () => ligne.layers.filter((l: unknown) => typeof l === 'function')
    rendre({ onSelect: vi.fn() })
    expect(couches()).toHaveLength(1)
    toucher()
    act(() => ligne.onClick(point('VU', 2011, 2)))
    expect(couches()).toHaveLength(2)
    const halo = couches()[1]
    const points = [
      { id: 'VU.2010', seriesId: 'VU', x: 10, y: 80, data: { x: 2010 } },
      { id: 'VU.2011', seriesId: 'VU', x: 40, y: 60, data: { x: 2011 } },
      { id: 'LC.2011', seriesId: 'LC', x: 40, y: 20, data: { x: 2011 } },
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
    act(() => ligne.onClick(point('VU', 2010, 1)))
    expect(couches()).toHaveLength(1)
  })

  it('halo absent d\'une capture PNG', () => {
    render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <BumpStatutsLRPresentation series={SERIES} yMax={3} onSelect={vi.fn()} />
      </ChartRenderProvider>,
    )
    toucher()
    act(() => ligne.onClick(point('VU', 2011, 2)))
    expect(ouverte()).not.toBeNull()
    expect(ligne.layers.filter((l: unknown) => typeof l === 'function')).toHaveLength(1)
  })
})
