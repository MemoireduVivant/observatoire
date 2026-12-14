// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { EMPTY_HOVER } from '../store/slices/filtersSlice'
import type { HoverState } from '../types'

export interface UseMirrorHoverOptions<TKey extends string | number> {
  chartType: string
  dataKey: string
  /**
   * Active l'abonnement `hoverState`, les handlers et le rendu miroir.
   * Typiquement `useIsComparisonMode() && mode === 'dashboard'`.
   * Si `false`, le sélecteur retourne `EMPTY_HOVER` (zéro abonnement effectif via Object.is bail-out)
   * et tous les handlers sont des no-ops — strict AC3 de la story 7-25.
   */
  enabled: boolean
  resolveValue: (key: TKey) => number | null
}

export interface UseMirrorHoverResult<TKey extends string | number> {
  mirrorKey: TKey | null
  mirrorValue: number | null
  isLocalHover: boolean
  onLocalEnter: (key: TKey) => void
  onLocalMove: (key: TKey) => void
  onLocalLeave: () => void
}

/**
 * Sélecteur fin Zustand : retourne `hoverState` courant si `enabled` ET `chartType`+`dataKey`
 * matchent, sinon la sentinelle stable `EMPTY_HOVER` (Object.is égalité → bail-out reconciliation).
 */
function makeHoverSelector(enabled: boolean, chartType: string, dataKey: string) {
  if (!enabled) return () => EMPTY_HOVER
  return (s: { hoverState: HoverState }): HoverState => {
    const h = s.hoverState
    return h.chartType === chartType && h.dataKey === dataKey ? h : EMPTY_HOVER
  }
}

/**
 * Hook factorisant la logique d'infobulle miroir entre deux instances de chart
 * en mode comparaison côte-à-côte.
 *
 * - `enabled=false` (mode solo, export-capture, export-fullscreen) : abonnement inerte
 *   (sélecteur retourne EMPTY_HOVER), handlers no-op, miroir jamais rendu.
 * - `enabled=true` : abonnement réactif fin, handlers écrivent dans le store, miroir
 *   apparaît sur le chart paire qui matche `chartType+dataKey`.
 * - `isLocalHover` (state local) supprime le miroir sur le chart-source.
 */
export function useMirrorHover<TKey extends string | number>(
  opts: UseMirrorHoverOptions<TKey>,
): UseMirrorHoverResult<TKey> {
  const { chartType, dataKey, enabled, resolveValue } = opts

  const setHoverState = useAppStore(s => s.setHoverState)
  const clearHoverState = useAppStore(s => s.clearHoverState)
  const selector = useMemo(
    () => makeHoverSelector(enabled, chartType, dataKey),
    [enabled, chartType, dataKey],
  )
  const matchedHover = useAppStore(selector)

  const [isLocalHover, setIsLocalHover] = useState(false)
  // Ref pour les cleanups d'effet (unmount, transition enabled→false)
  const isLocalHoverRef = useRef(false)
  isLocalHoverRef.current = isLocalHover

  const onLocalEnter = useCallback((key: TKey) => {
    if (!enabled) return
    setIsLocalHover(true)
    const current = useAppStore.getState().hoverState
    if (current.chartType === chartType && current.dataKey === dataKey && current.value === key) return
    setHoverState({ chartType, dataKey, value: key })
  }, [enabled, chartType, dataKey, setHoverState])

  const onLocalMove = useCallback((key: TKey) => {
    if (!enabled) return
    if (!isLocalHoverRef.current) setIsLocalHover(true)
    const current = useAppStore.getState().hoverState
    if (current.chartType === chartType && current.dataKey === dataKey && current.value === key) return
    setHoverState({ chartType, dataKey, value: key })
  }, [enabled, chartType, dataKey, setHoverState])

  const onLocalLeave = useCallback(() => {
    if (!isLocalHoverRef.current) return
    setIsLocalHover(false)
    const current = useAppStore.getState().hoverState
    if (current.chartType === chartType && current.dataKey === dataKey) {
      clearHoverState()
    }
  }, [chartType, dataKey, clearHoverState])

  // Cleanup au unmount OU à la transition enabled→false : si on tient encore le hover
  // global, le clear pour ne pas laisser d'état fantôme dans le store (P2 + P3).
  useEffect(() => {
    return () => {
      if (!isLocalHoverRef.current) return
      const current = useAppStore.getState().hoverState
      if (current.chartType === chartType && current.dataKey === dataKey) {
        clearHoverState()
      }
    }
  }, [enabled, chartType, dataKey, clearHoverState])

  // Reset isLocalHover quand l'enabled flip à false (le hook redevient inerte)
  useEffect(() => {
    if (!enabled && isLocalHover) setIsLocalHover(false)
  }, [enabled, isLocalHover])

  const mirrorKey =
    enabled && !isLocalHover && matchedHover !== EMPTY_HOVER && matchedHover.value !== null
      ? (matchedHover.value as TKey)
      : null

  const mirrorValue = mirrorKey !== null ? resolveValue(mirrorKey) : null

  return {
    mirrorKey,
    mirrorValue,
    isLocalHover,
    onLocalEnter,
    onLocalMove,
    onLocalLeave,
  }
}
