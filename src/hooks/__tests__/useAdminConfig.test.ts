// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { useAdminConfig } from '../useAdminConfig'

describe('useAdminConfig', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ updated_at: new Date() }),
    }))
  })

  it('isSaving(key) retourne false initialement', () => {
    const { result } = renderHook(() => useAdminConfig())
    expect(result.current.isSaving('editorial')).toBe(false)
    expect(result.current.isSaving('logo')).toBe(false)
    expect(result.current.isSaving('theme')).toBe(false)
  })

  it('isSaving(key) retourne true pendant la sauvegarde, false après', async () => {
    let resolve!: (v: unknown) => void
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(r => { resolve = r })))

    const { result } = renderHook(() => useAdminConfig())

    act(() => {
      result.current.save('editorial', {})
    })

    expect(result.current.isSaving('editorial')).toBe(true)

    await act(async () => {
      resolve({ ok: true, json: () => Promise.resolve({ updated_at: new Date() }) })
    })

    expect(result.current.isSaving('editorial')).toBe(false)
  })

  it('isSaving(autreKey) reste false pendant la sauvegarde d\'une autre clé', async () => {
    let resolve!: (v: unknown) => void
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(r => { resolve = r })))

    const { result } = renderHook(() => useAdminConfig())

    act(() => {
      result.current.save('editorial', {})
    })

    expect(result.current.isSaving('editorial')).toBe(true)
    expect(result.current.isSaving('logo')).toBe(false)
    expect(result.current.isSaving('theme')).toBe(false)

    await act(async () => {
      resolve({ ok: true, json: () => Promise.resolve({ updated_at: new Date() }) })
    })
  })

  it('double-clic sur la même clé : second appel retourne null immédiatement', async () => {
    const { result } = renderHook(() => useAdminConfig())
    let secondResult: unknown

    await act(async () => {
      result.current.save('editorial', {}) // premier appel, non attendu
      secondResult = await result.current.save('editorial', {}) // second appel immédiat
    })

    expect(secondResult).toBeNull()
  })
})
