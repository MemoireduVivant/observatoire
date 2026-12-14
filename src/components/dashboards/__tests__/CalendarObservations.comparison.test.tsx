// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import CalendarObservations from '../CalendarObservations'
import type { CalendarDay } from '../../../types'
import type { TerritoireCalendarPayload } from '@/utils/csvLoader'
import { createMockStoreState } from '@/test/mockStore'

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

// Story A5 — le loader rend désormais `{ days, degrade? }` : le tableau nu ne pouvait pas
// distinguer « aucune observation » d'un territoire trop volumineux.
const mockLoadCalendar = vi.fn<(...args: unknown[]) => Promise<TerritoireCalendarPayload>>()

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn((selector: (s: Record<string, unknown>) => unknown) =>
    selector(createMockStoreState({ activeTerritoireType: 'com' }))
  ),
}))

vi.mock('../../../utils/csvLoader', () => ({
  loadTerritoireCalendar: (...args: unknown[]) => mockLoadCalendar(...args),
}))

vi.mock('../../../hooks/useChartRamp', () => ({
  useChartRamp: () => ['#2d5016', '#4a7c59'],
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type TooltipArg = { day: string; value: string; color: string }
type TooltipFn = (args: TooltipArg) => React.ReactElement | null
let capturedTooltip: TooltipFn | null = null

vi.mock('@nivo/calendar', () => ({
  ResponsiveCalendar: ({ tooltip }: { tooltip: TooltipFn }) => {
    capturedTooltip = tooltip
    return <div data-testid="calendar" />
  },
}))

const todayYear = new Date().getFullYear()
const sampleData: CalendarDay[] = [{ day: `${todayYear}-03-15`, value: 42 }]
const compData: CalendarDay[] = [{ day: `${todayYear}-03-15`, value: 17 }]

describe('CalendarObservations — tooltip miroir comparaison', () => {
  it('rend le tooltip en mode dashboard sans branche comparison', async () => {
    capturedTooltip = null
    mockLoadCalendar.mockReset()
    mockLoadCalendar.mockResolvedValue({ days: sampleData })
    render(<CalendarObservations codeZone="80021" />)
    await waitFor(() => expect(screen.getAllByTestId('calendar').length).toBeGreaterThan(0))
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!({ day: `${todayYear}-03-15`, value: '42', color: '#2d5016' })!)
    expect(out.container.textContent).toContain('mars')
    expect(out.container.textContent).not.toContain('Amiens')
  })

  it('rend le tooltip avec branche comparison quand comparisonCode présent', async () => {
    capturedTooltip = null
    mockLoadCalendar.mockReset()
    mockLoadCalendar.mockImplementation((_type: string, code: string) =>
      Promise.resolve({ days: code === '80021' ? sampleData : compData })
    )
    render(
      <CalendarObservations
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getAllByTestId('calendar').length).toBeGreaterThan(0))
    // Laisser le useEffect comparison se résoudre
    await waitFor(() => expect(mockLoadCalendar).toHaveBeenCalledWith('com', '80016', 'obs', expect.any(AbortSignal)))
    expect(capturedTooltip).not.toBeNull()
    const out = render(capturedTooltip!({ day: `${todayYear}-03-15`, value: '42', color: '#2d5016' })!)
    expect(out.container.textContent).toContain('Abbeville')
    expect(out.container.textContent).toContain('Amiens')
  })
})
