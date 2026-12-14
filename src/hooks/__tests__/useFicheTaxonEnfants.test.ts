// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — hook `useFicheTaxonEnfants` (Story prep-postepic17-8, AC-8.9).
 *
 * Vérifie : fetch mount-once `/enfants/` (slash final anti-308) ; rang/cdRef null
 * → pas de fetch ; abort au unmount ; réseau KO / réponse non-ok → `enfants: []`
 * gracieux (jamais d'erreur propagée).
 */
import { renderHook, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { useFicheTaxonEnfants } from '../useFicheTaxonEnfants'

const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

function makeResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as unknown as Response
}

beforeEach(() => { mockFetch.mockReset() })

describe('useFicheTaxonEnfants', () => {
  it('fetch mount-once /enfants/ (slash final) et expose la liste', async () => {
    const enfants = [{ nom: 'Passeriformes', cdRef: 3000, nbObs: 5000, nbEspeces: 120 }]
    mockFetch.mockResolvedValue(makeResponse({ enfants }))

    const { result } = renderHook(() => useFicheTaxonEnfants('classe', 185961))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.enfants).toEqual(enfants)
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(mockFetch.mock.calls[0][0]).toBe('/api/taxons/classe/185961/enfants/')
  })

  it('rang/cdRef null → aucun fetch, liste vide', () => {
    const { result } = renderHook(() => useFicheTaxonEnfants(null, null))
    expect(mockFetch).not.toHaveBeenCalled()
    expect(result.current.enfants).toEqual([])
    expect(result.current.loading).toBe(false)
  })

  it('réponse non-ok → enfants [] gracieux (pas d’erreur)', async () => {
    mockFetch.mockResolvedValue(makeResponse({}, 500))
    const { result } = renderHook(() => useFicheTaxonEnfants('classe', 185961))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.enfants).toEqual([])
  })

  it('réseau KO → enfants [] gracieux', async () => {
    mockFetch.mockRejectedValue(new Error('network down'))
    const { result } = renderHook(() => useFicheTaxonEnfants('ordre', 3000))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.enfants).toEqual([])
  })

  it('abort au unmount (AbortController)', async () => {
    const abortSpy = vi.fn()
    mockFetch.mockImplementation((_url: string, opts: { signal: AbortSignal }) => {
      opts.signal.addEventListener('abort', abortSpy)
      return new Promise(() => {}) // jamais résolu
    })
    const { unmount } = renderHook(() => useFicheTaxonEnfants('classe', 185961))
    unmount()
    expect(abortSpy).toHaveBeenCalled()
  })
})
