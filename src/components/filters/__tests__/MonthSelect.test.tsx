// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Story 18-21 — `MonthSelect` (dropdown MOIS partagé store-agnostique).
 *
 * AC1 : un seul contrôle MOIS (enveloppe `CustomSelect`) consommé des deux côtés. Snapshot du
 * trigger + callbacks purs (`onToggle(number)` / `onClear`) + reflet de la sélection
 * (`aria-selected`) + sous-ensemble `months`.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import MonthSelect from '../MonthSelect'

describe('MonthSelect', () => {
  it('snapshot du trigger (combobox « Mois d\'observation »)', () => {
    const { container } = render(<MonthSelect value={[]} onToggle={() => {}} />)
    expect(container.firstChild).toMatchSnapshot()
  })

  it('propose 12 mois par défaut (libellés `formatMonthLong`)', () => {
    render(<MonthSelect value={[]} onToggle={() => {}} />)
    fireEvent.click(screen.getByRole('combobox', { name: "Mois d'observation" }))
    expect(screen.getAllByRole('option')).toHaveLength(12)
    expect(screen.getByRole('option', { name: 'Janvier' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Décembre' })).toBeInTheDocument()
  })

  it('`months` restreint les options proposées (cas fiche `availableMonths`)', () => {
    render(<MonthSelect value={[]} onToggle={() => {}} months={[3, 6, 9]} />)
    fireEvent.click(screen.getByRole('combobox', { name: "Mois d'observation" }))
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(3)
    expect(options.map((o) => o.textContent)).toEqual(['Mars', 'Juin', 'Septembre'])
  })

  it('toggler une option remonte le NUMÉRO de mois (pas la string)', () => {
    const onToggle = vi.fn()
    render(<MonthSelect value={[]} onToggle={onToggle} months={[3, 6]} />)
    fireEvent.click(screen.getByRole('combobox', { name: "Mois d'observation" }))
    fireEvent.click(screen.getByRole('option', { name: 'Juin' }))
    expect(onToggle).toHaveBeenCalledWith(6)
  })

  it('reflète la sélection (option cochée, aria-selected)', () => {
    render(<MonthSelect value={[6]} onToggle={() => {}} months={[3, 6]} />)
    fireEvent.click(screen.getByRole('combobox', { name: "Mois d'observation" }))
    expect(screen.getByRole('option', { name: 'Juin' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('option', { name: 'Mars' })).toHaveAttribute('aria-selected', 'false')
  })

  it('`onClear` câblé → croix « Effacer le filtre » présente quand au moins un mois actif', () => {
    const onClear = vi.fn()
    render(<MonthSelect value={[6]} onToggle={() => {}} onClear={onClear} months={[3, 6]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Effacer le filtre' }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })
})
