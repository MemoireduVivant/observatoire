// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — hook `useTaxonMedia` + helper pur `mediaUrl` (story 13-5, T1).
 *
 * Mock global `fetch` via `vi.stubGlobal`. Couvre : repos (cible null), fetch
 * espèce vs taxon (bonne route), payload `{ photos: [] }` → état vide, route en
 * erreur → état error, abort au unmount. Miroir de `useRepartition.test.tsx`.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useTaxonMedia, mediaUrl, type MediaTarget } from '../useTaxonMedia'
import type { MediaPhoto } from '@/lib/taxonMedia'

const PHOTO: MediaPhoto = {
  url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1/medium.jpg',
  license: 'cc-by-nc',
  attribution: '(c) Jean Dupont',
  author: 'Jean Dupont',
  source_url: 'https://www.inaturalist.org/photos/1',
}

function jsonResponse(body: unknown, ok = true, status = 200) {
  return Promise.resolve({
    ok,
    status,
    json: () => Promise.resolve(body),
  } as Response)
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('mediaUrl — pure', () => {
  it('route espèce', () => {
    expect(mediaUrl({ kind: 'espece', cdRef: 60585 })).toBe('/api/especes/60585/media/')
  })
  it('route taxon supra', () => {
    expect(mediaUrl({ kind: 'taxon', rang: 'famille', cdRef: 99 })).toBe('/api/taxons/famille/99/media/')
  })
})

describe('useTaxonMedia — repos', () => {
  it('ne fetch pas et reste au repos quand la cible est null', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useTaxonMedia(null))
    expect(result.current.loading).toBe(false)
    expect(result.current.photos).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('useTaxonMedia — fetch', () => {
  it('charge les photos espèce', async () => {
    const fetchMock = vi.fn(() => jsonResponse({ photos: [PHOTO] }))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useTaxonMedia({ kind: 'espece', cdRef: 60585 }))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(fetchMock).toHaveBeenCalledWith('/api/especes/60585/media/', expect.anything())
    expect(result.current.photos).toHaveLength(1)
    expect(result.current.photos[0].url).toBe(PHOTO.url)
    expect(result.current.error).toBeNull()
  })

  it('charge les photos taxon supra (route espèce représentative)', async () => {
    const fetchMock = vi.fn(() => jsonResponse({ photos: [PHOTO, { ...PHOTO, url: 'u2' }] }))
    vi.stubGlobal('fetch', fetchMock)

    const target: MediaTarget = { kind: 'taxon', rang: 'classe', cdRef: 200 }
    const { result } = renderHook(() => useTaxonMedia(target))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(fetchMock).toHaveBeenCalledWith('/api/taxons/classe/200/media/', expect.anything())
    expect(result.current.photos).toHaveLength(2)
  })

  it('payload vide → état vide non crashant (fallback 42P01)', async () => {
    const fetchMock = vi.fn(() => jsonResponse({ photos: [] }))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useTaxonMedia({ kind: 'espece', cdRef: 1 }))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.photos).toEqual([])
    expect(result.current.error).toBeNull()
  })

  it('route en erreur → état error, photos vides', async () => {
    const fetchMock = vi.fn(() => jsonResponse({ error: 'boom' }, false, 500))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useTaxonMedia({ kind: 'espece', cdRef: 1 }))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).not.toBeNull()
    expect(result.current.photos).toEqual([])
  })

  it('abort au unmount (pas de setState après démontage)', async () => {
    let abortSignal: AbortSignal | undefined
    const fetchMock = vi.fn((_url: string, opts: { signal: AbortSignal }) => {
      abortSignal = opts.signal
      return new Promise<Response>(() => {}) // jamais résolu
    })
    vi.stubGlobal('fetch', fetchMock)

    const { unmount } = renderHook(() => useTaxonMedia({ kind: 'espece', cdRef: 1 }))
    expect(abortSignal?.aborted).toBe(false)
    unmount()
    expect(abortSignal?.aborted).toBe(true)
  })
})
