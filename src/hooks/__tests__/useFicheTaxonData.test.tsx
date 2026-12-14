// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC10 — hook `useFicheTaxonData(rang, cdRef, options)` (Story 9-7).
 *
 * Mock global `fetch` via `vi.stubGlobal`. Vérifie : état initial, fetch
 * parallèle stats + especes (Promise.all), drapeau `donneesLimitees`, propagation
 * `topType`, abort au unmount, propagation d'erreur, et — garde-fou clé —
 * l'absence d'écriture du store Zustand (vérification statique du source).
 */
import { StrictMode } from 'react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { useFicheTaxonData, DONNEES_LIMITEES_THRESHOLD } from '../useFicheTaxonData'

const statsPayloadOk = {
  kpi: { nb_obs: 1200, nb_especes: 24, an_min: 1998, an_max: 2025, nb_zones: 87 },
  pheno: [{ mois_obs: 5, nb_obs: 600 }],
}

const statsPayloadLimitees = {
  kpi: { nb_obs: 3, nb_especes: 2, an_min: 2020, an_max: 2024, nb_zones: 1 },
  pheno: [],
}

const especesPayload = {
  especes: [],
  statutsAgreges: {
    nbTotal: 24,
    nbLR: 4,
    parCategorie: { EN: 1, VU: 2, NT: 1, LC: 18 },
    nbProtegees: 6,
    nbZnieff: 3,
  },
}

// Story 15-9 : matière territoriale UNION cross-VM (route /territoires).
const territoiresPayload = {
  rows: [
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'Abbeville', an_obs: 2024, mois_obs: 5, nb_obs: 700 },
    { type_territoire: 'epci', code_zone: '200', nom_zone: 'CC Ponthieu', an_obs: 2020, mois_obs: 6, nb_obs: 500 },
  ],
}

function makeFetchMock(stats: typeof statsPayloadOk | typeof statsPayloadLimitees) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString()
    if (url.includes('/territoires')) {
      return new Response(JSON.stringify(territoiresPayload), { status: 200 })
    }
    if (url.includes('/especes')) {
      return new Response(JSON.stringify(especesPayload), { status: 200 })
    }
    if (url.includes('/stats')) {
      return new Response(JSON.stringify(stats), { status: 200 })
    }
    return new Response('not found', { status: 404 })
  })
}

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('useFicheTaxonData — état initial + paramètres nuls', () => {
  it('expose un état initial loading=true sans données', () => {
    vi.stubGlobal('fetch', makeFetchMock(statsPayloadOk))
    const { result } = renderHook(() => useFicheTaxonData('famille', 10000))
    expect(result.current.loading).toBe(true)
    expect(result.current.error).toBeNull()
    expect(result.current.data).toEqual({ stats: null, especes: null })
    expect(result.current.donneesLimitees).toBe(false)
  })

  it('ne fetch pas quand rang est null', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheTaxonData(null, 10000))
    expect(result.current.loading).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ne fetch pas quand cdRef est null', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheTaxonData('famille', null))
    expect(result.current.loading).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('useFicheTaxonData — fetch parallèle stats + especes', () => {
  it('peuple data avec stats + especes après Promise.all (les 2 endpoints attendus)', async () => {
    const fetchMock = makeFetchMock(statsPayloadOk)
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheTaxonData('famille', 10000))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBeNull()
    expect(result.current.data.stats).toEqual(statsPayloadOk)
    expect(result.current.data.especes).toEqual(especesPayload)
    expect(result.current.donneesLimitees).toBe(false)

    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/api/taxons/famille/10000/stats'))).toBe(true)
    expect(urls.some((u) => u.includes('/api/taxons/famille/10000/especes'))).toBe(true)
  })

  it('cible la bonne route selon le rang', async () => {
    const fetchMock = makeFetchMock(statsPayloadOk)
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheTaxonData('classe', 5000))
    await waitFor(() => expect(result.current.loading).toBe(false))
    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/api/taxons/classe/5000/stats'))).toBe(true)
  })

  // GARDE ANTI-308 (AC3/INV-C) — `trailingSlash: true` redirige `/stats` → `/stats/` en 308.
  // Tous les call-sites fiche DOIVENT cibler l'URL canonique (pathname à slash final),
  // sinon un aller-retour de redirection est payé sur chaque appel en prod.
  it('tous les endpoints fiche sont ciblés avec slash final (pas de 308 de normalisation)', async () => {
    const fetchMock = makeFetchMock(statsPayloadOk)
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheTaxonData('famille', 10000))
    await waitFor(() => expect(result.current.loading).toBe(false))
    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.length).toBeGreaterThanOrEqual(3) // stats + especes + territoires
    for (const u of urls) {
      const pathname = new URL(u, 'http://localhost').pathname
      expect(pathname.endsWith('/')).toBe(true)
    }
    // Endpoints attendus, forme canonique explicite.
    expect(urls.some((u) => u.includes('/api/taxons/famille/10000/stats/'))).toBe(true)
    expect(urls.some((u) => u.includes('/api/taxons/famille/10000/especes/'))).toBe(true)
    expect(urls.some((u) => u.includes('/api/taxons/famille/10000/territoires/'))).toBe(true)
  })
})

describe('useFicheTaxonData — matière territoriale /territoires (Story 15-9 AC1)', () => {
  it('charge /territoires dans le Promise.all initial et expose le payload', async () => {
    const fetchMock = makeFetchMock(statsPayloadOk)
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheTaxonData('classe', 185961))
    await waitFor(() => expect(result.current.loading).toBe(false))

    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/api/taxons/classe/185961/territoires'))).toBe(true)
    expect(result.current.territoires).toEqual(territoiresPayload)
  })

  it('état initial : territoires=null', () => {
    vi.stubGlobal('fetch', makeFetchMock(statsPayloadOk))
    const { result } = renderHook(() => useFicheTaxonData('famille', 10000))
    expect(result.current.territoires).toBeNull()
  })

  it('payload tooLarge (taxon géant) → exposé tel quel (AC4bis)', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/territoires')) {
        return new Response(JSON.stringify({ rows: [], tooLarge: true, count: 277000 }), { status: 200 })
      }
      if (url.includes('/especes')) return new Response(JSON.stringify(especesPayload), { status: 200 })
      if (url.includes('/stats')) return new Response(JSON.stringify(statsPayloadOk), { status: 200 })
      return new Response('not found', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheTaxonData('classe', 185961))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBeNull()
    expect(result.current.territoires).toEqual({ rows: [], tooLarge: true, count: 277000 })
  })

})

describe('useFicheTaxonData — drapeau donneesLimitees', () => {
  it('expose donneesLimitees=true quand nb_obs < threshold', async () => {
    vi.stubGlobal('fetch', makeFetchMock(statsPayloadLimitees))
    const { result } = renderHook(() => useFicheTaxonData('famille', 10000))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.donneesLimitees).toBe(true)
    // especes (statutsAgreges) reste chargé même en données limitées (bandeau identité)
    expect(result.current.data.especes).toEqual(especesPayload)
  })

  it('expose donneesLimitees=false quand nb_obs ≥ threshold', async () => {
    vi.stubGlobal('fetch', makeFetchMock(statsPayloadOk))
    const { result } = renderHook(() => useFicheTaxonData('famille', 10000))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.donneesLimitees).toBe(false)
  })

  it('réexporte DONNEES_LIMITEES_THRESHOLD = 5 (source unique Epic 8)', () => {
    expect(DONNEES_LIMITEES_THRESHOLD).toBe(5)
  })
})

describe('useFicheTaxonData — StrictMode + abort + erreurs', () => {
  it('charge bien stats ET especes sous StrictMode (régression skeleton bloqué)', async () => {
    vi.stubGlobal('fetch', makeFetchMock(statsPayloadOk))
    const { result } = renderHook(() => useFicheTaxonData('famille', 10000), {
      wrapper: ({ children }) => <StrictMode>{children}</StrictMode>,
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data.stats).toEqual(statsPayloadOk)
    expect(result.current.data.especes).toEqual(especesPayload)
  })

  it('appelle abort sur le controller au unmount sans muter l\'état', () => {
    const pending = new Promise<Response>(() => {})
    vi.stubGlobal('fetch', vi.fn(() => pending))
    const abortSpy = vi.spyOn(AbortController.prototype, 'abort')

    const { result, unmount } = renderHook(() => useFicheTaxonData('famille', 10000))
    expect(result.current.loading).toBe(true)
    unmount()
    expect(abortSpy).toHaveBeenCalled()
    expect(result.current.loading).toBe(true)
  })

  it("expose error='Erreur chargement fiche taxon' sur HTTP 500", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })))
    const { result } = renderHook(() => useFicheTaxonData('famille', 10000))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBe('Erreur chargement fiche taxon')
  })

  it("ignore silencieusement AbortError", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      const err = new Error('aborted')
      err.name = 'AbortError'
      throw err
    }))
    const { result } = renderHook(() => useFicheTaxonData('famille', 10000))
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(result.current.error).toBeNull()
  })
})


describe('useFicheTaxonData — discipline store (archi §8.1)', () => {
  it("n'importe AUCUN module store Zustand (vérification statique du source)", async () => {
    const fs = await import('fs')
    const path = await import('path')
    const url = await import('url')
    const here = path.dirname(url.fileURLToPath(import.meta.url))
    const source = fs.readFileSync(path.join(here, '..', 'useFicheTaxonData.ts'), 'utf8')
    const importLines = source.split('\n').filter((l) => /^import\b/.test(l)).join('\n')
    expect(importLines).not.toMatch(/useFiltersStore|useStatsStore|applyFilterEvent|useAppStore/)
  })
})

// ─── Story 16-7 : fetch LAZY des cubes statuts/structure/journalier ───────────
describe('useFicheTaxonData — fetch lazy des cubes (story 16-7, AC10)', () => {
  const statutsCube = { especes: [{ cd_ref: '1', group2_inpn: 'X', lrCode: 'VU', protege: true, znieff: false, annees: [] }] }
  const structureCube = { especes: [{ cd_ref: '1', nom_valide: 'A', nom_vern: null, group2_inpn: 'X', famille: 'F', ordre: 'O', classe: 'C', phylum: 'P', regne: 'R', annees: [] }], saisonnaliteGroupe: [{ mois_obs: 5, group2_inpn: 'X', nb_obs: 3 }] }

  function makeLazyFetchMock() {
    return vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/statuts')) return new Response(JSON.stringify(statutsCube), { status: 200 })
      if (url.includes('/structure')) return new Response(JSON.stringify(structureCube), { status: 200 })
      if (url.includes('/journalier')) return new Response(JSON.stringify({ journalier: [{ date_iso: '2020-05-01', nb_obs: 2 }] }), { status: 200 })
      if (url.includes('/territoires')) return new Response(JSON.stringify(territoiresPayload), { status: 200 })
      if (url.includes('/especes')) return new Response(JSON.stringify(especesPayload), { status: 200 })
      if (url.includes('/stats')) return new Response(JSON.stringify(statsPayloadOk), { status: 200 })
      return new Response('not found', { status: 404 })
    })
  }

  it('aucun flag → AUCUN fetch de cube (cubeLoading false, payloads null)', async () => {
    const fetchMock = makeLazyFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheTaxonData('famille', 10000))
    await waitFor(() => expect(result.current.loading).toBe(false))
    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/statuts'))).toBe(false)
    expect(urls.some((u) => u.includes('/structure'))).toBe(false)
    expect(result.current.cubeLoading).toBe(false)
    expect(result.current.cubeStatuts).toBeNull()
    expect(result.current.cubeStructure).toBeNull()
  })

  it('loadStatuts/loadStructure → fetch les cubes + expose les payloads (cubeLoading retombe)', async () => {
    const fetchMock = makeLazyFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() =>
      useFicheTaxonData('famille', 10000, { loadStatuts: true, loadStructure: true }),
    )
    await waitFor(() => expect(result.current.cubeLoading).toBe(false))
    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/api/taxons/famille/10000/statuts/'))).toBe(true)
    expect(urls.some((u) => u.includes('/api/taxons/famille/10000/structure/'))).toBe(true)
    expect(result.current.cubeStatuts).toEqual(statutsCube)
    expect(result.current.cubeStructure).toEqual(structureCube)
  })

  it('loadJournalier → fetch /journalier + expose le tableau journalier', async () => {
    const fetchMock = makeLazyFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheTaxonData('famille', 10000, { loadJournalier: true }))
    await waitFor(() => expect(result.current.cubeLoading).toBe(false))
    expect(result.current.journalier).toEqual([{ date_iso: '2020-05-01', nb_obs: 2 }])
  })

  it('fallback gracieux : cube en erreur réseau → payload null, fiche non cassée', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/statuts')) return new Response('boom', { status: 500 })
      if (url.includes('/territoires')) return new Response(JSON.stringify(territoiresPayload), { status: 200 })
      if (url.includes('/especes')) return new Response(JSON.stringify(especesPayload), { status: 200 })
      if (url.includes('/stats')) return new Response(JSON.stringify(statsPayloadOk), { status: 200 })
      return new Response('not found', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheTaxonData('famille', 10000, { loadStatuts: true }))
    await waitFor(() => expect(result.current.cubeLoading).toBe(false))
    expect(result.current.cubeStatuts).toBeNull()
    expect(result.current.error).toBeNull() // le cube ne fait jamais échouer la fiche
  })
})
