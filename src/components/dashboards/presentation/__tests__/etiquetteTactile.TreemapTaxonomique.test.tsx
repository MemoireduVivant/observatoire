// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, AC6) : `TreemapTaxonomiquePresentation` au doigt et à la souris.
 *
 * Le geste est STRUCTUREL (`onNodeSelect({ level, id })`) : le conteneur en fait un filtre ET un
 * zoom (drill-stack du territoire). Prouver que le bouton appelle `onNodeSelect` avec les arguments
 * exacts du clic souris prouve donc le même filtre et le même zoom, dans les deux mondes.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))

let tm: any = null
vi.mock('@nivo/treemap', () => ({
  ResponsiveTreeMap: (props: any) => { tm = props; return <div data-testid="treemap" /> },
}))

import TreemapTaxonomiquePresentation from '../TreemapTaxonomiquePresentation'
import type { TaxoLevel } from '../TreemapTaxonomiquePresentation'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'

const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const toucher = (pointerType = 'touch') =>
  fireEvent.pointerDown(screen.getByTestId('treemap'), { pointerType, clientX: 10, clientY: 10 })

/** Ce que `@nivo/treemap` passe à `onClick` et au tooltip : le nœud calculé (`path` unique). */
const noeud = (id: string, level: TaxoLevel, path: string, value = 7) => ({
  id, path, value, color: '#2d5016', x: 10, y: 20, width: 40, height: 30, data: { _level: level },
})
const AVES = noeud('Aves', 'classe', 'Toutes les observations.Animalia.Aves')
const TURDIDAE = noeud('Turdidae|Passeriformes|Aves|Animalia', 'famille', 'Toutes.Turdidae|Passeriformes|Aves|Animalia', 3)
const RACINE = noeud('Toutes les observations', 'root', 'Toutes les observations', 10)

const TREE = {
  id: 'Toutes les observations',
  _level: 'root' as const,
  children: [
    { id: 'Animalia', _level: 'regne' as const, children: [
      { id: 'Aves', _level: 'classe' as const, value: 7 },
    ] },
  ],
}

describe('étiquette tactile : TreemapTaxonomique (rectangle de treemap, filtrer et zoomer)', () => {
  const rendre = (props: Partial<React.ComponentProps<typeof TreemapTaxonomiquePresentation>> = {}) =>
    render(<TreemapTaxonomiquePresentation data={TREE} {...props} />)
  const couches = () => (tm.layers ?? []).filter((l: unknown) => typeof l === 'function')

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); tm = null })

  it('doigt : le clic ouvre l\'étiquette, ni filtre ni zoom ; le bandeau lit ce que lit l\'infobulle', () => {
    const onNodeSelect = vi.fn()
    rendre({ onNodeSelect })
    toucher()
    act(() => tm.onClick(AVES))
    expect(onNodeSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe(AVES.path)
    // Série `backlog-noms-fr` (story 4) : « Oiseaux » en titre, « Aves » en surtitre romain ; la
    // valeur de l'étiquette reste le chemin latin (D-N2).
    expect(ouverte()?.contenu).toMatchObject({
      label: 'Oiseaux', surtitre: { texte: 'Aves', italique: false }, value: 7, unit: 'observations',
    })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    // Le bouton dit ce qu'il fera, comme l'invite du survol (« filtrer et zoomer »).
    expect(ouverte()?.action?.label).toBe('Filtrer et zoomer sur Oiseaux')
  })

  it('feuille famille (id composé de la fiche) : « Filtrer sur » le nom de tête', () => {
    rendre({ onNodeSelect: vi.fn() })
    toucher()
    act(() => tm.onClick(TURDIDAE))
    expect(ouverte()?.contenu).toMatchObject({ label: 'Turdidés', surtitre: { texte: 'Turdidae', italique: false }, value: 3 })
    expect(ouverte()?.action?.label).toBe('Filtrer sur Turdidés')
  })

  it('AC3 : le bouton rejoue exactement le geste structurel du clic souris (filtre et zoom)', () => {
    for (const n of [AVES, TURDIDAE]) {
      const souris = vi.fn()
      rendre({ onNodeSelect: souris })
      toucher('mouse')
      act(() => tm.onClick(n))
      cleanup()

      useEtiquetteTactileStore.setState({ ouverte: null })
      const doigt = vi.fn()
      rendre({ onNodeSelect: doigt })
      toucher()
      act(() => tm.onClick(n))
      ouverte()!.action!.run()
      cleanup()
      useEtiquetteTactileStore.setState({ ouverte: null })

      expect(doigt).toHaveBeenCalledTimes(1)
      expect(doigt.mock.calls).toEqual(souris.mock.calls)
      expect(doigt).toHaveBeenCalledWith({ level: n.data._level, id: n.id })
    }
  })

  it('racine (aucune invite au survol) : étiquette de lecture, sans bouton ; la souris garde son geste', () => {
    const onNodeSelect = vi.fn()
    rendre({ onNodeSelect })
    toucher()
    act(() => tm.onClick(RACINE))
    expect(onNodeSelect).not.toHaveBeenCalled()
    expect(ouverte()?.lecture).toBe(true)
    expect(ouverte()?.action).toBeNull()

    toucher('mouse')
    act(() => tm.onClick(RACINE))
    expect(onNodeSelect).toHaveBeenCalledWith({ level: 'root', id: 'Toutes les observations' })
  })

  it('AC6, souris : geste direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onNodeSelect = vi.fn()
    rendre({ onNodeSelect })
    toucher('mouse')
    act(() => tm.onClick(AVES))
    act(() => tm.onClick(TURDIDAE))
    expect(onNodeSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('infobulle Nivo : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    rendre({ onNodeSelect: vi.fn() })
    toucher('mouse')
    const souris = render(<>{tm.tooltip({ node: AVES })}</>)
    expect(souris.container.textContent).toContain('Cliquez pour filtrer et zoomer')
    souris.unmount()
    toucher()
    const doigt = render(<>{tm.tooltip({ node: AVES })}</>)
    expect(doigt.container.innerHTML).toBe('')
  })

  it('re-toucher le même rectangle ferme ; un autre déplace ; le fond du graphique ferme', () => {
    rendre({ onNodeSelect: vi.fn() })
    toucher()
    act(() => tm.onClick(AVES))
    toucher()
    act(() => tm.onClick(AVES))
    expect(ouverte()).toBeNull()

    toucher()
    act(() => tm.onClick(AVES))
    toucher()
    act(() => tm.onClick(TURDIDAE))
    expect(ouverte()?.valeur).toBe(TURDIDAE.path)

    toucher()
    fireEvent.click(screen.getByTestId('treemap'))
    expect(ouverte()).toBeNull()
  })

  it('sans `onNodeSelect` : aucun geste, aucune étiquette', () => {
    rendre()
    expect(tm.onClick).toBeUndefined()
  })

  it('halo : autour du rectangle étiqueté, au tableau de bord seulement, retiré à la fermeture', () => {
    rendre({ onNodeSelect: vi.fn() })
    expect(couches()).toHaveLength(0)
    toucher()
    act(() => tm.onClick(AVES))
    expect(couches()).toHaveLength(1)
    // Un homonyme ailleurs dans l'arbre (« Inconnu » à plusieurs rangs) : le halo suit le chemin.
    const nodes = [
      { ...RACINE, x: 0, y: 0, width: 200, height: 100 },
      { ...noeud('Aves', 'classe', 'Toutes les observations.Autre.Aves'), x: 120 },
      AVES,
    ]
    const { container } = render(<svg>{React.createElement(couches()[0], { nodes })}</svg>)
    const g = container.querySelector('[data-halo-etiquette]')!
    expect(g).not.toBeNull()
    expect(g.getAttribute('pointer-events')).toBe('none')
    const rects = g.querySelectorAll('rect')
    expect(rects).toHaveLength(2)
    expect(Number(rects[0].getAttribute('x'))).toBeLessThan(10)
    expect(Number(rects[0].getAttribute('width'))).toBeGreaterThan(40)
    expect(rects[0].getAttribute('fill')).toBe('none')

    toucher()
    act(() => tm.onClick(AVES))
    expect(couches()).toHaveLength(0)
  })

  it('halo absent d\'une capture PNG', () => {
    render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <TreemapTaxonomiquePresentation data={TREE} onNodeSelect={vi.fn()} />
      </ChartRenderProvider>,
    )
    toucher()
    act(() => tm.onClick(AVES))
    expect(ouverte()).not.toBeNull()
    expect(couches()).toHaveLength(0)
  })
})
