// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story 15-9 — loaders matière territoriale de fiche (`csvLoader.ts`).
 *
 * Vérifie l'URL appelée, le pass-through `tooLarge` (AC4bis), la dégradation
 * honnête `!ok → { rows: [] }` (D5/AC4), la normalisation d'un payload partiel,
 * et la propagation de l'`AbortError` (le hook orchestrateur l'ignore).
 */
import { vi, describe, it, expect, afterEach } from 'vitest'
import { loadEspeceTerritoires, loadTaxonTerritoires } from '../csvLoader'

afterEach(() => { vi.unstubAllGlobals() })

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status })
}

describe('loadEspeceTerritoires', () => {
  it('appelle /api/especes/{cdRef}/territoires/ (slash final anti-308) et renvoie les rows', async () => {
    const rows = [{ type_territoire: 'com', code_zone: 'A', nom_zone: 'Alpha', an_obs: 2020, mois_obs: 5, nb_obs: 10 }]
    const fetchMock = vi.fn(async () => jsonResponse({ rows }))
    vi.stubGlobal('fetch', fetchMock)

    const payload = await loadEspeceTerritoires(60630)
    expect(payload).toEqual({ rows })
    // URL canonique avec slash final (`trailingSlash: true` → pas de 308, AC3/INV-C).
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/especes/60630/territoires/')
  })

  it('route absente (404) → { rows: [] } (D5/AC4), jamais une exception', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not found', { status: 404 })))
    await expect(loadEspeceTerritoires(60630)).resolves.toEqual({ rows: [] })
  })

  it('erreur serveur (500) → { rows: [] }', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })))
    await expect(loadEspeceTerritoires(60630)).resolves.toEqual({ rows: [] })
  })

  it('payload sans clé rows → { rows: [] } (normalisation)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({})))
    await expect(loadEspeceTerritoires(60630)).resolves.toEqual({ rows: [] })
  })

  it('HTTP 200 mais corps non-JSON (proxy CDN) → { rows: [] }, jamais une exception (D5/AC4)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>error</html>', { status: 200 })))
    await expect(loadEspeceTerritoires(60630)).resolves.toEqual({ rows: [] })
  })

  it('propage AbortError (signal annulé)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      const err = new Error('aborted')
      err.name = 'AbortError'
      throw err
    }))
    await expect(loadEspeceTerritoires(60630)).rejects.toThrowError(/aborted/)
  })
})

describe('loadTaxonTerritoires', () => {
  it('appelle /api/taxons/{rang}/{cdRef}/territoires/ (rang encodé, slash final anti-308)', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ rows: [] }))
    vi.stubGlobal('fetch', fetchMock)

    await loadTaxonTerritoires('classe', 185961)
    // URL canonique avec slash final (`trailingSlash: true` → pas de 308, AC3/INV-C).
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/taxons/classe/185961/territoires/')
  })

  it('pass-through tooLarge + count (AC4bis), rows forcées à []', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ rows: [], tooLarge: true, count: 277000 })))
    await expect(loadTaxonTerritoires('classe', 185961)).resolves.toEqual({
      rows: [],
      tooLarge: true,
      count: 277000,
    })
  })

  it('tooLarge sans count numérique → count=0 (normalisation défensive)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ tooLarge: true })))
    await expect(loadTaxonTerritoires('regne', 1)).resolves.toEqual({
      rows: [],
      tooLarge: true,
      count: 0,
    })
  })
})
