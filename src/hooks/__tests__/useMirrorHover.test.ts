// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useMirrorHover } from '../useMirrorHover'
import { useAppStore } from '../../store/useAppStore'

const initialHoverState = useAppStore.getState().hoverState

afterEach(() => {
  // Reset hoverState entre les tests
  act(() => {
    useAppStore.getState().clearHoverState()
  })
})

describe('useMirrorHover', () => {
  it('renvoie mirrorKey=null tant que personne ne hover', () => {
    const { result } = renderHook(() =>
      useMirrorHover<number>({
        chartType: 'line',
        dataKey: 'month',
        enabled: true,
        resolveValue: (key) => key * 10,
      }),
    )
    expect(result.current.mirrorKey).toBeNull()
    expect(result.current.mirrorValue).toBeNull()
    expect(result.current.isLocalHover).toBe(false)
  })

  it('met à jour mirrorKey/mirrorValue quand un autre chart hover (chartType+dataKey matchent)', () => {
    const { result } = renderHook(() =>
      useMirrorHover<number>({
        chartType: 'line',
        dataKey: 'month',
        enabled: true,
        resolveValue: (key) => (key === 6 ? 42 : null),
      }),
    )

    act(() => {
      useAppStore.getState().setHoverState({ chartType: 'line', dataKey: 'month', value: 6 })
    })

    expect(result.current.mirrorKey).toBe(6)
    expect(result.current.mirrorValue).toBe(42)
  })

  it('mirrorKey est null quand isLocalHover devient true (le chart-source n’affiche pas son propre miroir)', () => {
    const { result } = renderHook(() =>
      useMirrorHover<number>({
        chartType: 'line',
        dataKey: 'month',
        enabled: true,
        resolveValue: () => 99,
      }),
    )

    act(() => {
      result.current.onLocalEnter(3)
    })

    expect(result.current.isLocalHover).toBe(true)
    expect(result.current.mirrorKey).toBeNull()
    expect(result.current.mirrorValue).toBeNull()
  })

  it('mirrorValue est null quand resolveValue retourne null (clé absente du dataset local) — mirrorKey reste signalé', () => {
    const { result } = renderHook(() =>
      useMirrorHover<number>({
        chartType: 'line',
        dataKey: 'month',
        enabled: true,
        resolveValue: () => null,
      }),
    )

    act(() => {
      useAppStore.getState().setHoverState({ chartType: 'line', dataKey: 'month', value: 8 })
    })

    expect(result.current.mirrorKey).toBe(8)
    expect(result.current.mirrorValue).toBeNull()
  })

  it('sélecteur fin : ne re-render pas quand hoverState change pour un autre chartType', () => {
    let renders = 0
    const { result } = renderHook(() => {
      renders++
      return useMirrorHover<number>({
        chartType: 'line',
        dataKey: 'month',
        enabled: true,
        resolveValue: (k) => k,
      })
    })

    const beforeRenders = renders
    expect(result.current.mirrorKey).toBeNull()

    // Hover sur un chart de type différent — doit être ignoré
    act(() => {
      useAppStore.getState().setHoverState({ chartType: 'bar', dataKey: 'year', value: 2020 })
    })

    // Pas de re-render attendu (sélecteur retourne EMPTY_HOVER stable)
    expect(renders).toBe(beforeRenders)
    expect(result.current.mirrorKey).toBeNull()

    // Second changement non matchant — toujours pas de re-render
    act(() => {
      useAppStore.getState().setHoverState({ chartType: 'bar', dataKey: 'year', value: 2021 })
    })
    expect(renders).toBe(beforeRenders)
  })

  it('AC5 — non-régression : un consommateur d’un autre dataKey ne re-render pas quand setHoverState change', () => {
    let renders = 0
    renderHook(() => {
      renders++
      return useMirrorHover<number>({
        chartType: 'line',
        dataKey: 'month',
        enabled: true,
        resolveValue: () => 1,
      })
    })
    const before = renders

    // Plusieurs setHoverState successifs sur des dataKey/chartType différents
    act(() => {
      useAppStore.getState().setHoverState({ chartType: 'line', dataKey: 'year', value: 2020 })
    })
    act(() => {
      useAppStore.getState().setHoverState({ chartType: 'bar', dataKey: 'year-obs', value: 2021 })
    })
    act(() => {
      useAppStore.getState().setHoverState({ chartType: 'bar', dataKey: 'year-richesse', value: 2022 })
    })

    expect(renders).toBe(before)
  })

  it('onLocalLeave réinitialise isLocalHover et clear le store hoverState', () => {
    const { result } = renderHook(() =>
      useMirrorHover<number>({
        chartType: 'line',
        dataKey: 'month',
        enabled: true,
        resolveValue: () => 1,
      }),
    )

    act(() => {
      result.current.onLocalEnter(5)
    })
    expect(result.current.isLocalHover).toBe(true)
    expect(useAppStore.getState().hoverState.value).toBe(5)

    act(() => {
      result.current.onLocalLeave()
    })
    expect(result.current.isLocalHover).toBe(false)
    expect(useAppStore.getState().hoverState).toEqual(initialHoverState)
  })

  it('AC3 — enabled=false : aucun handler n\'écrit dans le store, mirrorKey toujours null', () => {
    const { result } = renderHook(() =>
      useMirrorHover<number>({
        chartType: 'line',
        dataKey: 'month',
        enabled: false,
        resolveValue: () => 99,
      }),
    )

    act(() => {
      result.current.onLocalEnter(5)
    })
    expect(result.current.isLocalHover).toBe(false)
    expect(useAppStore.getState().hoverState).toEqual(initialHoverState)

    // Même un setHoverState externe matchant n'active pas le miroir
    act(() => {
      useAppStore.getState().setHoverState({ chartType: 'line', dataKey: 'month', value: 5 })
    })
    expect(result.current.mirrorKey).toBeNull()
    expect(result.current.mirrorValue).toBeNull()
  })

  it('P5 — onLocalMove : pas de setHoverState dispatché si la valeur est inchangée', () => {
    const { result } = renderHook(() =>
      useMirrorHover<number>({
        chartType: 'line',
        dataKey: 'month',
        enabled: true,
        resolveValue: (k) => k,
      }),
    )

    let dispatches = 0
    const unsub = useAppStore.subscribe((state, prev) => {
      if (state.hoverState !== prev.hoverState) dispatches++
    })

    act(() => {
      result.current.onLocalMove(7)
    })
    expect(dispatches).toBe(1)

    // Re-call avec la même valeur — pas de nouveau dispatch
    act(() => {
      result.current.onLocalMove(7)
    })
    act(() => {
      result.current.onLocalMove(7)
    })
    expect(dispatches).toBe(1)

    // Changement de valeur → 1 dispatch supplémentaire
    act(() => {
      result.current.onLocalMove(8)
    })
    expect(dispatches).toBe(2)

    unsub()
  })

  it('P2 — cleanup au unmount : si le hook tient le hover global, le store est clear', () => {
    const { result, unmount } = renderHook(() =>
      useMirrorHover<number>({
        chartType: 'line',
        dataKey: 'month',
        enabled: true,
        resolveValue: () => 1,
      }),
    )

    act(() => {
      result.current.onLocalEnter(4)
    })
    expect(useAppStore.getState().hoverState.value).toBe(4)

    unmount()
    expect(useAppStore.getState().hoverState).toEqual(initialHoverState)
  })
})
