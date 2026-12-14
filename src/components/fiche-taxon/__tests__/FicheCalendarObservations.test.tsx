// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — wrapper de placement `FicheCalendarObservations` (story prep-postepic16-3, P11).
 *
 * Vérifie : fenêtre bornée à ≤ 4 années même avec ≥ 6 peuplées ; pagination préc/suiv en state
 * LOCAL (la plage rendue change) ; boutons désactivés aux extrémités ; `onSelect` transmis TEL
 * QUEL à la présentation (clic-date inchangé, AC6) ; libellé de plage. La présentation Nivo est
 * MOCKÉE (rendu testé ailleurs ; jsdom ne calcule pas le layout calendrier).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ChartSelection } from '@/components/dashboards/presentation/types'

// Mock : la présentation expose les années reçues + un déclencheur de `onSelect` (clic jour).
vi.mock('@/components/dashboards/presentation/CalendarObservationsPresentation', () => ({
  default: ({
    years,
    onSelect,
  }: {
    years: Array<{ year: number }>
    onSelect?: (sel: ChartSelection) => void
  }) => (
    <div
      data-testid="calendar-presentation"
      data-years={years.map((y) => y.year).join(',')}
      data-year-count={years.length}
    >
      <button
        type="button"
        data-testid="fire-day-click"
        onClick={() => onSelect?.({ dim: 'date', value: '2024-06-15' })}
      />
    </div>
  ),
}))

import FicheCalendarObservations from '../FicheCalendarObservations'

const journalierFor = (yrs: number[]) =>
  yrs.map((y) => ({ date_iso: `${y}-06-01`, nb_obs: 3 }))

const SIX_YEARS = journalierFor([2026, 2025, 2024, 2023, 2022, 2021])

const presentation = () => screen.getByTestId('calendar-presentation')
const yearsAttr = () => presentation().getAttribute('data-years')
const btnPrev = () => screen.getByRole('button', { name: /Années précédentes/ })
const btnNext = () => screen.getByRole('button', { name: /Années suivantes/ })

describe('FicheCalendarObservations — fenêtre paginée 4 ans', () => {
  it('rend AU PLUS 4 années même avec 6 peuplées (offset 0 = les 4 plus récentes)', () => {
    render(<FicheCalendarObservations journalier={SIX_YEARS} />)
    expect(presentation().getAttribute('data-year-count')).toBe('4')
    expect(yearsAttr()).toBe('2026,2025,2024,2023')
  })

  it('affiche le libellé de plage de la fenêtre courante', () => {
    render(<FicheCalendarObservations journalier={SIX_YEARS} />)
    expect(screen.getByText('2026 — 2023')).toBeInTheDocument()
  })

  it('clic « précédentes » pagine vers le passé (state local) et change la plage rendue', () => {
    render(<FicheCalendarObservations journalier={SIX_YEARS} />)
    expect(yearsAttr()).toBe('2026,2025,2024,2023')
    fireEvent.click(btnPrev())
    // 6 années, offset 4 clampé à 2 → fenêtre la plus ancienne.
    expect(yearsAttr()).toBe('2024,2023,2022,2021')
    expect(screen.getByText('2024 — 2021')).toBeInTheDocument()
  })

  it('boutons désactivés aux extrémités (next à offset 0, prev à la dernière page)', () => {
    render(<FicheCalendarObservations journalier={SIX_YEARS} />)
    // offset 0 : on est déjà au plus récent → next OFF, prev ON.
    expect(btnNext()).toBeDisabled()
    expect(btnPrev()).toBeEnabled()
    fireEvent.click(btnPrev())
    // dernière page : prev OFF, next ON.
    expect(btnPrev()).toBeDisabled()
    expect(btnNext()).toBeEnabled()
    fireEvent.click(btnNext())
    expect(yearsAttr()).toBe('2026,2025,2024,2023')
    expect(btnNext()).toBeDisabled()
  })

  it('< 4 années → tout rendu, les deux boutons désactivés', () => {
    render(<FicheCalendarObservations journalier={journalierFor([2023, 2022])} />)
    expect(presentation().getAttribute('data-year-count')).toBe('2')
    expect(btnPrev()).toBeDisabled()
    expect(btnNext()).toBeDisabled()
  })

  it('transmet `onSelect` TEL QUEL à la présentation (clic jour → geste relayé, AC6)', () => {
    const onSelect = vi.fn()
    render(<FicheCalendarObservations journalier={SIX_YEARS} onSelect={onSelect} />)
    fireEvent.click(screen.getByTestId('fire-day-click'))
    expect(onSelect).toHaveBeenCalledWith({ dim: 'date', value: '2024-06-15' })
  })

  it('réinitialise la pagination quand le journalier change (changement de fiche)', () => {
    const { rerender } = render(<FicheCalendarObservations journalier={SIX_YEARS} />)
    fireEvent.click(btnPrev())
    expect(yearsAttr()).toBe('2024,2023,2022,2021')
    // Nouvelle fiche (autre journalier) → offset remis à 0.
    rerender(<FicheCalendarObservations journalier={journalierFor([2030, 2029, 2028, 2027, 2026, 2025])} />)
    expect(yearsAttr()).toBe('2030,2029,2028,2027')
    expect(btnNext()).toBeDisabled()
  })
})
