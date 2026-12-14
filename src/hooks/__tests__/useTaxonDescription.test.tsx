// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — hook `useTaxonDescription` + helper pur `descriptionCandidatesFromSegments`
 * (story prep-postepic10-12, dégradation générative D1=A).
 *
 * Mock global `fetch` via `vi.stubGlobal`. Couvre : construction des candidats
 * (drop racine / null cdRef / inversion ordre), résolution directe (1 fetch),
 * remontée ancêtre (description directe absente), pire cas (aucun ancêtre décrit
 * → resolved null), route en erreur sur la cible (remontée), abort au unmount.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import {
  useTaxonDescription,
  descriptionCandidatesFromSegments,
  type DescriptionCandidate,
} from '../useTaxonDescription'
import type { TaxonPathSegment } from '@/lib/taxonPath'

const seg = (
  rang: TaxonPathSegment['rang'],
  nom: string,
  cdRef: number | null,
  isCurrent = false
): TaxonPathSegment => ({ rang, nom, cdRef, isCurrent })

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('descriptionCandidatesFromSegments — pure', () => {
  it('exclut la racine et les segments sans cdRef, et inverse vers spécifique→règne', () => {
    const segments: TaxonPathSegment[] = [
      seg('racine', 'Vivant', null),
      seg('regne', 'Animalia', 100),
      seg('phylum', 'Chordata', null), // pas de cdRef → exclu
      seg('classe', 'Aves', 300),
      seg('espece', 'Parus major', 999, true),
    ]
    const out = descriptionCandidatesFromSegments(segments)
    expect(out).toEqual<DescriptionCandidate[]>([
      { rang: 'espece', cdRef: 999, nom: 'Parus major' },
      { rang: 'classe', cdRef: 300, nom: 'Aves' },
      { rang: 'regne', cdRef: 100, nom: 'Animalia' },
    ])
  })

  it('retourne [] pour une lignée vide', () => {
    expect(descriptionCandidatesFromSegments([])).toEqual([])
  })
})

describe('useTaxonDescription — repos', () => {
  it('ne fetch pas et reste au repos quand candidates est null', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useTaxonDescription(null))
    expect(result.current.loading).toBe(false)
    expect(result.current.resolved).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ne fetch pas quand la lignée est vide', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useTaxonDescription([]))
    expect(result.current.loading).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('useTaxonDescription — résolution directe', () => {
  it('résout la cible (1 fetch) sans remontée quand elle est décrite', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ description: 'La mésange charbonnière…', source_url: 'u' }), {
        status: 200,
      })
    )
    vi.stubGlobal('fetch', fetchMock)
    const candidates: DescriptionCandidate[] = [
      { rang: 'espece', cdRef: 999, nom: 'Parus major' },
      { rang: 'famille', cdRef: 300, nom: 'Paridae' },
    ]
    const { result } = renderHook(() => useTaxonDescription(candidates))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.resolved?.isAncestor).toBe(false)
    expect(result.current.resolved?.origin.rang).toBe('espece')
    expect(result.current.resolved?.payload.description).toContain('mésange')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('useTaxonDescription — remontée ancêtre (dégradation)', () => {
  it('remonte au 1er ancêtre décrit quand la cible n’a pas de texte', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/espece/')) {
        return new Response(JSON.stringify({ description: null }), { status: 200 })
      }
      // famille décrite
      return new Response(
        JSON.stringify({ description: 'Les Paridae sont des passereaux…', source_url: 'u' }),
        { status: 200 }
      )
    })
    vi.stubGlobal('fetch', fetchMock)
    const candidates: DescriptionCandidate[] = [
      { rang: 'espece', cdRef: 999, nom: 'Insecte obscur' },
      { rang: 'famille', cdRef: 300, nom: 'Paridae' },
    ]
    const { result } = renderHook(() => useTaxonDescription(candidates))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.resolved?.isAncestor).toBe(true)
    expect(result.current.resolved?.origin.nom).toBe('Paridae')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('continue la remontée si la route échoue (non-200) sur la cible', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/espece/')) return new Response('boom', { status: 500 })
      return new Response(JSON.stringify({ description: 'Texte famille' }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const candidates: DescriptionCandidate[] = [
      { rang: 'espece', cdRef: 999, nom: 'X' },
      { rang: 'famille', cdRef: 300, nom: 'Paridae' },
    ]
    const { result } = renderHook(() => useTaxonDescription(candidates))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.resolved?.origin.rang).toBe('famille')
    expect(result.current.error).toBeNull()
  })
})

describe('useTaxonDescription — pire cas', () => {
  it('retourne resolved=null quand aucun ancêtre n’est décrit', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ description: null }), { status: 200 })
    )
    vi.stubGlobal('fetch', fetchMock)
    const candidates: DescriptionCandidate[] = [
      { rang: 'espece', cdRef: 1, nom: 'A' },
      { rang: 'famille', cdRef: 2, nom: 'B' },
      { rang: 'ordre', cdRef: 3, nom: 'C' },
    ]
    const { result } = renderHook(() => useTaxonDescription(candidates))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.resolved).toBeNull()
    expect(result.current.error).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})

describe('useTaxonDescription — abort', () => {
  it('annule les requêtes en cours au démontage', async () => {
    const abortSpy = vi.fn()
    const fetchMock = vi.fn(
      (input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            abortSpy()
            reject(new DOMException('aborted', 'AbortError'))
          })
        })
    )
    vi.stubGlobal('fetch', fetchMock)
    const { unmount } = renderHook(() =>
      useTaxonDescription([{ rang: 'famille', cdRef: 300, nom: 'Paridae' }])
    )
    unmount()
    expect(abortSpy).toHaveBeenCalled()
  })
})
