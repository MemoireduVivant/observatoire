// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, AC6) : `StatusTreemapPresentation` au doigt et à la souris.
 *
 * Même méthode que le lot (`etiquetteTactile.lot.test.tsx`) : le `pointerdown` est simulé sur la
 * racine, puis le `onClick` Nivo capturé est appelé comme Nivo le fait.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

let tm: any = null
vi.mock('@nivo/treemap', () => ({
  ResponsiveTreeMap: (props: any) => { tm = props; return <div data-testid="treemap" /> },
}))

import StatusTreemapPresentation from '../StatusTreemapPresentation'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'

const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const toucher = (pointerType = 'touch') =>
  fireEvent.pointerDown(screen.getByTestId('treemap'), { pointerType, clientX: 10, clientY: 10 })

/** Ce que `@nivo/treemap` passe à `onClick` et au tooltip : le nœud calculé. */
const noeud = (id: string, value = 6) => ({ id, value, color: '#2d5016', x: 10, y: 20, width: 40, height: 30 })

const FIXTURE = {
  id: 'Statuts réglementaires',
  value: 0,
  children: [
    { id: 'Protégé', value: 6 },
    { id: 'Déterminant ZNIEFF', value: 4 },
  ],
}

describe('étiquette tactile : StatusTreemap (rectangle de treemap, territoire et fiche taxon)', () => {
  const rendre = (props: Partial<React.ComponentProps<typeof StatusTreemapPresentation>> = {}) =>
    render(<StatusTreemapPresentation data={FIXTURE} {...props} />)
  const couches = () => (tm.layers ?? []).filter((l: unknown) => typeof l === 'function')

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); tm = null })

  it('doigt : le clic ouvre l\'étiquette, aucun filtre ; le bandeau lit ce que lit l\'infobulle', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher()
    act(() => tm.onClick(noeud('Protégé')))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe('Protégé')
    expect(ouverte()?.contenu).toMatchObject({ label: 'Protégé', value: 6, unit: 'espèces', isFiltered: false })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur Protégé')
  })

  it('AC3 : le bouton rejoue exactement le geste du clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucher('mouse')
    act(() => tm.onClick(noeud('Protégé')))
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher()
    act(() => tm.onClick(noeud('Protégé')))
    ouverte()!.action!.run()

    expect(doigt).toHaveBeenCalledTimes(1)
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'statutReglementaire', value: 'Protégé' })
  })

  it('statut multiple : un autre statut posé ⇒ « Ajouter … au filtre »', () => {
    rendre({ onSelect: vi.fn(), activeSelection: { dim: 'statutReglementaire', value: ['Déterminant ZNIEFF'] } })
    toucher()
    act(() => tm.onClick(noeud('Protégé')))
    expect(ouverte()?.action?.label).toBe('Ajouter Protégé au filtre')
  })

  it('statut déjà filtré : aucun bouton qui bascule, `onSelect` jamais appelé', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeSelection: { dim: 'statutReglementaire', value: ['Protégé'] } })
    toucher()
    act(() => tm.onClick(noeud('Protégé')))
    expect(ouverte()?.action).toBeNull()
    expect(ouverte()?.contenu.isFiltered).toBe(true)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('AC6, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher('mouse')
    act(() => tm.onClick(noeud('Protégé')))
    act(() => tm.onClick(noeud('Déterminant ZNIEFF', 4)))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('la racine reste inerte, au doigt comme à la souris', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher()
    act(() => tm.onClick(noeud('Statuts réglementaires')))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()).toBeNull()
  })

  it('infobulle Nivo : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucher('mouse')
    const souris = render(<>{tm.tooltip({ node: noeud('Protégé') })}</>)
    expect(souris.container.textContent).toContain('Cliquez pour filtrer par statut')
    souris.unmount()
    toucher()
    const doigt = render(<>{tm.tooltip({ node: noeud('Protégé') })}</>)
    expect(doigt.container.innerHTML).toBe('')
  })

  it('re-toucher le même rectangle ferme ; un autre déplace ; le fond du graphique ferme', () => {
    rendre({ onSelect: vi.fn() })
    toucher()
    act(() => tm.onClick(noeud('Protégé')))
    toucher()
    act(() => tm.onClick(noeud('Protégé')))
    expect(ouverte()).toBeNull()

    toucher()
    act(() => tm.onClick(noeud('Protégé')))
    toucher()
    act(() => tm.onClick(noeud('Déterminant ZNIEFF', 4)))
    expect(ouverte()?.valeur).toBe('Déterminant ZNIEFF')

    toucher()
    fireEvent.click(screen.getByTestId('treemap'))
    expect(ouverte()).toBeNull()
  })

  it('halo : autour du rectangle étiqueté, au tableau de bord seulement, retiré à la fermeture', () => {
    rendre({ onSelect: vi.fn() })
    expect(couches()).toHaveLength(0)
    toucher()
    act(() => tm.onClick(noeud('Protégé')))
    expect(couches()).toHaveLength(1)
    const nodes = [
      { ...noeud('Statuts réglementaires'), x: 0, y: 0, width: 200, height: 100 },
      noeud('Protégé'),
      { ...noeud('Déterminant ZNIEFF', 4), x: 60 },
    ]
    const { container } = render(<svg>{React.createElement(couches()[0], { nodes })}</svg>)
    const g = container.querySelector('[data-halo-etiquette]')!
    expect(g).not.toBeNull()
    expect(g.getAttribute('pointer-events')).toBe('none')
    const rects = g.querySelectorAll('rect')
    expect(rects).toHaveLength(2)
    // Le cadre entoure le rectangle, il ne le recouvre pas (AN2) : plus large que lui, sans remplissage.
    expect(Number(rects[0].getAttribute('width'))).toBeGreaterThan(40)
    expect(Number(rects[0].getAttribute('x'))).toBeLessThan(10)
    expect(rects[0].getAttribute('fill')).toBe('none')

    toucher()
    act(() => tm.onClick(noeud('Protégé')))
    expect(couches()).toHaveLength(0)
  })

  it('halo absent d\'une capture PNG', () => {
    render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <StatusTreemapPresentation data={FIXTURE} onSelect={vi.fn()} />
      </ChartRenderProvider>,
    )
    toucher()
    act(() => tm.onClick(noeud('Protégé')))
    expect(ouverte()).not.toBeNull()
    expect(couches()).toHaveLength(0)
  })
})
