// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useOverlayTooltip } from '../useRepresentationChrome'

/**
 * Story 23-1 (AC7) — chrome de socle : gestion d'état + positionnement du tooltip overlay.
 * Pur (pas de store, pas de DOM lu ici : le `rect` de la vue est injecté). Générique sur
 * le payload du nœud (`string` en test).
 */
describe('useOverlayTooltip', () => {
  it('tooltip null au départ', () => {
    const { result } = renderHook(() => useOverlayTooltip<string>())
    expect(result.current.tooltip).toBeNull()
  })

  it('positionne au curseur, sans flip loin des bords', () => {
    const { result } = renderHook(() =>
      useOverlayTooltip<string>({ cursorOffset: 14, estWidth: 260, estHeight: 150 }),
    )
    act(() => result.current.positionTooltip('node-A', 10, 20, { left: 0, top: 0, width: 1000, height: 1000 }))
    expect(result.current.tooltip).toEqual({ node: 'node-A', x: 10, y: 20, flipX: false, flipY: false })
  })

  it('soustrait l’origine du rect (left/top) pour des coords relatives', () => {
    const { result } = renderHook(() => useOverlayTooltip<string>())
    act(() => result.current.positionTooltip('n', 50, 60, { left: 30, top: 40, width: 1000, height: 1000 }))
    expect(result.current.tooltip?.x).toBe(20)
    expect(result.current.tooltip?.y).toBe(20)
  })

  it('flipX/flipY quand la place restante < empreinte (près du coin bas-droit)', () => {
    const { result } = renderHook(() =>
      useOverlayTooltip<string>({ cursorOffset: 14, estWidth: 260, estHeight: 150 }),
    )
    act(() => result.current.positionTooltip('n', 95, 95, { left: 0, top: 0, width: 100, height: 100 }))
    expect(result.current.tooltip?.flipX).toBe(true)
    expect(result.current.tooltip?.flipY).toBe(true)
  })

  it('rect null → no-op (aucun tooltip posé)', () => {
    const { result } = renderHook(() => useOverlayTooltip<string>())
    act(() => result.current.positionTooltip('n', 10, 10, null))
    expect(result.current.tooltip).toBeNull()
  })

  it('clearTooltip remet à null', () => {
    const { result } = renderHook(() => useOverlayTooltip<string>())
    act(() => result.current.positionTooltip('n', 10, 10, { left: 0, top: 0, width: 500, height: 500 }))
    expect(result.current.tooltip).not.toBeNull()
    act(() => result.current.clearTooltip())
    expect(result.current.tooltip).toBeNull()
  })
})
