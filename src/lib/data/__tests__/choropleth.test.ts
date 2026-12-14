// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  loadChoroplethUiConfig,
  loadChoroplethStats,
  loadChoroplethFiltered,
  loadChoroplethSuggestions,
} from '../choropleth'

const ok = (json: unknown) => ({ ok: true, json: () => Promise.resolve(json) } as unknown as Response)

describe('choropleth loaders', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loadChoroplethUiConfig appelle /api/choropleth-ui et renvoie allowed_ranks résolu', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(ok({ allowed_ranks: ['groupe', 'ordre'] }))
    const data = await loadChoroplethUiConfig()
    expect(data).toEqual({ allowed_ranks: ['groupe', 'ordre'] })
    const [url] = mockFetch.mock.calls[0]
    expect(url).toBe('/api/choropleth-ui/')
  })

  it('loadChoroplethStats encode type', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(ok([]))
    await loadChoroplethStats('com')
    const [url] = mockFetch.mock.calls[0]
    expect(url).toBe('/api/territoires/stats/?type=com')
  })

  // ─── Filtre 1D (story backlog-choropleth-b) — émet `?rang=&valeur=` ─────────────
  it('loadChoroplethFiltered espèce : rang=espece + valeur=cd_ref_sp (id numérique stringifié)', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(ok([]))
    await loadChoroplethFiltered({
      type: 'com',
      filtre: { kind: 'espece', rang: 'espece', id: 12345, label: 'Vulpes vulpes' },
    })
    const calledUrl = mockFetch.mock.calls[0][0] as string
    expect(calledUrl).toContain('/api/territoires/choropleth/')
    expect(calledUrl).toContain('rang=espece')
    expect(calledUrl).toContain('valeur=12345')
  })

  it('loadChoroplethFiltered supra : rang=dim + valeur=lb_nom encodé', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(ok([]))
    await loadChoroplethFiltered({
      type: 'znieff',
      filtre: { kind: 'supra', rang: 'famille', id: 'Canidae', label: 'Canidae' },
    })
    const calledUrl = mockFetch.mock.calls[0][0] as string
    expect(calledUrl).toContain('type=znieff')
    expect(calledUrl).toContain('rang=famille')
    expect(calledUrl).toContain('valeur=Canidae')
    // Plus aucun paramètre du quadruplet legacy défunt.
    expect(calledUrl).not.toContain('group2=')
    expect(calledUrl).not.toContain('cd_ref=')
  })

  // ─── Suggestions unifiées (story backlog-choropleth-a) ──────────────────────
  describe('loadChoroplethSuggestions', () => {
    it('mode découverte : type seul, pas de q ni parent', async () => {
      const mockFetch = global.fetch as ReturnType<typeof vi.fn>
      mockFetch.mockResolvedValueOnce(ok({ categories: [] }))
      const data = await loadChoroplethSuggestions({ type: 'com' })
      expect(data).toEqual({ categories: [] })
      const url = mockFetch.mock.calls[0][0] as string
      expect(url).toContain('/api/choropleth/suggestions/')
      expect(url).toContain('type=com')
      expect(url).not.toContain('q=')
      expect(url).not.toContain('parent=')
    })

    it('mode recherche : encode q', async () => {
      const mockFetch = global.fetch as ReturnType<typeof vi.fn>
      mockFetch.mockResolvedValueOnce(ok({ categories: [] }))
      await loadChoroplethSuggestions({ type: 'znieff', q: 'renard' })
      const url = mockFetch.mock.calls[0][0] as string
      expect(url).toContain('type=znieff')
      expect(url).toContain('q=renard')
    })

    it('mode descente : encode parent (rang:valeur)', async () => {
      const mockFetch = global.fetch as ReturnType<typeof vi.fn>
      mockFetch.mockResolvedValueOnce(ok({ categories: [] }))
      await loadChoroplethSuggestions({ type: 'com', parent: 'famille:Canidae' })
      const url = mockFetch.mock.calls[0][0] as string
      expect(url).toContain('parent=famille%3ACanidae')
    })

    it('propage le signal AbortController à fetch', async () => {
      const mockFetch = global.fetch as ReturnType<typeof vi.fn>
      mockFetch.mockResolvedValueOnce(ok({ categories: [] }))
      const ctrl = new AbortController()
      await loadChoroplethSuggestions({ type: 'com', q: 'x' }, ctrl.signal)
      const opts = mockFetch.mock.calls[0][1] as RequestInit
      expect(opts.signal).toBe(ctrl.signal)
    })
  })
})
