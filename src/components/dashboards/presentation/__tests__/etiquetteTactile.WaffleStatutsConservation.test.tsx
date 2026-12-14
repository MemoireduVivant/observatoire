// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, AC6) : le waffle des statuts de conservation, au doigt et à la
 * souris.
 *
 * Même méthode que le lot (`etiquetteTactile.lot.test.tsx`) : le `pointerdown` est simulé sur la
 * racine, puis le `onClick` Nivo capturé est appelé comme Nivo le fait (la donnée calculée de la
 * catégorie, pas la cellule). La légende, ses boutons HTML, passe aussi en deux temps (D4).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

let gaufre: any = null
vi.mock('@nivo/waffle', () => ({
  ResponsiveWaffle: (props: any) => { gaufre = props; return <div data-testid="waffle" /> },
}))

import WaffleStatutsConservationPresentation from '../WaffleStatutsConservationPresentation'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'

const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const toucher = (el: HTMLElement = screen.getByTestId('waffle'), pointerType = 'touch') =>
  fireEvent.pointerDown(el, { pointerType, clientX: 10, clientY: 10 })

const LR = [
  { id: 'Vulnérable', label: 'Vulnérable (3)', value: 3 },
  { id: 'Préoccupation mineure', label: 'Préoccupation mineure (7)', value: 7 },
]

/** La donnée calculée que `@nivo/waffle` passe à `onClick` (et, sous `data`, à `tooltip`). */
const categorie = (id: string, value = 3) => ({ id, label: `${id} (${value})`, value, color: '#d3001b' })

const rendre = (props: Partial<React.ComponentProps<typeof WaffleStatutsConservationPresentation>> = {}) =>
  render(<WaffleStatutsConservationPresentation data={LR} total={10} {...props} />)

const couches = () => (gaufre.layers ?? []).filter((l: unknown) => typeof l === 'function')

describe('étiquette tactile : WaffleStatutsConservation (cellules d\'une catégorie, territoire)', () => {
  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); gaufre = null })

  it('doigt : le clic ouvre l\'étiquette, aucun filtre ; le bandeau lit ce que lit l\'infobulle', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher()
    act(() => gaufre.onClick(categorie('Vulnérable')))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe('Vulnérable')
    expect(ouverte()?.contenu).toMatchObject({
      color: '#d3001b',
      label: 'Vulnérable',
      value: 3,
      unit: 'espèce(s)',
      squareDot: true,
      isFiltered: false,
    })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur Vulnérable')
  })

  it('AC3 : le bouton rejoue exactement le geste du clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucher(undefined, 'mouse')
    act(() => gaufre.onClick(categorie('Vulnérable')))
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher()
    act(() => gaufre.onClick(categorie('Vulnérable')))
    ouverte()!.action!.run()

    expect(doigt).toHaveBeenCalledTimes(1)
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'Vulnérable' })
  })

  it('Liste rouge est multiple : une autre catégorie posée ⇒ « Ajouter … au filtre »', () => {
    rendre({ onSelect: vi.fn(), activeSelection: { dim: 'redListCategory', value: ['Préoccupation mineure'] } })
    toucher()
    act(() => gaufre.onClick(categorie('Vulnérable')))
    expect(ouverte()?.action?.label).toBe('Ajouter Vulnérable au filtre')
  })

  it('catégorie déjà filtrée : aucun bouton qui bascule, `onSelect` jamais appelé', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeSelection: { dim: 'redListCategory', value: ['Vulnérable'] } })
    toucher()
    act(() => gaufre.onClick(categorie('Vulnérable')))
    expect(ouverte()?.action).toBeNull()
    expect(ouverte()?.contenu.isFiltered).toBe(true)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('AC6, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher(undefined, 'mouse')
    act(() => gaufre.onClick(categorie('Vulnérable')))
    act(() => gaufre.onClick(categorie('Préoccupation mineure', 7)))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('infobulle Nivo : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucher(undefined, 'mouse')
    const souris = render(gaufre.tooltip({ data: categorie('Vulnérable') }))
    expect(souris.container.textContent).toContain('Cliquez pour filtrer par statut')
    souris.unmount()
    toucher()
    const doigt = render(<>{gaufre.tooltip({ data: categorie('Vulnérable') })}</>)
    expect(doigt.container.innerHTML).toBe('')
  })

  it('re-toucher la même catégorie ferme ; une autre déplace ; le fond du graphique ferme', () => {
    rendre({ onSelect: vi.fn() })
    toucher()
    act(() => gaufre.onClick(categorie('Vulnérable')))
    toucher()
    act(() => gaufre.onClick(categorie('Vulnérable')))
    expect(ouverte()).toBeNull()

    toucher()
    act(() => gaufre.onClick(categorie('Vulnérable')))
    toucher()
    act(() => gaufre.onClick(categorie('Préoccupation mineure', 7)))
    expect(ouverte()?.valeur).toBe('Préoccupation mineure')

    toucher()
    fireEvent.click(screen.getByTestId('waffle'))
    expect(ouverte()).toBeNull()
  })

  it('légende (D4) : au doigt, l\'étiquette ; son bouton rejoue le clic souris de l\'entrée', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    const entreeSouris = screen.getByRole('button', { name: /Vulnérable/ })
    toucher(entreeSouris, 'mouse')
    fireEvent.click(entreeSouris)
    expect(souris).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'Vulnérable' })
    expect(ouverte()).toBeNull()
    cleanup()

    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    const entree = screen.getByRole('button', { name: /Vulnérable/ })
    toucher(entree)
    fireEvent.click(entree)
    expect(doigt).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe('Vulnérable')
    expect(ouverte()?.contenu).toMatchObject({ label: 'Vulnérable', value: 3, unit: 'espèce(s)' })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
  })

  it('sans `onSelect` : aucun geste, aucune étiquette', () => {
    rendre()
    expect(gaufre.onClick).toBeUndefined()
  })

  it('halo : le contour des cellules de la catégorie étiquetée, au tableau de bord seulement', () => {
    rendre({ onSelect: vi.fn() })
    expect(couches()).toHaveLength(0)
    toucher()
    act(() => gaufre.onClick(categorie('Vulnérable')))
    expect(couches()).toHaveLength(1)
    const computedData = [
      { id: 'Vulnérable', polygons: [[[0, 0], [30, 0], [30, 10], [0, 10]], [[40, 0], [50, 0], [50, 10], [40, 10]]] },
      { id: 'Préoccupation mineure', polygons: [[[0, 10], [50, 10], [50, 50], [0, 50]]] },
    ]
    const { container } = render(<svg>{couches()[0]({ cells: [], computedData })}</svg>)
    const g = container.querySelector('[data-halo-etiquette]')!
    expect(g.getAttribute('pointer-events')).toBe('none')
    const traces = g.querySelectorAll('path')
    expect(traces).toHaveLength(2)
    // Le contour des DEUX blocs de cellules de la catégorie, jamais de remplissage (AN2).
    expect(traces[0].getAttribute('d')).toBe('M0,0L30,0L30,10L0,10ZM40,0L50,0L50,10L40,10Z')
    expect(traces[0].getAttribute('fill')).toBe('none')

    toucher()
    act(() => gaufre.onClick(categorie('Vulnérable')))
    expect(couches()).toHaveLength(0)
  })

  it('halo absent d\'une capture PNG', () => {
    render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <WaffleStatutsConservationPresentation data={LR} total={10} onSelect={vi.fn()} />
      </ChartRenderProvider>,
    )
    toucher()
    act(() => gaufre.onClick(categorie('Vulnérable')))
    expect(ouverte()).not.toBeNull()
    expect(couches()).toHaveLength(0)
  })
})
