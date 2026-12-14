// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — hook `useEnfantsMedia` + helper pur `enfantsMediaUrl` (story 18-24, T1).
 *
 * Miroir strict de `useTaxonMedia.test.tsx` (mock global `fetch` via `vi.stubGlobal`).
 * Couvre : URL pure, repos (cible null → pas de fetch), résolution du contrat 18-23
 * (`{ especes, nbEspecesTotal }` → camelCase peuplé, eager `loading`), payload vide /
 * HTTP !ok / `especes` non-array → dégradation `{ especes: [], nbEspecesTotal: 0 }`,
 * abort au unmount (pas de setState après démontage).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import {
  useEnfantsMedia,
  enfantsMediaUrl,
  type EnfantsMediaTarget,
} from '../useEnfantsMedia'
import type { MediaPhoto } from '@/lib/taxonMedia'

const PHOTO: MediaPhoto = {
  url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1/medium.jpg',
  license: 'cc-by-nc',
  attribution: '(c) Jean Dupont',
  author: 'Jean Dupont',
  source_url: 'https://www.inaturalist.org/photos/1',
}

/** Une entrée brute du contrat route 18-23 (snake_case). */
function enfant(over: Record<string, unknown> = {}) {
  return {
    cd_ref: 1882,
    nom: 'Pisaure admirable',
    nom_valide: 'Pisaura mirabilis',
    nb_obs: 1234,
    photo: PHOTO,
    ...over,
  }
}

function jsonResponse(body: unknown, ok = true, status = 200) {
  return Promise.resolve({
    ok,
    status,
    json: () => Promise.resolve(body),
  } as Response)
}

const TARGET: EnfantsMediaTarget = { rang: 'famille', cdRef: 184379 }

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('enfantsMediaUrl — pure', () => {
  it('route taxon supra enfants-media', () => {
    expect(enfantsMediaUrl({ rang: 'famille', cdRef: 184379 })).toBe(
      '/api/taxons/famille/184379/enfants-media/'
    )
    expect(enfantsMediaUrl({ rang: 'classe', cdRef: 200 })).toBe(
      '/api/taxons/classe/200/enfants-media/'
    )
  })
})

describe('useEnfantsMedia — repos', () => {
  it('ne fetch pas et reste au repos quand la cible est null', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useEnfantsMedia(null))
    expect(result.current.loading).toBe(false)
    expect(result.current.especes).toEqual([])
    expect(result.current.nbEspecesTotal).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('cible fournie ⇒ loading: true dès le premier rendu (eager, anti-reflow)', () => {
    const fetchMock = vi.fn(() => new Promise<Response>(() => {})) // jamais résolu
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useEnfantsMedia(TARGET))
    expect(result.current.loading).toBe(true)
  })
})

describe('useEnfantsMedia — fetch contrat 18-23', () => {
  it('résout especes (camelCase) + nbEspecesTotal, bonne route', async () => {
    const fetchMock = vi.fn(() =>
      jsonResponse({
        especes: [enfant(), enfant({ cd_ref: 2, nom: null, nom_valide: 'Dolomedes fimbriatus' })],
        nbEspecesTotal: 42,
      })
    )
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useEnfantsMedia(TARGET))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/taxons/famille/184379/enfants-media/',
      expect.anything()
    )
    expect(result.current.especes).toHaveLength(2)
    expect(result.current.especes[0]).toMatchObject({
      cdRef: 1882,
      nom: 'Pisaure admirable',
      nomValide: 'Pisaura mirabilis',
      nbObs: 1234,
    })
    expect(result.current.especes[0].photo.url).toBe(PHOTO.url)
    expect(result.current.especes[1].nom).toBeNull()
    expect(result.current.nbEspecesTotal).toBe(42)
    expect(result.current.error).toBeNull()
  })

  it('payload vide ⇒ dégradation { especes: [], nbEspecesTotal: 0 } (fallback 42P01)', async () => {
    const fetchMock = vi.fn(() => jsonResponse({ especes: [], nbEspecesTotal: 0 }))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useEnfantsMedia(TARGET))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.especes).toEqual([])
    expect(result.current.nbEspecesTotal).toBe(0)
    expect(result.current.error).toBeNull()
  })

  it('especes non-array ⇒ dégradation gracieuse, pas de crash', async () => {
    const fetchMock = vi.fn(() => jsonResponse({ especes: 'oops', nbEspecesTotal: 5 }))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useEnfantsMedia(TARGET))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.especes).toEqual([])
    expect(result.current.error).toBeNull()
  })

  it('HTTP !ok ⇒ état error, especes vides', async () => {
    const fetchMock = vi.fn(() => jsonResponse({ error: 'boom' }, false, 500))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useEnfantsMedia(TARGET))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).not.toBeNull()
    expect(result.current.especes).toEqual([])
    expect(result.current.nbEspecesTotal).toBe(0)
  })

  it('abort au unmount (pas de setState après démontage)', async () => {
    let abortSignal: AbortSignal | undefined
    const fetchMock = vi.fn((_url: string, opts: { signal: AbortSignal }) => {
      abortSignal = opts.signal
      return new Promise<Response>(() => {}) // jamais résolu
    })
    vi.stubGlobal('fetch', fetchMock)

    const { unmount } = renderHook(() => useEnfantsMedia(TARGET))
    expect(abortSignal?.aborted).toBe(false)
    unmount()
    expect(abortSignal?.aborted).toBe(true)
  })
})
