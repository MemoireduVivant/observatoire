// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { loadGlobalStats } from '../home'

const ok = (json: unknown) => ({ ok: true, json: () => Promise.resolve(json) } as unknown as Response)

describe('home loaders', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loadGlobalStats encode le type dans la querystring', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(ok({ totalObs: 100, totalEsp: 20 }))
    const result = await loadGlobalStats('com')
    expect(result).toEqual({ totalObs: 100, totalEsp: 20 })
    const [url] = mockFetch.mock.calls[0]
    expect(url).toBe('/api/data/global-stats/?type=com')
  })
})
