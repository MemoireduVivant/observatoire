// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-5 AC2/AC3/AC7 — `<WaffleStatutsConservationPresentation>` props-only (@nivo/waffle).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

interface CapturedWaffle { data: any[]; total: number; onClick?: (d: any) => void }
let captured: CapturedWaffle | null = null
vi.mock('@nivo/waffle', () => ({
  ResponsiveWaffle: (props: CapturedWaffle) => { captured = props; return <div data-testid="waffle" /> },
}))

import WaffleStatutsConservationPresentation from '../WaffleStatutsConservationPresentation'
import { LR_COLORS } from '@/utils/colors'

const FIXTURE = [
  { id: 'Vulnérable', label: 'Vulnérable (3)', value: 3 },
  { id: 'Préoccupation mineure', label: 'Préoccupation mineure (7)', value: 7 },
]

describe('WaffleStatutsConservationPresentation', () => {
  beforeEach(() => { captured = null })

  it('rend le waffle (props-only)', () => {
    render(<WaffleStatutsConservationPresentation data={FIXTURE} total={10} />)
    expect(captured!.data.length).toBe(2)
    expect(captured!.total).toBe(10)
  })

  it('data vide → NoDataAnimation', () => {
    render(<WaffleStatutsConservationPresentation data={[]} total={0} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('sans onSelect : onClick absent + légende non-interactive (affordance gated)', () => {
    render(<WaffleStatutsConservationPresentation data={FIXTURE} total={10} />)
    expect(captured!.onClick).toBeUndefined()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('clic cellule → ChartSelection {dim:redListCategory, value:id}', () => {
    const onSelect = vi.fn()
    render(<WaffleStatutsConservationPresentation data={FIXTURE} total={10} onSelect={onSelect} />)
    captured!.onClick!({ id: 'Vulnérable' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'Vulnérable' })
  })

  it('avec onSelect : légende rendue en boutons', () => {
    render(<WaffleStatutsConservationPresentation data={FIXTURE} total={10} onSelect={vi.fn()} />)
    expect(screen.getAllByRole('button').length).toBe(2)
  })

  it('atténue les catégories hors-sélection (couleur cellule grisée)', () => {
    render(<WaffleStatutsConservationPresentation data={FIXTURE} total={10} onSelect={vi.fn()} activeSelection={{ dim: 'redListCategory', value: 'Vulnérable' }} />)
    const cellNonSel = captured!.data.find((d) => d.id === 'Préoccupation mineure')
    expect(cellNonSel.color).toBe('#9ca3af')
  })

  // Bug rapporté 2026-10-02 : le waffle peignait les catégories LR avec la rampe générique.
  it('peint chaque catégorie de sa couleur LR, comme « Statuts listes rouges »', () => {
    render(<WaffleStatutsConservationPresentation data={FIXTURE} total={10} />)
    expect(captured!.data.find((d) => d.id === 'Vulnérable').color).toBe(LR_COLORS.VU)
    expect(captured!.data.find((d) => d.id === 'Préoccupation mineure').color).toBe(LR_COLORS.LC)
  })

  it('sous filtre, la catégorie sélectionnée garde sa couleur LR', () => {
    render(<WaffleStatutsConservationPresentation data={FIXTURE} total={10} onSelect={vi.fn()} activeSelection={{ dim: 'redListCategory', value: 'Vulnérable' }} />)
    expect(captured!.data.find((d) => d.id === 'Vulnérable').color).toBe(LR_COLORS.VU)
  })

  // Story backlog-lr-badge-disparues-infobulle (AC6) : la disparue a la couleur de la rampe.
  it('AC6 : peint une disparue de sa couleur de rampe, jamais du gris « Non évalué »', () => {
    const data = [{ id: 'Disparue au niveau régional', label: 'Disparue au niveau régional (1)', value: 1 }, ...FIXTURE]
    render(<WaffleStatutsConservationPresentation data={data} total={11} />)
    const cellule = captured!.data.find((d) => d.id === 'Disparue au niveau régional')
    expect(cellule.color).toBe(LR_COLORS.RE)
    expect(cellule.color).not.toBe(LR_COLORS['Non évalué'])
  })
})
