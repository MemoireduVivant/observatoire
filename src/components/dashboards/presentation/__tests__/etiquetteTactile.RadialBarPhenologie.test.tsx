// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, AC6) : `RadialBarPhenologiePresentation` au doigt et à la souris.
 *
 * Deux moteurs, deux sites de geste et d'infobulle :
 * - le cadran fixe (mode simple, territoire et fiche) : SVG maison, rendu réel, on touche le
 *   secteur (`data-role="track"`) et son infobulle est un `<div>` de survol ;
 * - la rose empilée (`@nivo/radial-bar`, territoire) : `onClick` et `tooltip` capturés, comme
 *   `etiquetteTactile.lot.test.tsx`.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

let radial: any = null
vi.mock('@nivo/radial-bar', () => ({
  ResponsiveRadialBar: (props: any) => { radial = props; return <div data-testid="radial" /> },
}))

import RadialBarPhenologiePresentation from '../RadialBarPhenologiePresentation'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'

const ouverte = () => useEtiquetteTactileStore.getState().ouverte

const LABELS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc']
const serie = (id: string, values: number[]) => ({ id, data: LABELS.map((x, i) => ({ x, y: values[i] ?? 0 })) })
const SIMPLE = [serie('Observations', [0, 0, 4, 0, 10, 6, 0, 0, 0, 0, 0, 0])]
const EMPILE = [serie('Oiseaux', [0, 0, 4, 0, 10, 0, 0, 0, 0, 0, 0, 0]), serie('Insectes', [0, 0, 0, 0, 3, 6, 0, 0, 0, 0, 0, 0])]

describe('étiquette tactile : RadialBarPhenologie, cadran fixe (secteur, territoire et fiche)', () => {
  const rendre = (props: Partial<React.ComponentProps<typeof RadialBarPhenologiePresentation>> = {}) =>
    render(<RadialBarPhenologiePresentation data={SIMPLE} {...props} />)
  const secteur = (container: HTMLElement, mois: number) =>
    container.querySelector(`[data-role="track"][data-month="${mois}"]`)!
  const toucher = (el: Element, pointerType = 'touch') =>
    fireEvent.pointerDown(el, { pointerType, clientX: 10, clientY: 10 })
  const taper = (el: Element, pointerType = 'touch') => { toucher(el, pointerType); fireEvent.click(el) }

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); radial = null })

  it('doigt : le toucher ouvre l\'étiquette, aucun filtre ; le bandeau lit ce que lit l\'infobulle', () => {
    const onSelect = vi.fn()
    const { container } = rendre({ onSelect })
    taper(secteur(container, 5))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe(5)
    expect(ouverte()?.contenu).toMatchObject({
      label: 'Observations', value: 10, unit: 'observation(s)', context: { key: 'Mois', value: 'Mai' },
    })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur Mai')
  })

  it('AC3 : le bouton rejoue exactement le geste du clic souris', () => {
    const souris = vi.fn()
    const premier = rendre({ onSelect: souris })
    taper(secteur(premier.container, 5), 'mouse')
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    const doigt = vi.fn()
    const { container } = rendre({ onSelect: doigt })
    taper(secteur(container, 5))
    ouverte()!.action!.run()

    expect(doigt).toHaveBeenCalledTimes(1)
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'mois', value: 5 })
  })

  it('les mois empilent : un autre mois posé ⇒ « Ajouter … au filtre »', () => {
    const { container } = rendre({ onSelect: vi.fn(), activeSelection: { dim: 'mois', value: [3] } })
    taper(secteur(container, 5))
    expect(ouverte()?.action?.label).toBe('Ajouter Mai au filtre')
  })

  it('mois déjà filtré : aucun bouton qui bascule, `onSelect` jamais appelé', () => {
    const onSelect = vi.fn()
    const { container } = rendre({ onSelect, activeSelection: { dim: 'mois', value: [5] } })
    taper(secteur(container, 5))
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('AC6, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    const { container } = rendre({ onSelect })
    taper(secteur(container, 5), 'mouse')
    fireEvent.click(secteur(container, 6))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('infobulle de survol : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    const { container } = rendre({ onSelect: vi.fn() })
    const mai = secteur(container, 5)
    toucher(mai, 'mouse')
    fireEvent.mouseEnter(mai)
    expect(container.textContent).toContain('Cliquez pour filtrer par mois')
    fireEvent.mouseLeave(mai)
    // Les événements souris de compatibilité qu'iOS émet après un toucher.
    toucher(mai)
    fireEvent.mouseEnter(mai)
    expect(container.textContent).not.toContain('Cliquez pour filtrer par mois')
  })

  it('re-toucher le même mois ferme ; un autre déplace ; le fond du graphique ferme', () => {
    const { container } = rendre({ onSelect: vi.fn() })
    taper(secteur(container, 5))
    taper(secteur(container, 5))
    expect(ouverte()).toBeNull()

    taper(secteur(container, 5))
    taper(secteur(container, 6))
    expect(ouverte()?.valeur).toBe(6)

    taper(container.querySelector('svg')!)
    expect(ouverte()).toBeNull()
  })

  it('sans `onSelect` : aucun geste, aucune étiquette', () => {
    const { container } = rendre()
    taper(secteur(container, 5))
    expect(ouverte()).toBeNull()
  })

  it('halo : le contour du secteur étiqueté, au tableau de bord, retiré à la fermeture', () => {
    const { container } = rendre({ onSelect: vi.fn() })
    expect(container.querySelector('[data-halo-etiquette]')).toBeNull()
    taper(secteur(container, 5))
    const g = container.querySelector('[data-halo-etiquette]')!
    expect(g.getAttribute('pointer-events')).toBe('none')
    const traces = g.querySelectorAll('path')
    expect(traces).toHaveLength(2)
    // Le même tracé que le secteur du mois touché, sans remplissage (AN2).
    expect(traces[0].getAttribute('d')).toBe(secteur(container, 5).getAttribute('d'))
    expect(traces[0].getAttribute('fill')).toBe('none')

    taper(secteur(container, 5))
    expect(container.querySelector('[data-halo-etiquette]')).toBeNull()
  })

  it('halo absent d\'une capture PNG', () => {
    const { container } = render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <RadialBarPhenologiePresentation data={SIMPLE} onSelect={vi.fn()} />
      </ChartRenderProvider>,
    )
    taper(secteur(container, 5))
    expect(ouverte()).not.toBeNull()
    expect(container.querySelector('[data-halo-etiquette]')).toBeNull()
  })
})

describe('étiquette tactile : RadialBarPhenologie, rose empilée (barre radiale, territoire)', () => {
  const rendre = (props: Partial<React.ComponentProps<typeof RadialBarPhenologiePresentation>> = {}) =>
    render(<RadialBarPhenologiePresentation data={EMPILE} isStacked {...props} />)
  const toucher = (pointerType = 'touch') =>
    fireEvent.pointerDown(screen.getByTestId('radial'), { pointerType, clientX: 10, clientY: 10 })
  /** Ce que `@nivo/radial-bar` passe à son `onClick` et à son infobulle : la barre calculée. */
  const barre = (groupe = 'Oiseaux', categorie = 'Mai', value = 10) => ({
    id: `${groupe}.${categorie}`, groupId: groupe, category: categorie, value, color: '#2d5016',
    data: { x: categorie, y: value }, arc: { startAngle: 0, endAngle: 1, innerRadius: 10, outerRadius: 20 },
  })
  const cliquer = (b = barre()) => act(() => radial.onClick(b, {}))

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); radial = null })

  it('doigt : le clic ouvre l\'étiquette, aucun filtre ; le bandeau lit ce que lit l\'infobulle', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher()
    cliquer()
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe(5)
    expect(ouverte()?.contenu).toMatchObject({
      label: 'Oiseaux', value: 10, unit: 'observation(s)', context: { key: 'Mois', value: 'Mai' },
    })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur Mai')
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
    expect(doigt).toHaveBeenCalledWith({ dim: 'mois', value: 5 })
  })

  it('mois déjà filtré : aucun bouton qui bascule, `onSelect` jamais appelé', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeSelection: { dim: 'mois', value: [5] } })
    toucher()
    cliquer()
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('AC6, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher('mouse')
    cliquer()
    cliquer(barre('Insectes', 'Juin', 6))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('infobulle Nivo : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    rendre({ onSelect: vi.fn() })
    const Infobulle = radial.tooltip
    toucher('mouse')
    const souris = render(<Infobulle bar={barre()} />)
    expect(souris.container.textContent).toContain('Cliquez pour filtrer par mois')
    souris.unmount()
    toucher()
    const doigt = render(<Infobulle bar={barre()} />)
    expect(doigt.container.innerHTML).toBe('')
  })

  it('re-toucher le même mois ferme, depuis un autre anneau compris ; le fond du graphique ferme', () => {
    rendre({ onSelect: vi.fn() })
    toucher()
    cliquer()
    toucher()
    cliquer(barre('Insectes', 'Mai', 3))
    expect(ouverte()).toBeNull()

    toucher()
    cliquer()
    toucher()
    fireEvent.click(screen.getByTestId('radial'))
    expect(ouverte()).toBeNull()
  })

  it('halo : le contour des arcs du mois étiqueté, au tableau de bord, retiré à la fermeture', () => {
    const couches = () => radial.layers.filter((l: unknown) => typeof l === 'function')
    rendre({ onSelect: vi.fn() })
    expect(couches()).toHaveLength(1) // les libellés de mois, seuls
    toucher()
    cliquer()
    expect(couches()).toHaveLength(2)
    const halo = couches()[1]
    const bars = [barre('Oiseaux', 'Mai', 10), barre('Insectes', 'Mai', 3), barre('Insectes', 'Juin', 6)]
    const arcGenerator = (arc: { startAngle: number }) => `M0,0 L${arc.startAngle},1 Z`
    const { container } = render(<svg>{halo({ bars, arcGenerator, center: [50, 60] })}</svg>)
    const groupes = container.querySelectorAll('[data-halo-etiquette]')
    // Un contour par anneau qui porte le mois (deux groupes ont des observations en mai).
    expect(groupes).toHaveLength(2)
    const traces = groupes[0].querySelectorAll('path')
    expect(traces).toHaveLength(2)
    expect(traces[0].getAttribute('transform')).toBe('translate(50,60)')
    expect(traces[0].getAttribute('fill')).toBe('none')

    toucher()
    cliquer()
    expect(couches()).toHaveLength(1)
  })

  it('halo absent d\'une capture PNG', () => {
    render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <RadialBarPhenologiePresentation data={EMPILE} isStacked onSelect={vi.fn()} />
      </ChartRenderProvider>,
    )
    toucher()
    cliquer()
    expect(radial.layers.filter((l: unknown) => typeof l === 'function')).toHaveLength(1)
  })
})
