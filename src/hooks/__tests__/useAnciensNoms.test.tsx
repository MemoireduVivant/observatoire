// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — hook `useAnciensNoms` (story `backlog-recherche-anciens-noms`, AC6).
 *
 * Anti-rebond de 250 ms, rien sous 3 caractères, et surtout la COURSE : deux saisies
 * rapprochées ⇒ seule la réponse de la dernière est retenue, la première est annulée. Sans
 * annulation, la réponse de « lac » arrivée après celle de « lacerta » écraserait la liste.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { AncienNom } from '@/types/espece-catalogue'

vi.mock('@/utils/csvLoader', () => ({ loadAnciensNoms: vi.fn() }))

import { loadAnciensNoms } from '@/utils/csvLoader'
import { useAnciensNoms, ANCIENS_NOMS_DEBOUNCE_MS } from '../useAnciensNoms'

const mockLoad = vi.mocked(loadAnciensNoms)

/** Promesse résolue à la main, qui rejette en `AbortError` si son signal est annulé. */
function differee(signal?: AbortSignal) {
  let resoudre!: (v: AncienNom[]) => void
  const p = new Promise<AncienNom[]>((res, rej) => {
    resoudre = res
    signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))
  })
  return { p, resoudre }
}

beforeEach(() => {
  vi.useFakeTimers()
  mockLoad.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('useAnciensNoms', () => {
  it('moins de 3 caractères ⇒ aucun appel, liste vide', async () => {
    const { result } = renderHook(() => useAnciensNoms('la'))
    await act(async () => { vi.advanceTimersByTime(1000) })
    expect(mockLoad).not.toHaveBeenCalled()
    expect(result.current).toEqual([])
  })

  it('attend l’anti-rebond avant d’appeler, avec la saisie trimée', async () => {
    mockLoad.mockResolvedValue([{ cd_ref: 1, ancien_nom: 'Lacerta muralis' }])
    const { result } = renderHook(() => useAnciensNoms('  Lacerta '))
    await act(async () => { vi.advanceTimersByTime(ANCIENS_NOMS_DEBOUNCE_MS - 1) })
    expect(mockLoad).not.toHaveBeenCalled()
    await act(async () => { vi.advanceTimersByTime(1) })
    expect(mockLoad).toHaveBeenCalledTimes(1)
    expect(mockLoad.mock.calls[0][0]).toBe('Lacerta')
    expect(result.current).toEqual([{ cd_ref: 1, ancien_nom: 'Lacerta muralis' }])
  })

  it('frappes rapprochées sous l’anti-rebond ⇒ un seul appel, pour la dernière saisie', async () => {
    mockLoad.mockResolvedValue([])
    const { rerender } = renderHook(({ q }) => useAnciensNoms(q), { initialProps: { q: 'lac' } })
    await act(async () => { vi.advanceTimersByTime(100) })
    rerender({ q: 'lace' })
    await act(async () => { vi.advanceTimersByTime(100) })
    rerender({ q: 'lacer' })
    await act(async () => { vi.advanceTimersByTime(ANCIENS_NOMS_DEBOUNCE_MS) })
    expect(mockLoad).toHaveBeenCalledTimes(1)
    expect(mockLoad.mock.calls[0][0]).toBe('lacer')
  })

  it('AC6 — course : la réponse tardive de la première saisie est annulée et ignorée', async () => {
    const appels: { q: string; d: ReturnType<typeof differee>; signal?: AbortSignal }[] = []
    mockLoad.mockImplementation((q: string, signal?: AbortSignal) => {
      const d = differee(signal)
      appels.push({ q, d, signal })
      return d.p
    })
    const { result, rerender } = renderHook(({ q }) => useAnciensNoms(q), { initialProps: { q: 'lac' } })
    await act(async () => { vi.advanceTimersByTime(ANCIENS_NOMS_DEBOUNCE_MS) })
    rerender({ q: 'lacerta' })
    await act(async () => { vi.advanceTimersByTime(ANCIENS_NOMS_DEBOUNCE_MS) })

    expect(appels.map((a) => a.q)).toEqual(['lac', 'lacerta'])
    expect(appels[0].signal?.aborted).toBe(true)

    await act(async () => { appels[1].d.resoudre([{ cd_ref: 2, ancien_nom: 'Lacerta viridis' }]) })
    // La première « arrive » après : elle ne doit rien écraser.
    await act(async () => { appels[0].d.resoudre([{ cd_ref: 9, ancien_nom: 'Lacerta vieille' }]) })
    expect(result.current).toEqual([{ cd_ref: 2, ancien_nom: 'Lacerta viridis' }])
  })

  it('revenir sous 3 caractères vide la liste', async () => {
    mockLoad.mockResolvedValue([{ cd_ref: 1, ancien_nom: 'Lacerta muralis' }])
    const { result, rerender } = renderHook(({ q }) => useAnciensNoms(q), { initialProps: { q: 'Lacerta' } })
    await act(async () => { vi.advanceTimersByTime(ANCIENS_NOMS_DEBOUNCE_MS) })
    expect(result.current).toHaveLength(1)
    rerender({ q: 'La' })
    await act(async () => {})
    expect(result.current).toEqual([])
  })

  it('une erreur réseau rend une liste vide, sans throw', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockLoad.mockRejectedValue(new Error('500'))
    const { result } = renderHook(() => useAnciensNoms('Lacerta'))
    await act(async () => { vi.advanceTimersByTime(ANCIENS_NOMS_DEBOUNCE_MS) })
    expect(result.current).toEqual([])
  })

  it('démontage ⇒ requête en vol annulée', async () => {
    let signal: AbortSignal | undefined
    mockLoad.mockImplementation((_q: string, s?: AbortSignal) => { signal = s; return differee(s).p })
    const { unmount } = renderHook(() => useAnciensNoms('Lacerta'))
    await act(async () => { vi.advanceTimersByTime(ANCIENS_NOMS_DEBOUNCE_MS) })
    unmount()
    expect(signal?.aborted).toBe(true)
  })
})
