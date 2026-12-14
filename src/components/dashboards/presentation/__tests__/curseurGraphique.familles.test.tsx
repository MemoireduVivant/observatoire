// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-cliquables-4 (AC6) : le curseur de la racine, famille par famille, après un survol
 * simulé d'un datum cliquable puis inerte.
 *
 * Nivo est mocké (props capturées, comme les autres tests de `presentation/`) : le survol appelle le
 * handler capturé avec un événement dont la cible vit DANS la racine, comme Nivo le relaie. Le
 * curseur peint (mesh et cellules de HeatMap neutralisés en CSS) est prouvé par
 * `e2e/curseur-graphiques-cliquables-4.spec.ts`, jsdom n'appliquant aucune feuille de style.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { SELECTEUR_RACINE_ETIQUETTE } from '@/lib/responsive/etiquetteTactile'
import { CURSOR_CLICKABLE, CURSOR_INERT } from '@/components/dashboards/representations/gestureAffordance'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111', '#222', '#333'] }))
vi.mock('@/hooks/useStableColors', () => ({
  useStableColors: (items: string[]) => items.map((_, i) => ['#111', '#222', '#333'][i] ?? '#999'),
}))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))
vi.mock('@nivo/tooltip', () => ({ useTooltip: () => ({ showTooltipFromEvent: vi.fn(), hideTooltip: vi.fn() }) }))

// Props Nivo capturées par graphique, comme les autres tests de `presentation/` (`vi.mock` est hissé).
const { capture, graphe } = vi.hoisted(() => {
  const capture: Record<string, Record<string, any>> = {}
  const graphe = (cle: string) =>
    function GrapheMocke(props: Record<string, any>) {
      capture[cle] = props
      return React.createElement('div', { 'data-testid': cle })
    }
  return { capture, graphe }
})

vi.mock('@nivo/bar', () => ({ ResponsiveBar: graphe('bar') }))
vi.mock('@nivo/pie', () => ({ ResponsivePie: graphe('pie') }))
vi.mock('@nivo/line', () => ({ ResponsiveLine: graphe('line'), isPoint: () => true }))
vi.mock('@nivo/heatmap', () => ({ ResponsiveHeatMap: graphe('heatmap') }))
vi.mock('@nivo/swarmplot', () => ({ ResponsiveSwarmPlot: graphe('swarm') }))
vi.mock('@nivo/sankey', () => ({
  ResponsiveSankey: () => (
    <svg data-testid="sankey">
      <rect data-testid="sankey-fond" />
      <g>
        <path data-testid="sankey-lien" />
        <rect data-testid="sankey-noeud" />
        <text data-testid="sankey-libelle">Oiseaux</text>
      </g>
    </svg>
  ),
}))

import TopEspecesBarPresentation from '../TopEspecesBarPresentation'
import PieGroupesPresentation from '../PieGroupesPresentation'
import PhenoLinePresentation from '../PhenoLinePresentation'
import HeatmapMoisGroupePresentation from '../HeatmapMoisGroupePresentation'
import SwarmplotEspecesPresentation from '../SwarmplotEspecesPresentation'
import SankeyPresentation from '../SankeyPresentation'

/** La forme survolée : l'élément que rend le mock, à l'intérieur de la racine de la présentation. */
const forme = (cle: string) => screen.getByTestId(cle)
const racine = (cle: string) => forme(cle).closest<HTMLElement>(SELECTEUR_RACINE_ETIQUETTE)!
const evt = (cle: string) => ({ currentTarget: forme(cle), target: forme(cle) })
const survoler = (cle: string, prop: string, datum: unknown) => act(() => capture[cle][prop](datum, evt(cle)))

beforeEach(() => { for (const k of Object.keys(capture)) delete capture[k] })

describe('curseur des graphiques, par famille (backlog-cliquables-4, AC6)', () => {
  it('barre : main sur une espèce connue, flèche sur une barre inconnue, rien de promis sans onSelect', () => {
    const bars = [{ cdRef: '111', nomVern: 'Merle noir', nomValide: 'Turdus merula', groupe: 'Oiseaux', nbObs: 9 }]
    const { unmount } = render(<TopEspecesBarPresentation bars={bars} onSelect={vi.fn()} />)
    expect(racine('bar')).not.toBeNull()
    survoler('bar', 'onMouseEnter', { data: { cdRef: '111' } })
    expect(racine('bar').style.cursor).toBe(CURSOR_CLICKABLE)
    survoler('bar', 'onMouseEnter', { data: { cdRef: '999' } })
    expect(racine('bar').style.cursor).toBe(CURSOR_INERT)
    survoler('bar', 'onMouseLeave', { data: { cdRef: '999' } })
    expect(racine('bar').style.cursor).toBe('')
    unmount()

    render(<TopEspecesBarPresentation bars={bars} />)
    survoler('bar', 'onMouseEnter', { data: { cdRef: '111' } })
    expect(racine('bar').style.cursor).toBe(CURSOR_INERT)
  })

  it('part : main sur un groupe, flèche sur la part « Autres »', () => {
    const data = [{ id: 'Oiseaux', value: 60 }, { id: 'Insectes', value: 39 }, { id: 'Vers', value: 1 }]
    render(<PieGroupesPresentation data={data} colorKey="group2" levelLabel="groupe" selectDim="group2" onSelect={vi.fn()} />)
    survoler('pie', 'onMouseEnter', { id: 'Oiseaux', label: 'Oiseaux', value: 60, color: '#111' })
    expect(racine('pie').style.cursor).toBe(CURSOR_CLICKABLE)
    survoler('pie', 'onMouseEnter', { id: 'Autres', label: 'Autres', value: 1, color: '#aaa' })
    expect(racine('pie').style.cursor).toBe(CURSOR_INERT)
  })

  it('ligne à mesh : main au point suivant, que le mesh annonce par onMouseMove seul', () => {
    const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']
    const serie = [{ id: 'Observations', data: MOIS.map((x, i) => ({ x, y: i + 1 })) }]
    const point = (x: string) => ({ data: { x, xFormatted: x, y: 3 } })
    render(<PhenoLinePresentation data={serie} onSelect={vi.fn()} />)
    survoler('line', 'onMouseEnter', point('Mars'))
    expect(racine('line').style.cursor).toBe(CURSOR_CLICKABLE)
    // Le mesh passe à Avril : sortie de Mars, puis seulement le mouvement d'Avril.
    survoler('line', 'onMouseLeave', point('Mars'))
    expect(racine('line').style.cursor).toBe('')
    survoler('line', 'onMouseMove', point('Avril'))
    expect(racine('line').style.cursor).toBe(CURSOR_CLICKABLE)
    // Un point hors des mois connus : le clic ne fait rien, la flèche.
    survoler('line', 'onMouseMove', point('Treizième'))
    expect(racine('line').style.cursor).toBe(CURSOR_INERT)
  })

  it('HeatMap : flèche sans descente, main avec descente', () => {
    const rows = [{ id: 'Oiseaux', data: [{ x: 'Mars', y: 1.9, rawY: 6 }] }]
    const cellule = { serieId: 'Oiseaux', color: '#111', data: rows[0].data[0] }
    const { unmount } = render(<HeatmapMoisGroupePresentation rows={rows} onSelect={vi.fn()} drillDim="famille" canDrillDown={false} />)
    survoler('heatmap', 'onMouseEnter', cellule)
    expect(racine('heatmap').style.cursor).toBe(CURSOR_INERT)
    unmount()

    render(<HeatmapMoisGroupePresentation rows={rows} onSelect={vi.fn()} drillDim="groupe" canDrillDown />)
    survoler('heatmap', 'onMouseEnter', cellule)
    expect(racine('heatmap').style.cursor).toBe(CURSOR_CLICKABLE)
  })

  it('nœud maison (cercle du swarm) : il pose son curseur lui-même, main si filtrable', () => {
    const data = [{ id: '1', groupe: 'Oiseaux', nbObs: 30, nomValide: 'Turdus merula', nomVern: 'Merle noir' }]
    const props = { data, colorKey: 'group2', groupFieldLabel: 'groupe', selectDim: 'group2' as const }
    const style = { x: 0, y: 0, radius: 5, color: '#111', borderColor: '#000', borderWidth: 1, opacity: 1 }
    const cercle = () => {
      const Cercle = capture.swarm.circleComponent
      return render(<svg><Cercle node={{ data: data[0], color: '#111' }} style={style} /></svg>).container.querySelector('circle')!
    }
    const { unmount } = render(<SwarmplotEspecesPresentation {...props} onSelect={vi.fn()} />)
    expect(cercle().style.cursor).toBe(CURSOR_CLICKABLE)
    unmount()
    render(<SwarmplotEspecesPresentation {...props} />)
    expect(cercle().style.cursor).toBe(CURSOR_INERT)
  })

  it('Sankey (ligne de repli, délégation) : main sur un nœud ou un lien, flèche sur le fond et un libellé', () => {
    const nodes = [{ id: 'Oiseaux' }, { id: 'VU' }]
    const links = [{ source: 'Oiseaux', target: 'VU', value: 2 }]
    render(<SankeyPresentation nodes={nodes} links={links} onSelect={vi.fn()} />)
    const r = racine('sankey')
    fireEvent.mouseOver(forme('sankey-noeud'))
    expect(r.style.cursor).toBe(CURSOR_CLICKABLE)
    fireEvent.mouseOver(forme('sankey-libelle'))
    expect(r.style.cursor).toBe(CURSOR_INERT)
    fireEvent.mouseOver(forme('sankey-lien'))
    expect(r.style.cursor).toBe(CURSOR_CLICKABLE)
    fireEvent.mouseOver(forme('sankey-fond'))
    expect(r.style.cursor).toBe(CURSOR_INERT)
    fireEvent.mouseLeave(r)
    expect(r.style.cursor).toBe('')
  })
})
