// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { renderHook, waitFor, act } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { useAbortableLoad } from '../useAbortableLoad'

describe('useAbortableLoad', () => {
  it('resolve → data set, isLoading=false, error=null', async () => {
    const payload = { foo: 'bar' }
    const loader = vi.fn(async () => payload)

    const { result } = renderHook(() => useAbortableLoad(loader, []))

    expect(result.current.isLoading).toBe(true)
    expect(result.current.data).toBeNull()

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(result.current.data).toEqual(payload)
    expect(result.current.error).toBeNull()
    expect(loader).toHaveBeenCalledTimes(1)
    expect(loader.mock.calls[0]?.[0]).toBeInstanceOf(AbortSignal)
  })

  it('unmount avant resolve → state final figé (data=null, isLoading=true) + signal aborted', async () => {
    let resolveLoader: ((value: { ok: true }) => void) | undefined
    const abortHandler = vi.fn()
    const loader = vi.fn(
      (signal: AbortSignal) =>
        new Promise<{ ok: true }>((resolve, reject) => {
          resolveLoader = resolve
          signal.addEventListener('abort', () => {
            abortHandler()
            reject(new DOMException('aborted', 'AbortError'))
          })
        }),
    )

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const { result, unmount } = renderHook(() => useAbortableLoad(loader, []))

    expect(result.current.isLoading).toBe(true)
    expect(result.current.data).toBeNull()

    unmount()

    // Le cleanup déclenche controller.abort() → handler appelé.
    expect(abortHandler).toHaveBeenCalledTimes(1)

    // Resolve après l'unmount — ne doit pas trigger setState (signal aborted).
    await act(async () => {
      resolveLoader?.({ ok: true })
      await Promise.resolve()
      await Promise.resolve()
    })

    // Verrou comportemental : aucun setState post-unmount.
    expect(result.current.data).toBeNull()
    expect(result.current.isLoading).toBe(true)
    expect(result.current.error).toBeNull()
    expect(consoleErrorSpy).not.toHaveBeenCalled()
    consoleErrorSpy.mockRestore()
  })

  it('reject → error set, data=null, isLoading=false', async () => {
    const failure = new Error('boom')
    const loader = vi.fn(async () => {
      throw failure
    })

    const { result } = renderHook(() => useAbortableLoad(loader, []))

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(result.current.error).toBe(failure)
    expect(result.current.data).toBeNull()
  })

  it('AbortError du loader → silencé (error=null, isLoading=false, data=null)', async () => {
    const loader = vi.fn(async () => {
      throw new DOMException('aborted', 'AbortError')
    })

    const { result } = renderHook(() => useAbortableLoad(loader, []))

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(result.current.error).toBeNull()
    expect(result.current.data).toBeNull()
  })

  it('throw synchrone du loader → error set, isLoading=false (pas d\'error boundary)', async () => {
    const failure = new Error('sync boom')
    const loader = vi.fn((_signal: AbortSignal) => {
      throw failure
    })

    const { result } = renderHook(() => useAbortableLoad(loader as never, []))

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(result.current.error).toBe(failure)
    expect(result.current.data).toBeNull()
  })

  it('reject non-Error (objet structuré) → wrappé avec cause préservée', async () => {
    const rawErr = { code: 500, message: 'bad' }
    const loader = vi.fn(async () => {
      throw rawErr
    })

    const { result } = renderHook(() => useAbortableLoad(loader, []))

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    const err = result.current.error
    expect(err).toBeInstanceOf(Error)
    expect(err?.message).toBe('Loader threw a non-Error value')
    expect((err as { cause?: unknown })?.cause).toBe(rawErr)
  })
})
