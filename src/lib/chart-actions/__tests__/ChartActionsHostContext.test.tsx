// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Context + hook `useChartActionsHost` (story 19-9, T2 — AC4-5, AC18).
 * Throw hors Provider (parité `useFicheStore`) ; lecture OK sous Provider.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import {
  ChartActionsHostProvider,
  useChartActionsHost,
} from '../ChartActionsHostContext'
import type { ChartActionsHost } from '../chartActionsHost'

const STUB_HOST: ChartActionsHost = {
  world: 'territoire',
  isEnabled: () => true,
  getExportCardMeta: () => ({
    title: 'T',
    subjectLine: 'Zone',
    subjectName: 'Zone',
    footerLabel: 'Org · Zone',
  }),
  setRenderMode: () => {},
}

describe('useChartActionsHost — throw hors Provider (AC18)', () => {
  it('throw avec message explicite quand monté hors Provider', () => {
    expect(() => renderHook(() => useChartActionsHost())).toThrow(
      /useChartActionsHost doit être utilisé sous un ChartActionsHostProvider/,
    )
  })

  it('retourne l\'instance injectée quand monté sous Provider', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(ChartActionsHostProvider, { value: STUB_HOST }, children)
    const { result } = renderHook(() => useChartActionsHost(), { wrapper })
    expect(result.current).toBe(STUB_HOST)
    expect(result.current.world).toBe('territoire')
  })
})
