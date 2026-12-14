// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-10 (T5, AC1 à AC5, AC8, AC11, AC12, AC13) : les deux présentations du
 * pilote, au doigt et à la souris.
 *
 * Le geste réel (ordre `pointerdown` → `click` dans un vrai moteur) est prouvé par l'E2E ; ici, le
 * `pointerdown` est simulé sur la racine (jsdom 27 transmet bien `pointerType`, vérifié en T0) puis
 * le `onClick` Nivo capturé est appelé, comme Nivo le fait.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111', '#222', '#333'] }))
vi.mock('@/hooks/useStableColors', () => ({
  useStableColors: (items: string[]) => items.map((_, i) => ['#111', '#222', '#333'][i] ?? '#999'),
}))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

let bulles: any = null
vi.mock('@nivo/circle-packing', () => ({
  ResponsiveCirclePacking: (props: any) => { bulles = props; return <div data-testid="circle-packing" /> },
}))
let ligne: any = null
vi.mock('@nivo/line', () => ({
  ResponsiveLine: (props: any) => { ligne = props; return <div data-testid="line" /> },
  isPoint: () => true,
}))

import GroupBubblePresentation from '../GroupBubblePresentation'
import PhenoLinePresentation from '../PhenoLinePresentation'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { ATTR_HOTE_CALQUE } from '@/components/visu/fermetureCalque'
import { ATTR_ENTONNOIR_STAT, EVT_OUVRIR_FILTRES_STAT } from '@/components/visu/entonnoirDeLaStat'

const BULLES = [{ id: 'Oiseaux', value: 30 }, { id: 'Insectes', value: 20 }]
const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']
const SERIE = [{ id: 'Observations', data: MOIS.map((x, i) => ({ x, y: i + 1 })) }]

const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const toucher = (testId: string, pointerType = 'touch') =>
  fireEvent.pointerDown(screen.getByTestId(testId), { pointerType, clientX: 10, clientY: 10 })
const noeud = (id: string) => ({ id, value: id === 'Oiseaux' ? 30 : 20, color: '#222', depth: 1 })
const point = (mois: string) => ({ data: { x: mois, xFormatted: mois, y: 7 } })

function bulle(props: Partial<React.ComponentProps<typeof GroupBubblePresentation>> = {}) {
  return (
    <GroupBubblePresentation
      bubbles={BULLES}
      colorKey="groupe"
      levelLabel="groupe"
      selectDim="groupe"
      {...props}
    />
  )
}

describe('étiquette tactile : bulles (monde territoire)', () => {
  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); bulles = null })

  it('AC1, doigt : le clic ouvre l\'étiquette, aucun filtre', () => {
    const onSelect = vi.fn()
    render(bulle({ onSelect }))
    toucher('circle-packing')
    act(() => bulles.onClick(noeud('Insectes')))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe('Insectes')
    expect(ouverte()?.contenu).toMatchObject({ label: 'Insectes', value: 20, color: '#222', unit: 'observation(s)' })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
  })

  it('AC2 : le bouton rejoue exactement le geste du clic souris', () => {
    const onSelect = vi.fn()
    render(bulle({ onSelect }))
    toucher('circle-packing')
    act(() => bulles.onClick(noeud('Insectes')))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Insectes')
    ouverte()!.action!.run()
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith({ dim: 'groupe', value: 'Insectes' })
  })

  it('AC3, dimension scalaire avec une autre valeur posée : « Filtrer sur » (remplace)', () => {
    render(bulle({ onSelect: vi.fn(), activeGroupe: 'Oiseaux' }))
    toucher('circle-packing')
    act(() => bulles.onClick(noeud('Insectes')))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Insectes')
  })

  it('AC12, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    render(bulle({ onSelect }))
    toucher('circle-packing', 'mouse')
    act(() => bulles.onClick(noeud('Insectes')))
    expect(onSelect).toHaveBeenCalledTimes(1)
    act(() => bulles.onClick(noeud('Oiseaux')))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('AC11 / D6, infobulle Nivo : rien au doigt, `ChartTooltipContent` et son pied à la souris', () => {
    render(bulle({ onSelect: vi.fn() }))
    toucher('circle-packing', 'mouse')
    const souris = render(bulles.tooltip({ id: 'Oiseaux', value: 30, color: '#111' }))
    expect(souris.container.textContent).toContain('Cliquez pour filtrer par groupe')
    souris.unmount()
    toucher('circle-packing')
    const doigt = render(bulles.tooltip({ id: 'Oiseaux', value: 30, color: '#111' }))
    expect(doigt.container.innerHTML).toBe('')
  })

  it('AC5 : re-toucher la même bulle ferme ; une autre déplace ; le fond du graphique ferme', () => {
    render(bulle({ onSelect: vi.fn() }))
    toucher('circle-packing')
    act(() => bulles.onClick(noeud('Insectes')))
    toucher('circle-packing')
    act(() => bulles.onClick(noeud('Insectes')))
    expect(ouverte()).toBeNull()

    toucher('circle-packing')
    act(() => bulles.onClick(noeud('Insectes')))
    toucher('circle-packing')
    act(() => bulles.onClick(noeud('Oiseaux')))
    expect(ouverte()?.valeur).toBe('Oiseaux')

    // Toucher le fond : aucun `onClick` d'élément, le clic remonte jusqu'à la racine.
    toucher('circle-packing')
    fireEvent.click(screen.getByTestId('circle-packing'))
    expect(ouverte()).toBeNull()
  })

  it('AC8 / D8 : halo sur la bulle étiquetée, retiré à la fermeture', () => {
    render(bulle({ onSelect: vi.fn() }))
    expect(bulles.layers).toEqual(['circles', 'labels'])
    toucher('circle-packing')
    act(() => bulles.onClick(noeud('Insectes')))
    expect(bulles.layers).toHaveLength(3)
    const Halo = bulles.layers[2]
    const nodes = [
      { id: 'root', depth: 0, x: 0, y: 0, radius: 100 },
      { id: 'Insectes', depth: 1, x: 40, y: 50, radius: 20 },
    ]
    const { container } = render(<svg><Halo nodes={nodes} /></svg>)
    const cercles = container.querySelectorAll('[data-halo-etiquette] circle')
    expect(cercles).toHaveLength(2)
    expect(cercles[1].getAttribute('r')).toBe('25')
    act(() => useEtiquetteTactileStore.getState().fermer())
    expect(bulles.layers).toEqual(['circles', 'labels'])
  })

  it('démontage : l\'étiquette du graphique se ferme', () => {
    const { unmount } = render(bulle({ onSelect: vi.fn() }))
    toucher('circle-packing')
    act(() => bulles.onClick(noeud('Insectes')))
    unmount()
    expect(ouverte()).toBeNull()
  })
})

describe('étiquette tactile : phénologie (monde des fiches)', () => {
  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); ligne = null })

  it('AC1 / AC2, doigt : étiquette « Filtrer sur Mars », le bouton émet {mois, 3}', () => {
    const onSelect = vi.fn()
    render(<PhenoLinePresentation data={SERIE} onSelect={onSelect} />)
    toucher('line')
    act(() => ligne.onClick(point('Mars')))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.action?.label).toBe('Filtrer sur Mars')
    expect(ouverte()?.contenu).toMatchObject({ label: 'Mars', value: 7, color: '#222', unit: 'observations' })
    ouverte()!.action!.run()
    expect(onSelect).toHaveBeenCalledWith({ dim: 'mois', value: 3 })
  })

  it('AC3, Mai filtré, toucher Mars : « Ajouter Mars au filtre »', () => {
    render(<PhenoLinePresentation data={SERIE} onSelect={vi.fn()} activeSelection={{ dim: 'mois', value: 5 }} />)
    toucher('line')
    act(() => ligne.onClick(point('Mars')))
    expect(ouverte()?.action?.label).toBe('Ajouter Mars au filtre')
  })

  it('AC4, Mai déjà filtré : aucun bouton qui bascule, onSelect jamais appelé, mention seule hors stat', () => {
    const onSelect = vi.fn()
    render(<PhenoLinePresentation data={SERIE} onSelect={onSelect} activeSelection={{ dim: 'mois', value: [3, 5] }} />)
    toucher('line')
    act(() => ligne.onClick(point('Mai')))
    expect(ouverte()?.action).toBeNull()
    expect(ouverte()?.voirFiltres).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('AC4, dans une stat dont l\'entonnoir est non vide : « Voir les filtres » le sollicite', () => {
    const demande = vi.fn()
    function Stat() {
      return (
        <div {...{ [ATTR_HOTE_CALQUE]: '' }}>
          <button
            type="button"
            {...{ [ATTR_ENTONNOIR_STAT]: '' }}
            ref={(b) => { b?.addEventListener(EVT_OUVRIR_FILTRES_STAT, demande) }}
          >
            1
          </button>
          <PhenoLinePresentation data={SERIE} onSelect={vi.fn()} activeSelection={{ dim: 'mois', value: 5 }} />
        </div>
      )
    }
    render(<Stat />)
    toucher('line')
    act(() => ligne.onClick(point('Mai')))
    expect(ouverte()?.voirFiltres).toBeTypeOf('function')
    ouverte()!.voirFiltres!()
    expect(demande).toHaveBeenCalledTimes(1)
  })

  it('AC12, souris : filtre direct ; l\'infobulle garde son pied', () => {
    const onSelect = vi.fn()
    render(<PhenoLinePresentation data={SERIE} onSelect={onSelect} />)
    toucher('line', 'mouse')
    act(() => ligne.onClick(point('Mars')))
    expect(onSelect).toHaveBeenCalledWith({ dim: 'mois', value: 3 })
    expect(ouverte()).toBeNull()
    const { container } = render(ligne.tooltip({ point: point('Mars') }))
    expect(container.textContent).toContain('Cliquez pour filtrer par ce mois')
  })

  it('AC11 : au doigt, l\'infobulle Nivo ne rend rien', () => {
    render(<PhenoLinePresentation data={SERIE} onSelect={vi.fn()} />)
    toucher('line')
    expect(ligne.tooltip({ point: point('Mars') })).toBeNull()
  })

  it('le filtre courant change : l\'étiquette se ferme (son bouton mentirait)', () => {
    const { rerender } = render(<PhenoLinePresentation data={SERIE} onSelect={vi.fn()} activeSelection={{ dim: 'mois', value: 5 }} />)
    toucher('line')
    act(() => ligne.onClick(point('Mars')))
    expect(ouverte()).not.toBeNull()
    rerender(<PhenoLinePresentation data={SERIE} onSelect={vi.fn()} activeSelection={{ dim: 'mois', value: [5, 6] }} />)
    expect(ouverte()).toBeNull()
  })

  it('AC8 / D8 : halo au tableau de bord, plus large que les anneaux « mois filtré »', () => {
    render(<PhenoLinePresentation data={SERIE} onSelect={vi.fn()} />)
    toucher('line')
    act(() => ligne.onClick(point('Mars')))
    const Halo = ligne.layers[ligne.layers.length - 1]
    expect(typeof Halo).toBe('function')
    const { container } = render(<svg><Halo points={[{ x: 5, y: 6, data: { x: 'Mars' } }]} /></svg>)
    const rayons = Array.from(container.querySelectorAll('[data-halo-etiquette] circle')).map((c) => Number(c.getAttribute('r')))
    expect(Math.min(...rayons)).toBeGreaterThan(10)
  })
})
