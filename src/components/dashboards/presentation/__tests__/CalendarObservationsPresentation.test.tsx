// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-6 AC2/AC3/AC13 — `<CalendarObservationsPresentation>` props-only (@nivo/calendar).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59'] }))

interface Captured { data: any; onClick?: (d: any, e: any) => void; tooltip: any; monthLegend?: (annee: number, mois: number, date: Date) => string }
const all: Captured[] = []
vi.mock('@nivo/calendar', () => ({
  ResponsiveCalendar: (props: Captured) => { all.push(props); return <div data-testid="calendar" /> },
}))

import CalendarObservationsPresentation from '../CalendarObservationsPresentation'

const YEARS = [{ year: 2020, from: '2020-01-01', to: '2020-12-31', isCurrent: false }]
const DATA = [{ day: '2020-03-15', value: 42 }]

function makeEvent() {
  const attrs = new Set<string>()
  return {
    currentTarget: {
      hasAttribute: (a: string) => attrs.has(a),
      setAttribute: (a: string) => attrs.add(a),
      removeAttribute: (a: string) => attrs.delete(a),
    },
  }
}

describe('CalendarObservationsPresentation', () => {
  beforeEach(() => { all.length = 0 })

  it('rend un calendrier par fenêtre annuelle (props-only)', () => {
    render(<CalendarObservationsPresentation years={YEARS} data={DATA} metric="obs" />)
    expect(all.length).toBe(1)
    expect(all[0].data).toEqual([{ day: '2020-03-15', value: 42 }])
  })

  // backlog-mobile-3 (AC6) — le défaut Nivo `timeFormat('%b')` écrit « Feb, Apr, May ».
  it('les mois s\'écrivent en français (monthLegend, mois 0 à 11)', () => {
    render(<CalendarObservationsPresentation years={YEARS} data={DATA} metric="obs" />)
    const legende = all[0].monthLegend!
    expect(legende(2024, 1, new Date(2024, 1, 1))).toBe('Fév')
    expect(legende(2024, 7, new Date(2024, 7, 1))).toBe('Août')
    expect(Array.from({ length: 12 }, (_, m) => legende(2024, m, new Date(2024, m, 1))).join(' '))
      .toBe('Jan Fév Mar Avr Mai Juin Juil Août Sep Oct Nov Déc')
  })

  it('sans onSelect : onClick absent (affordance gated)', () => {
    render(<CalendarObservationsPresentation years={YEARS} data={DATA} metric="obs" />)
    expect(all[0].onClick).toBeUndefined()
  })

  it('clic jour → {dim:date}', () => {
    const onSelect = vi.fn()
    render(<CalendarObservationsPresentation years={YEARS} data={DATA} metric="obs" onSelect={onSelect} />)
    all[0].onClick!({ day: '2020-03-15' }, makeEvent())
    expect(onSelect).toHaveBeenCalledWith({ dim: 'date', value: '2020-03-15' })
  })
})
