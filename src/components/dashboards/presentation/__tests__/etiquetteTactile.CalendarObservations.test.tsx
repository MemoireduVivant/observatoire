// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, AC6) : `CalendarObservationsPresentation` au doigt et à la souris.
 *
 * Même méthode que `etiquetteTactile.lot.test.tsx` : le `pointerdown` est simulé sur la racine, puis
 * le `onClick` Nivo capturé est appelé comme Nivo le fait, avec la case touchée en `currentTarget`.
 *
 * Le clic d'un jour fait deux choses : il bascule l'attribut `data-selected` de la case (surlignage
 * CSS) et émet `{ dim: 'date' }`. Au doigt, les deux attendent le bouton, qui rejoue ce corps exact.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59'] }))

let calendriers: any[] = []
vi.mock('@nivo/calendar', () => ({
  ResponsiveCalendar: (props: any) => { calendriers.push(props); return <div data-testid="calendar" /> },
}))

import CalendarObservationsPresentation from '../CalendarObservationsPresentation'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'

const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const dernier = () => calendriers[calendriers.length - 1]
const toucher = (pointerType = 'touch') =>
  fireEvent.pointerDown(screen.getByTestId('calendar'), { pointerType, clientX: 10, clientY: 10 })

const YEARS = [{ year: 2020, from: '2020-01-01', to: '2020-12-31', isCurrent: false }]
const DATA = [{ day: '2020-03-15', value: 42 }, { day: '2020-03-16', value: 3 }]

/** Ce que `@nivo/calendar` passe à son `onClick` : le jour calculé, avec sa place dans la grille. */
const jour = (day = '2020-03-15', value = 42) => ({ day, value, color: '#2d5016', x: 100, y: 20, size: 12 })
/** La case `<rect>` touchée, en `currentTarget` de l'événement. */
const caseSvg = (selectionnee = false) => {
  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  if (selectionnee) rect.setAttribute('data-selected', 'true')
  return rect
}
const cliquer = (j = jour(), rect = caseSvg()) => act(() => dernier().onClick(j, { currentTarget: rect }))

describe('étiquette tactile : CalendarObservations (cellule de calendrier, territoire)', () => {
  const rendre = (props: Partial<React.ComponentProps<typeof CalendarObservationsPresentation>> = {}) =>
    render(<CalendarObservationsPresentation years={YEARS} data={DATA} metric="obs" {...props} />)

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); calendriers = [] })

  it('doigt : le clic ouvre l\'étiquette, aucun filtre ; le bandeau lit ce que lit l\'infobulle', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    const rect = caseSvg()
    toucher()
    cliquer(jour(), rect)
    expect(onSelect).not.toHaveBeenCalled()
    expect(rect.hasAttribute('data-selected')).toBe(false)
    expect(ouverte()?.valeur).toBe('2020-03-15')
    expect(ouverte()?.contenu).toMatchObject({ label: '15 mars 2020', value: 42, unit: 'observations' })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur 15 mars 2020')
  })

  it('AC3 : le bouton rejoue exactement le clic souris, surlignage de la case compris', () => {
    const souris = vi.fn()
    const { unmount } = rendre({ onSelect: souris })
    const rectSouris = caseSvg()
    toucher('mouse')
    cliquer(jour(), rectSouris)
    unmount()

    useEtiquetteTactileStore.setState({ ouverte: null })
    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    const rectDoigt = caseSvg()
    toucher()
    cliquer(jour(), rectDoigt)
    ouverte()!.action!.run()

    expect(doigt).toHaveBeenCalledTimes(1)
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'date', value: '2020-03-15' })
    expect(rectDoigt.getAttribute('data-selected')).toBe(rectSouris.getAttribute('data-selected'))
    expect(rectDoigt.getAttribute('data-selected')).toBe('true')
  })

  it('les dates empilent au territoire : un autre jour posé ⇒ « Ajouter … au filtre »', () => {
    rendre({ onSelect: vi.fn(), isHighlighting: true })
    toucher()
    cliquer(jour(), caseSvg(false))
    expect(ouverte()?.action?.label).toBe('Ajouter 15 mars 2020 au filtre')
  })

  it('jour déjà filtré : aucun bouton qui bascule, `onSelect` jamais appelé', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, isHighlighting: true })
    const rect = caseSvg(true)
    toucher()
    cliquer(jour(), rect)
    expect(ouverte()?.valeur).toBe('2020-03-15')
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
    expect(rect.hasAttribute('data-selected')).toBe(true)
  })

  it('avec `selectedDates` (conteneur territoire) : le bouton suit le vrai filtre, pas l\'attribut de la case', () => {
    // Jour filtré par un lien partagé : sa case n'a jamais reçu `data-selected`.
    const onSelect = vi.fn()
    rendre({ onSelect, isHighlighting: true, selectedDates: ['2020-03-15'] })
    toucher()
    cliquer(jour(), caseSvg(false))
    expect(ouverte()?.action).toBeNull()
    toucher()
    cliquer(jour('2020-03-16', 3), caseSvg(false))
    expect(ouverte()?.action?.label).toBe('Ajouter 16 mars 2020 au filtre')
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('avec `selectedDates` vide : « Filtrer sur … », même si la case porte un vieil attribut', () => {
    rendre({ onSelect: vi.fn(), isHighlighting: false, selectedDates: null })
    toucher()
    cliquer(jour(), caseSvg(true))
    expect(ouverte()?.action?.label).toBe('Filtrer sur 15 mars 2020')
  })

  it('AC6, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    const rect = caseSvg()
    toucher('mouse')
    cliquer(jour(), rect)
    expect(rect.getAttribute('data-selected')).toBe('true')
    cliquer(jour('2020-03-16', 3))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('infobulle Nivo : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    rendre({ onSelect: vi.fn() })
    const Infobulle = dernier().tooltip
    toucher('mouse')
    const souris = render(<Infobulle day="2020-03-15" value="42" color="#2d5016" />)
    expect(souris.container.textContent).toContain('15 mars 2020')
    expect(souris.container.textContent).toContain('Cliquez pour filtrer par date')
    souris.unmount()
    toucher()
    const doigt = render(<Infobulle day="2020-03-15" value="42" color="#2d5016" />)
    expect(doigt.container.innerHTML).toBe('')
  })

  it('re-toucher le même jour ferme ; un autre déplace ; le fond du graphique ferme', () => {
    rendre({ onSelect: vi.fn() })
    toucher()
    cliquer()
    toucher()
    cliquer()
    expect(ouverte()).toBeNull()

    toucher()
    cliquer()
    toucher()
    cliquer(jour('2020-03-16', 3))
    expect(ouverte()?.valeur).toBe('2020-03-16')

    toucher()
    fireEvent.click(screen.getByTestId('calendar'))
    expect(ouverte()).toBeNull()
  })

  it('sans `onSelect` : aucun geste, aucune étiquette', () => {
    rendre()
    expect(dernier().onClick).toBeUndefined()
  })

  it('halo : un cadre autour de la case étiquetée, superposé au calendrier, retiré à la fermeture', () => {
    const { container } = rendre({ onSelect: vi.fn() })
    expect(container.querySelector('[data-halo-etiquette]')).toBeNull()
    toucher()
    cliquer()
    const g = container.querySelector('[data-halo-etiquette]')!
    expect(g).not.toBeNull()
    expect(g.getAttribute('pointer-events')).toBe('none')
    const rects = g.querySelectorAll('rect')
    expect(rects).toHaveLength(2)
    // Le cadre entoure la case (x 100, côté 12) sans la recouvrir (AN2).
    expect(Number(rects[0].getAttribute('x'))).toBeLessThan(100)
    expect(Number(rects[0].getAttribute('width'))).toBeGreaterThan(12)
    expect(rects[0].getAttribute('fill')).toBe('none')
    // Le calque ne prend aucun toucher : la case dessous reste touchable.
    expect(g.closest('svg')!.getAttribute('class')).toContain('pointer-events-none')

    toucher()
    cliquer()
    expect(container.querySelector('[data-halo-etiquette]')).toBeNull()
  })

  it('halo absent d\'une capture PNG', () => {
    const { container } = render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <CalendarObservationsPresentation years={YEARS} data={DATA} metric="obs" onSelect={vi.fn()} />
      </ChartRenderProvider>,
    )
    toucher()
    cliquer()
    expect(ouverte()).not.toBeNull()
    expect(container.querySelector('[data-halo-etiquette]')).toBeNull()
  })
})
