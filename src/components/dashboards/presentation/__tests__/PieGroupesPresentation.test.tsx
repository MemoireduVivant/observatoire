// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests présentation PURE `PieGroupesPresentation` (story 18-55, AC1/AC5/AC6).
 * Couvre : bucketing « Autres < 2 % » (secteur composite gris, NON cliquable), geste de clic
 * neutre `{dim:'group2', value}`, grisage P6 piloté par `activeGroupe`, affordance d'action du
 * tooltip (filterable vs lecture seule), repli « Aucune donnée ».
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import PieGroupesPresentation, { AUTRES_THRESHOLD } from '../PieGroupesPresentation'
import type { PieGroupesInput } from '../PieGroupesPresentation'
import { groupesBubbleFromRows } from '@/lib/fiches/crossFilterDerive'

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111', '#222', '#333'] }))
vi.mock('@/hooks/useStableColors', () => ({
  useStableColors: (items: string[]) => items.map((_, i) => ['#111', '#222', '#333'][i] ?? '#999'),
}))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type Datum = { id: string; label: string; value: number; color: string }
type ColorsFn = (datum: { id: string | number; label: string | number; value: number }) => string
type TooltipFn = (args: { datum: Datum }) => React.ReactElement
type ClickFn = (datum: Datum) => void
let capturedData: Array<{ id: string; value: number }> | undefined
let capturedColors: ColorsFn | undefined
let capturedTooltip: TooltipFn | undefined
let capturedOnClick: ClickFn | undefined

vi.mock('@nivo/pie', () => ({
  ResponsivePie: ({ data, colors, tooltip, onClick }: {
    data: Array<{ id: string; value: number }>
    colors: ColorsFn
    tooltip: TooltipFn
    onClick?: ClickFn
  }) => {
    capturedData = data
    capturedColors = colors
    capturedTooltip = tooltip
    capturedOnClick = onClick
    return <div data-testid="responsive-pie">{data.map((d) => d.id).join(',')}</div>
  },
}))

const AUTRES = '#aaaaaa'
const GRAY = '#d1d5db'

// Oiseaux 60 / Insectes 30 / Mollusques 8 / Vers 2 (total 100) → Mollusques (8 %) et Vers (2 %)
// passent le seuil ? 2/100 = 2 % NON < 2 % (garde) ; mais Vers à 1 → 1 % < 2 % → Autres.
const data: PieGroupesInput[] = [
  { id: 'Oiseaux', value: 60 },
  { id: 'Insectes', value: 30 },
  { id: 'Mollusques', value: 9 },
  { id: 'Vers', value: 1 }, // 1/100 = 1 % < 2 % → 'Autres'
]

function baseProps() {
  return { data, colorKey: 'group2', levelLabel: 'groupe', selectDim: 'group2' as const }
}

describe('PieGroupesPresentation (story 18-55)', () => {
  it('AC1 — data vide ⇒ « Aucune donnée disponible »', () => {
    render(<PieGroupesPresentation {...baseProps()} data={[]} />)
    expect(screen.getByTestId('no-data').textContent).toContain('Aucune donnée')
  })

  it('AC1 — bucketing : « Vers » (< 2 %) fusionné dans « Autres », Oiseaux/Insectes/Mollusques gardés', () => {
    render(<PieGroupesPresentation {...baseProps()} />)
    const ids = capturedData!.map((d) => d.id)
    expect(ids).toContain('Oiseaux')
    expect(ids).toContain('Insectes')
    expect(ids).toContain('Mollusques')
    expect(ids).toContain('Autres')
    expect(ids).not.toContain('Vers')
    // ordre desc préservé, « Autres » en dernier
    expect(ids[0]).toBe('Oiseaux')
    expect(ids[ids.length - 1]).toBe('Autres')
    const autres = capturedData!.find((d) => d.id === 'Autres')!
    expect(autres.value).toBe(1)
  })

  it('AC1 — seuil exact 2 % NON fusionné (strict <)', () => {
    render(<PieGroupesPresentation {...baseProps()} data={[{ id: 'A', value: 98 }, { id: 'B', value: 2 }]} />)
    const ids = capturedData!.map((d) => d.id)
    expect(2 / 100).toBe(AUTRES_THRESHOLD) // sanity : 2 % == seuil
    expect(ids).toContain('B')
    expect(ids).not.toContain('Autres')
  })

  it('AC5 — clic secteur ≠ « Autres » émet onSelect { dim:"group2", value }', () => {
    const onSelect = vi.fn()
    render(<PieGroupesPresentation {...baseProps()} onSelect={onSelect} />)
    expect(capturedOnClick).toBeTypeOf('function')
    capturedOnClick!({ id: 'Insectes', label: 'Insectes', value: 30, color: '#222' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'group2', value: 'Insectes' })
  })

  it('AC5 — clic sur « Autres » est INERTE (composite non cliquable)', () => {
    const onSelect = vi.fn()
    render(<PieGroupesPresentation {...baseProps()} onSelect={onSelect} />)
    capturedOnClick!({ id: 'Autres', label: 'Autres', value: 1, color: AUTRES })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('lecture seule (sans onSelect) ⇒ pas de handler de clic Nivo', () => {
    capturedOnClick = undefined
    render(<PieGroupesPresentation {...baseProps()} />)
    expect(capturedOnClick).toBeUndefined()
  })

  it('AC1 — « Autres » est toujours gris fixe', () => {
    render(<PieGroupesPresentation {...baseProps()} />)
    expect(capturedColors!({ id: 'Autres', label: 'Autres', value: 1 })).toBe(AUTRES)
  })

  it('AC6 — sans activeGroupe : couleurs stables (aucun grisage)', () => {
    render(<PieGroupesPresentation {...baseProps()} />)
    expect(capturedColors!({ id: 'Oiseaux', label: 'Oiseaux', value: 60 })).toBe('#111')
    expect(capturedColors!({ id: 'Insectes', label: 'Insectes', value: 30 })).toBe('#222')
  })

  it('AC6 — activeGroupe grise les secteurs hors-sélection (P6)', () => {
    render(<PieGroupesPresentation {...baseProps()} activeGroupe="Insectes" />)
    expect(capturedColors!({ id: 'Oiseaux', label: 'Oiseaux', value: 60 })).toBe(GRAY)
    expect(capturedColors!({ id: 'Insectes', label: 'Insectes', value: 30 })).toBe('#222')
    expect(capturedColors!({ id: 'Mollusques', label: 'Mollusques', value: 9 })).toBe(GRAY)
  })

  it('AC1 — tooltip rend l’action quand filterable', () => {
    render(<PieGroupesPresentation {...baseProps()} onSelect={vi.fn()} />)
    const { container } = render(capturedTooltip!({ datum: { id: 'Oiseaux', label: 'Oiseaux', value: 60, color: '#111' } }))
    expect(container.textContent).toContain('Oiseaux')
    expect(container.textContent).toContain('Cliquez pour filtrer par groupe')
  })

  it('AC1 — tooltip sans action en lecture seule', () => {
    render(<PieGroupesPresentation {...baseProps()} />)
    const { container } = render(capturedTooltip!({ datum: { id: 'Oiseaux', label: 'Oiseaux', value: 60, color: '#111' } }))
    expect(container.textContent).toContain('Oiseaux')
    expect(container.textContent).not.toContain('Cliquez pour filtrer')
  })

  it('AC1 — tooltip « Autres » sans action même si filterable', () => {
    render(<PieGroupesPresentation {...baseProps()} onSelect={vi.fn()} />)
    const { container } = render(capturedTooltip!({ datum: { id: 'Autres', label: 'Autres', value: 1, color: AUTRES } }))
    expect(container.textContent).toContain('Autres')
    expect(container.textContent).not.toContain('Cliquez pour filtrer')
  })

  // AC3 — RÉUTILISATION du sélecteur pur de 18-47 (zéro sélecteur d'agrégat neuf) : la présentation
  // alimentée par `groupesBubbleFromRows(grain)` rend EXACTEMENT les mêmes secteurs (post-bucketing)
  // que l'agrégat group2 du pipeline territoire — parité d'agrégat garantie par réutilisation.
  it('AC3 — alimentée par groupesBubbleFromRows(grain) rend les secteurs attendus (post-bucketing)', () => {
    const grain = [
      { group2_inpn: 'Oiseaux', nb_obs: 60 },
      { group2_inpn: 'Insectes', nb_obs: 30 },
      { group2_inpn: 'Mollusques', nb_obs: 9 },
      { group2_inpn: 'Vers', nb_obs: 1 }, // 1 % < 2 % → 'Autres'
      { group2_inpn: null, nb_obs: 999 }, // group2 nul ÉCARTÉ par le sélecteur (anti dead-end)
    ]
    const bubbles = groupesBubbleFromRows(grain)
    render(<PieGroupesPresentation {...baseProps()} data={bubbles} onSelect={vi.fn()} />)
    const ids = capturedData!.map((d) => d.id)
    expect(ids).toEqual(['Oiseaux', 'Insectes', 'Mollusques', 'Autres'])
    expect(capturedData!.find((d) => d.id === 'Autres')!.value).toBe(1)
  })
})
