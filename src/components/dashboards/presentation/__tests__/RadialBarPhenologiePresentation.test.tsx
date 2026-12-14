// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-5 AC2/AC3/AC7 — `<RadialBarPhenologiePresentation>` props-only.
 * MODE SIMPLE = vrai cadran fixe (rose SVG, positions d'horloge fixes, barre ∝ valeur).
 * MODE EMPILÉ = @nivo/radial-bar (territoire only) — conservé.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

interface CapturedRadial { data: any[]; onClick?: (bar: any) => void; colors: any; legends?: any[]; margin?: { right: number } }
let captured: CapturedRadial | null = null
vi.mock('@nivo/radial-bar', () => ({
  ResponsiveRadialBar: (props: CapturedRadial) => { captured = props; return <div data-testid="radial" /> },
}))

import RadialBarPhenologiePresentation from '../RadialBarPhenologiePresentation'

const LABELS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc']
const monthSerie = (values: number[]) => [
  { id: 'Observations', data: LABELS.map((x, i) => ({ x, y: values[i] ?? 0 })) },
]
const only = (month1: number, value: number) => {
  const v = new Array(12).fill(0)
  v[month1 - 1] = value
  return monthSerie(v)
}

describe('RadialBarPhenologiePresentation — cadran fixe (mode simple)', () => {
  beforeEach(() => { captured = null })

  it('data vide → NoDataAnimation', () => {
    render(<RadialBarPhenologiePresentation data={[]} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('toutes les valeurs à 0 → NoDataAnimation', () => {
    render(<RadialBarPhenologiePresentation data={monthSerie(new Array(12).fill(0))} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('12 labels de mois à positions FIXES (même les mois sans obs)', () => {
    const { container } = render(<RadialBarPhenologiePresentation data={only(5, 100)} />)
    const labels = Array.from(container.querySelectorAll('[data-role="month-label"]')).map(t => t.textContent)
    expect(labels.length).toBe(12)
    expect(labels).toEqual(LABELS) // ordre Jan→Déc préservé
  })

  it('longueur de barre ∝ valeur (frac = valeur / max)', () => {
    // Mai=100 (max), Juin=50 → frac 1.0 et 0.5.
    const v = new Array(12).fill(0)
    v[4] = 100 // Mai
    v[5] = 50  // Juin
    const { container } = render(<RadialBarPhenologiePresentation data={monthSerie(v)} />)
    const mai = container.querySelector('[data-role="bar"][data-month="5"]')!
    const juin = container.querySelector('[data-role="bar"][data-month="6"]')!
    expect(Number(mai.getAttribute('data-frac'))).toBeCloseTo(1, 3)
    expect(Number(juin.getAttribute('data-frac'))).toBeCloseTo(0.5, 3)
  })

  it('mois à 0 obs → pas de barre (mais slot interactif présent)', () => {
    const { container } = render(<RadialBarPhenologiePresentation data={only(5, 100)} />)
    expect(container.querySelector('[data-role="bar"][data-month="1"]')).toBeNull()      // Jan : pas de barre
    expect(container.querySelector('[data-role="bar"][data-month="5"]')).not.toBeNull()  // Mai : barre
    expect(container.querySelector('[data-role="track"][data-month="1"]')).not.toBeNull() // slot toujours là
  })

  it('clic sur un mois → onSelect {dim:mois, value:monthNum}', () => {
    const onSelect = vi.fn()
    const { container } = render(<RadialBarPhenologiePresentation data={only(3, 10)} onSelect={onSelect} />)
    fireEvent.click(container.querySelector('[data-role="track"][data-month="3"]')!)
    expect(onSelect).toHaveBeenCalledWith({ dim: 'mois', value: 3 })
  })

  it('sans onSelect : pas de curseur pointeur (affordance gated)', () => {
    const { container } = render(<RadialBarPhenologiePresentation data={only(3, 10)} />)
    const track = container.querySelector('[data-role="track"][data-month="3"]') as SVGElement
    expect(track.style.cursor).toBe('default')
  })

  it('surlignage mois : barres hors-sélection grisées', () => {
    const v = new Array(12).fill(10)
    const { container } = render(
      <RadialBarPhenologiePresentation data={monthSerie(v)} onSelect={vi.fn()} activeSelection={{ dim: 'mois', value: 3 }} />
    )
    const mars = container.querySelector('[data-role="bar"][data-month="3"]')!
    const avril = container.querySelector('[data-role="bar"][data-month="4"]')!
    expect(mars.getAttribute('fill')).not.toBe('#d1d5db')
    expect(avril.getAttribute('fill')).toBe('#d1d5db')
  })

  it('survol d\'un mois → tooltip avec le nom complet et la valeur', () => {
    const { container } = render(<RadialBarPhenologiePresentation data={only(5, 42)} />)
    expect(container.querySelector('.z-50')).toBeNull() // pas de tooltip au repos
    fireEvent.mouseEnter(container.querySelector('[data-role="track"][data-month="5"]')!)
    const tip = container.querySelector('.z-50')!
    expect(tip).not.toBeNull()
    expect(tip.textContent).toContain('Mai')
    expect(tip.textContent).toContain('42')
  })
})

describe('RadialBarPhenologiePresentation — mode empilé (@nivo/radial-bar conservé)', () => {
  beforeEach(() => { captured = null })

  it('isStacked → rend ResponsiveRadialBar avec 12 catégories', () => {
    const serie = [{ id: 'Oiseaux', data: LABELS.map((x, i) => ({ x, y: i + 1 })) }]
    render(<RadialBarPhenologiePresentation data={serie} isStacked onSelect={vi.fn()} />)
    expect(captured).not.toBeNull()
    expect(captured!.data[0].data.length).toBe(12)
    expect(typeof captured!.colors).toBe('function') // highlightColorFn (empilé)
  })

  // backlog-mobile-3 (AC1, AC2) — branche inatteignable en navigateur (isStacked constant), testée ici.
  it('empilé à un seul groupe : pas de légende, la marge droite revient à la base (40)', () => {
    const serie = [{ id: 'Oiseaux', data: LABELS.map((x, i) => ({ x, y: i + 1 })) }]
    render(<RadialBarPhenologiePresentation data={serie} isStacked />)
    expect(captured!.legends).toEqual([])
    expect(captured!.margin!.right).toBe(40)
  })

  it('empilé à plusieurs groupes : légende et réserve de 120 inchangées', () => {
    const serie = ['Oiseaux', 'Insectes'].map(id => ({ id, data: LABELS.map((x, i) => ({ x, y: i + 1 })) }))
    render(<RadialBarPhenologiePresentation data={serie} isStacked />)
    expect(captured!.legends).toHaveLength(1)
    expect(captured!.legends![0]).toMatchObject({ anchor: 'right', translateX: 80, itemWidth: 100 })
    expect(captured!.margin!.right).toBe(120)
  })
})
