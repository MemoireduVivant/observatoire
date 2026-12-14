// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, AC6) : le swarmplot des espèces, au doigt et à la souris.
 *
 * Même méthode que le lot (`etiquetteTactile.lot.test.tsx`) : le `pointerdown` est simulé sur la
 * racine, puis le `onClick` Nivo capturé est appelé comme Nivo le fait.
 *
 * Particularité : le point est une ESPÈCE, le filtre est son GROUPE. L'étiquette s'identifie par
 * l'espèce touchée (re-toucher ce point ferme, toucher une voisine du même groupe déplace), son
 * bouton filtre par le groupe, comme le clic souris.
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

// Le swarm loge son infobulle dans `circleComponent` (showTooltipFromEvent) : on la capture.
let infobulle: React.ReactElement | null = null
vi.mock('@nivo/tooltip', () => ({
  useTooltip: () => ({
    showTooltipFromEvent: (el: React.ReactElement) => { infobulle = el },
    hideTooltip: vi.fn(),
  }),
}))

let essaim: any = null
vi.mock('@nivo/swarmplot', () => ({
  ResponsiveSwarmPlot: (props: any) => { essaim = props; return <div data-testid="swarmplot" /> },
}))

import SwarmplotEspecesPresentation from '../SwarmplotEspecesPresentation'
import type { SwarmEspeceDatum } from '../SwarmplotEspecesPresentation'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'
import { MultipliciteFiltreProvider } from '@/contexts/MultipliciteFiltreContext'
import { dimensionEstMultipleFiche } from '@/components/dashboards/presentation/translators'

const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const toucher = (pointerType = 'touch') =>
  fireEvent.pointerDown(screen.getByTestId('swarmplot'), { pointerType, clientX: 10, clientY: 10 })

const DATA: SwarmEspeceDatum[] = [
  { id: '1', groupe: 'Oiseaux', nbObs: 30, nomValide: 'Turdus merula', nomVern: 'Merle noir' },
  { id: '4', groupe: 'Oiseaux', nbObs: 12, nomValide: 'Erithacus rubecula', nomVern: 'Rougegorge familier' },
  { id: '2', groupe: 'Insectes', nbObs: 20, nomValide: 'Carabus auratus', nomVern: '' },
]

/** Le nœud calculé que `@nivo/swarmplot` passe à `onClick` (et le cercle à l'infobulle). */
const noeud = (d: SwarmEspeceDatum) => ({ id: d.id, group: d.groupe, data: d, color: '#111' })

const BASE = { data: DATA, colorKey: 'group2', groupFieldLabel: 'groupe', selectDim: 'group2' as const }
const rendre = (props: Partial<React.ComponentProps<typeof SwarmplotEspecesPresentation>> = {}) =>
  render(<SwarmplotEspecesPresentation {...BASE} {...props} />)

/** L'infobulle que le cercle montre au survol du point `d`. */
function infobulleDe(d: SwarmEspeceDatum) {
  const Cercle = essaim.circleComponent
  const style = { x: 0, y: 0, radius: 5, color: '#111', borderColor: '#000', borderWidth: 1, opacity: 1 }
  const { container, unmount } = render(<svg><Cercle node={noeud(d)} style={style} /></svg>)
  fireEvent.mouseEnter(container.querySelector('circle')!)
  unmount()
  return render(<>{infobulle}</>)
}

const couches = () => (essaim.layers ?? []).filter((l: unknown) => typeof l === 'function')

describe('étiquette tactile : SwarmplotEspeces (bulle d\'espèce, territoire et fiche taxon)', () => {
  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); essaim = null; infobulle = null })

  it('doigt : le clic ouvre l\'étiquette de l\'espèce, aucun filtre ; le bouton filtre son groupe', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher()
    act(() => essaim.onClick(noeud(DATA[0])))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe('1')
    // Série `backlog-noms-fr` (story 4, D-N1, D-N10) : le nom français de l'espèce en titre, son
    // latin en surtitre italique ; plus de ligne « Nom vernaculaire » (la liste TaxRef brute).
    expect(ouverte()?.contenu).toMatchObject({
      color: '#111',
      label: 'Merle noir',
      surtitre: { texte: 'Turdus merula', italique: true },
      labelItalique: false,
      value: 30,
      unit: 'observations',
    })
    expect(ouverte()?.contenu).not.toHaveProperty('context')
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur Oiseaux')
  })

  it('AC3 : le bouton rejoue exactement le geste du clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucher('mouse')
    act(() => essaim.onClick(noeud(DATA[0])))
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher()
    act(() => essaim.onClick(noeud(DATA[0])))
    ouverte()!.action!.run()

    expect(doigt).toHaveBeenCalledTimes(1)
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'group2', value: 'Oiseaux' })
  })

  it('AC6, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher('mouse')
    act(() => essaim.onClick(noeud(DATA[0])))
    act(() => essaim.onClick(noeud(DATA[2])))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(onSelect).toHaveBeenLastCalledWith({ dim: 'group2', value: 'Insectes' })
    expect(ouverte()).toBeNull()
  })

  it('infobulle : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucher('mouse')
    const souris = infobulleDe(DATA[0])
    expect(souris.container.textContent).toContain('Cliquez pour filtrer par groupe')
    souris.unmount()
    toucher()
    const doigt = infobulleDe(DATA[0])
    expect(doigt.container.innerHTML).toBe('')
  })

  describe('noms français (backlog-noms-fr-4)', () => {
    const CITRON: SwarmEspeceDatum = {
      id: '54383', groupe: 'Lepidoptera', nbObs: 8, nomValide: 'Gonepteryx rhamni',
      nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)',
    }

    it('infobulle : « Citron » en titre (jamais la liste brute), « Gonepteryx rhamni » en surtitre italique', () => {
      rendre({ data: [CITRON], onSelect: vi.fn() })
      toucher('mouse')
      const tip = infobulleDe(CITRON)
      expect(tip.container.textContent).toContain('Citron')
      expect(tip.container.textContent).not.toContain('Limon')
      expect(tip.container.textContent).not.toContain('Nom vernaculaire')
      const surtitre = tip.getByTestId('chart-tooltip-surtitre')
      expect(surtitre.textContent).toBe('Gonepteryx rhamni')
      expect(surtitre.className).toContain('italic')
    })

    it('espèce sans nom français : le latin seul, une fois, en italique', () => {
      rendre({ onSelect: vi.fn() })
      toucher()
      act(() => essaim.onClick(noeud(DATA[2])))
      expect(ouverte()?.contenu).toMatchObject({ label: 'Carabus auratus', labelItalique: true })
      expect(ouverte()?.contenu).not.toHaveProperty('surtitre')
    })

    it('axe : la colonne nommée en français (« Papillons ») ; au terminal, l\'espèce par son nom ; le geste reste latin', () => {
      const terminal: SwarmEspeceDatum = { ...CITRON, groupe: 'Gonepteryx rhamni' }
      const onSelect = vi.fn()
      rendre({ data: [CITRON, DATA[0]], onSelect })
      expect(essaim.axisBottom.format('Lepidoptera')).toBe('Papillons')
      expect(essaim.axisBottom.format('Oiseaux')).toBe('Oiseaux')
      toucher()
      act(() => essaim.onClick(noeud(CITRON)))
      expect(ouverte()?.action?.label).toBe('Filtrer sur Papillons')
      ouverte()!.action!.run()
      expect(onSelect).toHaveBeenCalledWith({ dim: 'group2', value: 'Lepidoptera' })
      cleanup()
      rendre({ data: [terminal] })
      expect(essaim.axisBottom.format('Gonepteryx rhamni')).toBe('Citron')
    })
  })

  it('re-toucher la même espèce ferme ; une voisine du même groupe déplace ; le fond ferme', () => {
    rendre({ onSelect: vi.fn() })
    toucher()
    act(() => essaim.onClick(noeud(DATA[0])))
    toucher()
    act(() => essaim.onClick(noeud(DATA[0])))
    expect(ouverte()).toBeNull()

    toucher()
    act(() => essaim.onClick(noeud(DATA[0])))
    toucher()
    act(() => essaim.onClick(noeud(DATA[1])))
    expect(ouverte()?.valeur).toBe('4')
    expect(ouverte()?.contenu.label).toBe('Rougegorge familier')
    expect(ouverte()?.action?.label).toBe('Filtrer sur Oiseaux')

    toucher()
    fireEvent.click(screen.getByTestId('swarmplot'))
    expect(ouverte()).toBeNull()
  })

  it('groupe déjà filtré : aucun bouton qui bascule, `onSelect` jamais appelé', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeGroupe: ['Oiseaux'] })
    toucher()
    act(() => essaim.onClick(noeud(DATA[0])))
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('niveau famille : « Ajouter … au filtre » au territoire, « Filtrer sur … » en fiche (l\'axe remplace)', () => {
    rendre({ onSelect: vi.fn(), selectDim: 'famille', activeGroupe: ['Insectes'] })
    toucher()
    act(() => essaim.onClick(noeud(DATA[0])))
    expect(ouverte()?.action?.label).toBe('Ajouter Oiseaux au filtre')
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    render(
      <MultipliciteFiltreProvider value={dimensionEstMultipleFiche}>
        <SwarmplotEspecesPresentation {...BASE} selectDim="famille" onSelect={vi.fn()} activeGroupe="Insectes" />
      </MultipliciteFiltreProvider>,
    )
    toucher()
    act(() => essaim.onClick(noeud(DATA[0])))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Oiseaux')
  })

  it('sans `onSelect` : aucun geste, aucune étiquette', () => {
    rendre()
    expect(essaim.onClick).toBeUndefined()
  })

  it('halo : un anneau autour de l\'espèce étiquetée, au tableau de bord seulement, retiré à la fermeture', () => {
    rendre({ onSelect: vi.fn() })
    expect(couches()).toHaveLength(0)
    toucher()
    act(() => essaim.onClick(noeud(DATA[1])))
    expect(couches()).toHaveLength(1)
    const nodes = [
      { id: '1', x: 50, y: 60, size: 20, data: DATA[0] },
      { id: '4', x: 70, y: 90, size: 12, data: DATA[1] },
    ]
    const { container } = render(<svg>{couches()[0]({ nodes })}</svg>)
    const g = container.querySelector('[data-halo-etiquette]')!
    expect(g.getAttribute('pointer-events')).toBe('none')
    const cercles = g.querySelectorAll('circle')
    expect(cercles).toHaveLength(2)
    expect(cercles[0].getAttribute('cx')).toBe('70')
    expect(cercles[0].getAttribute('cy')).toBe('90')
    expect(cercles[0].getAttribute('fill')).toBe('none')

    toucher()
    act(() => essaim.onClick(noeud(DATA[1])))
    expect(couches()).toHaveLength(0)
  })

  it('halo absent d\'une capture PNG', () => {
    render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <SwarmplotEspecesPresentation {...BASE} onSelect={vi.fn()} />
      </ChartRenderProvider>,
    )
    toucher()
    act(() => essaim.onClick(noeud(DATA[0])))
    expect(ouverte()).not.toBeNull()
    expect(couches()).toHaveLength(0)
  })
})
