// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { renderHook } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { useMobileInitialCollapse } from '../useMobileInitialCollapse'

describe('useMobileInitialCollapse', () => {
  it('isMobile=true au mount → setIsOpen(false) appelé une fois', () => {
    const setIsOpen = vi.fn()
    renderHook(() => useMobileInitialCollapse(true, setIsOpen))

    expect(setIsOpen).toHaveBeenCalledTimes(1)
    expect(setIsOpen).toHaveBeenCalledWith(false)
  })

  it('isMobile=false au mount → setIsOpen jamais appelé', () => {
    const setIsOpen = vi.fn()
    renderHook(() => useMobileInitialCollapse(false, setIsOpen))

    expect(setIsOpen).not.toHaveBeenCalled()
  })

  it('isMobile passe false → true post-mount → setIsOpen(false) une seule fois', () => {
    const setIsOpen = vi.fn()
    const { rerender } = renderHook(({ mobile }) => useMobileInitialCollapse(mobile, setIsOpen), {
      initialProps: { mobile: false },
    })
    expect(setIsOpen).not.toHaveBeenCalled()

    rerender({ mobile: true })
    expect(setIsOpen).toHaveBeenCalledTimes(1)

    // Bascule rapide false → true ne re-collapse plus (flag one-shot)
    rerender({ mobile: false })
    rerender({ mobile: true })
    expect(setIsOpen).toHaveBeenCalledTimes(1)
  })
})
