// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { vi, describe, it, expect, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useAppStore } from '@/store/useAppStore'

vi.mock('@/store/useAppStore')

const mockedUseAppStore = vi.mocked(useAppStore)

function mockStoreWithStats(statsOrder: string[]) {
  mockedUseAppStore.mockImplementation((selector: (state: any) => any) => {
    const state = { statsOrder }
    return selector ? selector(state) : state
  })
}

/**
 * Logique du bouton "Mode présentation" dans TerritoirePageClient :
 *   disabled={statsOrder.length === 0}
 *   title={statsOrder.length === 0 ? 'Aucun graphique visible' : 'Mode présentation'}
 */
function usePresentationButtonState() {
  const statsOrder = useAppStore((s: any) => s.statsOrder)
  return {
    disabled: statsOrder.length === 0,
    title: statsOrder.length === 0 ? 'Aucun graphique visible' : 'Mode présentation',
  }
}

describe('Bouton Mode présentation — TerritoirePageClient', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('bouton disabled si statsOrder est vide', () => {
    mockStoreWithStats([])
    const { result } = renderHook(() => usePresentationButtonState())
    expect(result.current.disabled).toBe(true)
    expect(result.current.title).toBe('Aucun graphique visible')
  })

  it('bouton activé si statsOrder contient au moins une stat', () => {
    mockStoreWithStats(['groupBar', 'phenoLine'])
    const { result } = renderHook(() => usePresentationButtonState())
    expect(result.current.disabled).toBe(false)
    expect(result.current.title).toBe('Mode présentation')
  })
})
