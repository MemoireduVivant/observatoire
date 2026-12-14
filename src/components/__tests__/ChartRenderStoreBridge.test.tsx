// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Non-régression du pont store→mode territoire (story 19-6, AC22). Prouve que retirer le repli
 * hybride de `ChartRenderContext` (AC12) n'a PAS régressé la capture PNG/PDF live : le mode est
 * désormais alimenté par `<ChartRenderStoreBridge>` (qui lit `useAppStore.chartRenderMode`) au
 * lieu du repli supprimé. AUCUNE assertion sur les pixels — on asserte le MODE LU.
 */
import React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import ChartRenderStoreBridge from '../ChartRenderStoreBridge'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { useAppStore } from '@/store/useAppStore'

function ModeProbe() {
  const { mode } = useChartRenderMode()
  return <div data-testid="mode">{mode}</div>
}

afterEach(() => {
  act(() => {
    useAppStore.getState().setChartRenderMode('dashboard')
  })
})

describe('ChartRenderStoreBridge (story 19-6, AC22) — pont store→mode territoire', () => {
  it('sous le pont, au repos : le consommateur lit le mode du store (dashboard)', () => {
    act(() => {
      useAppStore.getState().setChartRenderMode('dashboard')
    })
    render(
      <ChartRenderStoreBridge>
        <ModeProbe />
      </ChartRenderStoreBridge>,
    )
    expect(screen.getByTestId('mode').textContent).toBe('dashboard')
  })

  it('sous le pont : bascule en export-capture quand le store flippe (capture live à parité AC14/AC15)', () => {
    render(
      <ChartRenderStoreBridge>
        <ModeProbe />
      </ChartRenderStoreBridge>,
    )
    act(() => {
      useAppStore.getState().setChartRenderMode('export-capture')
    })
    expect(screen.getByTestId('mode').textContent).toBe('export-capture')
  })

  it('témoin inverse : SANS pont, le consommateur lit dashboard même quand le store est en capture', () => {
    // Prouve que le repli store de `ChartRenderContext` a bien été REMPLACÉ (pas seulement
    // supprimé) : hors Provider, `useChartRenderMode` lit le défaut contexte, plus le store.
    act(() => {
      useAppStore.getState().setChartRenderMode('export-capture')
    })
    render(<ModeProbe />)
    expect(screen.getByTestId('mode').textContent).toBe('dashboard')
  })
})
