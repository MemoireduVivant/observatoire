// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, AC6) : `SunburstTaxonomiquePresentation` au doigt et à la souris.
 *
 * Le clic d'un arc famille émet DEUX `onSelect` quand aucun ordre n'est actif (l'ordre parent, puis
 * la famille) : le bouton doit rejouer les deux, dans le même ordre.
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

let sb: any = null
vi.mock('@nivo/sunburst', () => ({
  ResponsiveSunburst: (props: any) => { sb = props; return <div data-testid="sunburst" /> },
}))

import SunburstTaxonomiquePresentation from '../SunburstTaxonomiquePresentation'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'
import { MultipliciteFiltreProvider } from '@/contexts/MultipliciteFiltreContext'
import { dimensionEstMultipleFiche } from '@/components/dashboards/presentation/translators'

const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const toucher = (pointerType = 'touch') =>
  fireEvent.pointerDown(screen.getByTestId('sunburst'), { pointerType, clientX: 10, clientY: 10 })

const ARC = { startAngle: 0, endAngle: 1, innerRadius: 40, outerRadius: 60 }
/** Ce que `@nivo/sunburst` passe à `onClick` et au tooltip : le nœud calculé (chemin territoire). */
const arc = (id: string, depth: number, value = 5) => ({ id, depth, value, color: '#4a7c59', arc: ARC, data: { id } })
const ORDRE = arc('Passeriformes|Aves|Animalia', 3)
const FAMILLE = arc('Turdidae|Passeriformes|Aves|Animalia', 4, 2)
const CLASSE = arc('Aves|Animalia', 2, 9)

const TREE = {
  id: 'root',
  children: [{ id: 'Animalia', color: '#111', children: [{ id: 'Aves', color: '#222', value: 5 }] }],
}

describe('étiquette tactile : SunburstTaxonomique (arc, territoire et fiche taxon)', () => {
  const rendre = (props: Partial<React.ComponentProps<typeof SunburstTaxonomiquePresentation>> = {}) =>
    render(<SunburstTaxonomiquePresentation data={TREE} {...props} />)
  const couches = () => (sb.layers ?? []).filter((l: unknown) => typeof l === 'function')

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); sb = null })

  it('doigt : le clic ouvre l\'étiquette, aucun filtre ; le bandeau lit ce que lit l\'infobulle', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher()
    act(() => sb.onClick(ORDRE))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe(ORDRE.id)
    // Série `backlog-noms-fr` (story 4) : l'ordre nommé en français, latin en surtitre romain ; la
    // valeur de l'étiquette reste l'id composé latin (D-N2).
    expect(ouverte()?.contenu).toMatchObject({
      label: 'Passereaux', surtitre: { texte: 'Passeriformes', italique: false }, value: 5, unit: 'observation(s)', isFiltered: false,
    })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur Passereaux')
  })

  it('AC3 : le bouton rejoue exactement le geste du clic souris (ordre ; famille avec son ordre parent)', () => {
    for (const n of [ORDRE, FAMILLE]) {
      const souris = vi.fn()
      rendre({ onSelect: souris })
      toucher('mouse')
      act(() => sb.onClick(n))
      cleanup()

      useEtiquetteTactileStore.setState({ ouverte: null })
      const doigt = vi.fn()
      rendre({ onSelect: doigt })
      toucher()
      act(() => sb.onClick(n))
      expect(doigt).not.toHaveBeenCalled()
      ouverte()!.action!.run()
      cleanup()
      useEtiquetteTactileStore.setState({ ouverte: null })

      expect(doigt.mock.calls).toEqual(souris.mock.calls)
    }
    // La famille sans ordre actif : l'ordre parent PUIS la famille, comme à la souris.
    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher()
    act(() => sb.onClick(FAMILLE))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Turdidés')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual([
      [{ dim: 'ordre', value: 'Passeriformes' }],
      [{ dim: 'famille', value: 'Turdidae' }],
    ])
  })

  it('arc inerte (ni ordre ni famille) : étiquette de lecture, sans bouton ; la souris n\'émet rien', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher()
    act(() => sb.onClick(CLASSE))
    expect(ouverte()?.lecture).toBe(true)
    expect(ouverte()?.action).toBeNull()
    toucher('mouse')
    act(() => sb.onClick(CLASSE))
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('territoire : un autre ordre posé ⇒ « Ajouter … au filtre » ; fiche (axe taxo, le clic remplace) ⇒ « Filtrer sur … »', () => {
    rendre({ onSelect: vi.fn(), activeOrdre: ['Accipitriformes'] })
    toucher()
    act(() => sb.onClick(ORDRE))
    expect(ouverte()?.action?.label).toBe('Ajouter Passereaux au filtre')
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    render(
      <MultipliciteFiltreProvider value={dimensionEstMultipleFiche}>
        <SunburstTaxonomiquePresentation data={TREE} onSelect={vi.fn()} activeOrdre={['Accipitriformes']} />
      </MultipliciteFiltreProvider>,
    )
    toucher()
    act(() => sb.onClick(ORDRE))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Passereaux')
  })

  it('famille : une autre famille posée ⇒ « Ajouter … au filtre » au territoire, « Filtrer sur … » en fiche', () => {
    rendre({ onSelect: vi.fn(), activeOrdre: 'Passeriformes', activeFamille: ['Sylviidae'] })
    toucher()
    act(() => sb.onClick(FAMILLE))
    expect(ouverte()?.action?.label).toBe('Ajouter Turdidés au filtre')
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    render(
      <MultipliciteFiltreProvider value={dimensionEstMultipleFiche}>
        <SunburstTaxonomiquePresentation data={TREE} onSelect={vi.fn()} activeOrdre="Passeriformes" activeFamille={['Sylviidae']} />
      </MultipliciteFiltreProvider>,
    )
    toucher()
    act(() => sb.onClick(FAMILLE))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Turdidés')
  })

  it('valeur déjà filtrée : aucun bouton qui bascule, `onSelect` jamais appelé', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeOrdre: ['Passeriformes'], activeFamille: ['Turdidae'] })
    toucher()
    act(() => sb.onClick(ORDRE))
    expect(ouverte()?.action).toBeNull()
    expect(ouverte()?.contenu.isFiltered).toBe(true)
    toucher()
    act(() => sb.onClick(FAMILLE))
    expect(ouverte()?.valeur).toBe(FAMILLE.id)
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('AC6, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeOrdre: 'Passeriformes' })
    toucher('mouse')
    act(() => sb.onClick(ORDRE))
    act(() => sb.onClick(FAMILLE))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('infobulle Nivo : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucher('mouse')
    const souris = render(<>{sb.tooltip(ORDRE)}</>)
    expect(souris.container.textContent).toContain('Cliquez pour filtrer par groupe taxonomique')
    souris.unmount()
    toucher()
    const doigt = render(<>{sb.tooltip(ORDRE)}</>)
    expect(doigt.container.innerHTML).toBe('')
  })

  it('re-toucher le même arc ferme ; un autre déplace ; le fond du graphique ferme', () => {
    rendre({ onSelect: vi.fn() })
    toucher()
    act(() => sb.onClick(ORDRE))
    toucher()
    act(() => sb.onClick(ORDRE))
    expect(ouverte()).toBeNull()

    toucher()
    act(() => sb.onClick(ORDRE))
    toucher()
    act(() => sb.onClick(FAMILLE))
    expect(ouverte()?.valeur).toBe(FAMILLE.id)

    toucher()
    fireEvent.click(screen.getByTestId('sunburst'))
    expect(ouverte()).toBeNull()
  })

  it('halo : le tracé de l\'arc étiqueté, au tableau de bord seulement, retiré à la fermeture', () => {
    rendre({ onSelect: vi.fn() })
    expect(couches()).toHaveLength(0)
    toucher()
    act(() => sb.onClick(ORDRE))
    expect(couches()).toHaveLength(1)
    const arcGenerator = vi.fn(() => 'M0,0L1,1Z')
    const { container } = render(
      <svg>{React.createElement(couches()[0], { nodes: [CLASSE, ORDRE, FAMILLE], arcGenerator, centerX: 100, centerY: 80, radius: 70 })}</svg>,
    )
    expect(arcGenerator).toHaveBeenCalledWith(ORDRE.arc)
    const g = container.querySelector('[data-halo-etiquette]')!
    expect(g).not.toBeNull()
    expect(g.getAttribute('pointer-events')).toBe('none')
    const paths = g.querySelectorAll('path')
    expect(paths).toHaveLength(2)
    expect(paths[0].getAttribute('d')).toBe('M0,0L1,1Z')
    // Même repère que les arcs : le centre du sunburst.
    expect(paths[0].getAttribute('transform')).toBe('translate(100,80)')
    expect(paths[0].getAttribute('fill')).toBe('none')

    toucher()
    act(() => sb.onClick(ORDRE))
    expect(couches()).toHaveLength(0)
  })

  it('halo absent d\'une capture PNG', () => {
    render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <SunburstTaxonomiquePresentation data={TREE} onSelect={vi.fn()} />
      </ChartRenderProvider>,
    )
    toucher()
    act(() => sb.onClick(ORDRE))
    expect(ouverte()).not.toBeNull()
    expect(couches()).toHaveLength(0)
  })
})
