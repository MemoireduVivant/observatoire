// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC10 — hook `useFicheEspeceData(cdRef, options)` (Stories 8-1 + 8-6).
 *
 * Mock global `fetch` via `vi.stubGlobal`. Vérifie état initial, succès
 * `Promise.all`, drapeau `donneesLimitees`, fetch conditionnel `/observations`,
 * abort au unmount, et propagation d'erreur réseau.
 */
import { StrictMode } from 'react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { useFicheEspeceData, DONNEES_LIMITEES_THRESHOLD } from '../useFicheEspeceData'

const identitePayload = {
  identite: {
    cd_ref: '60630',
    lb_nom: 'Lutra lutra',
    nom_complet: 'Lutra lutra (Linnaeus, 1758)',
    nom_vern: "Loutre d'Europe",
    lb_auteur: 'Linnaeus, 1758',
    group1_inpn: 'Vertébrés',
    group2_inpn: 'Mammifères',
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Mammalia',
    ordre: 'Carnivora',
    famille: 'Mustelidae',
  },
  statuts: [],
}

const statsPayloadOk = {
  kpi: { nb_obs: 100, nb_communes: 12, an_min: 2010, an_max: 2025 },
  pheno: [{ mois_obs: 5, nb_obs: 50 }],
}

const statsPayloadLimitees = {
  kpi: { nb_obs: 2, nb_communes: 1, an_min: 2020, an_max: 2024 },
  pheno: [],
}

const observationsPayload = {
  observations: [
    { rang: 1, date: '2024-05-12', an: 2024, mois: 5, jour: 12, observateur: 'Anonyme' },
    { rang: 2, date: '2020-06-03', an: 2020, mois: 6, jour: 3, observateur: 'Anonyme' },
  ],
}

// Story 15-9 : matière territoriale UNION cross-VM (route /territoires).
const territoiresPayload = {
  rows: [
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'Abbeville', an_obs: 2024, mois_obs: 5, nb_obs: 80 },
    { type_territoire: 'com', code_zone: '80002', nom_zone: 'Amiens', an_obs: 2020, mois_obs: 6, nb_obs: 20 },
  ],
}

function makeFetchMock(stats: typeof statsPayloadOk | typeof statsPayloadLimitees) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString()
    if (url.includes('/identite')) {
      return new Response(JSON.stringify(identitePayload), { status: 200 })
    }
    if (url.includes('/territoires')) {
      return new Response(JSON.stringify(territoiresPayload), { status: 200 })
    }
    if (url.includes('/stats')) {
      return new Response(JSON.stringify(stats), { status: 200 })
    }
    if (url.includes('/observations')) {
      return new Response(JSON.stringify(observationsPayload), { status: 200 })
    }
    return new Response('not found', { status: 404 })
  })
}

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('useFicheEspeceData — état initial + cd_ref null', () => {
  it('expose un état initial loading=true sans données', () => {
    vi.stubGlobal('fetch', makeFetchMock(statsPayloadOk))
    const { result } = renderHook(() => useFicheEspeceData(60630))
    expect(result.current.loading).toBe(true)
    expect(result.current.error).toBeNull()
    expect(result.current.data).toEqual({ identite: null, stats: null, observations: null })
    expect(result.current.donneesLimitees).toBe(false)
  })

  it('expose loading=false sans déclencher de fetch quand cdRef est null', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheEspeceData(null))
    expect(result.current.loading).toBe(false)
    expect(result.current.data.identite).toBeNull()
    expect(result.current.donneesLimitees).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('useFicheEspeceData — fetch parallèle identité + stats', () => {
  it('peuple data avec identite + stats après Promise.all résolu (nb_obs ≥ 5)', async () => {
    const fetchMock = makeFetchMock(statsPayloadOk)
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheEspeceData(60630))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBeNull()
    expect(result.current.data.identite).toEqual(identitePayload)
    expect(result.current.data.stats).toEqual(statsPayloadOk)
    expect(result.current.donneesLimitees).toBe(false)
    expect(result.current.data.observations).toBeNull()

    // Vérifie que fetch /observations n'a PAS été appelé quand nb_obs ≥ 5
    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/observations'))).toBe(false)
  })

})

describe('useFicheEspeceData — matière territoriale /territoires (Story 15-9 AC1)', () => {
  it('charge /territoires dans le Promise.all initial et expose le payload', async () => {
    const fetchMock = makeFetchMock(statsPayloadOk)
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheEspeceData(60630))
    await waitFor(() => expect(result.current.loading).toBe(false))

    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/api/especes/60630/territoires'))).toBe(true)
    expect(result.current.territoires).toEqual(territoiresPayload)
  })

  it('état initial : territoires=null', () => {
    vi.stubGlobal('fetch', makeFetchMock(statsPayloadOk))
    const { result } = renderHook(() => useFicheEspeceData(60630))
    expect(result.current.territoires).toBeNull()
  })

  it('route /territoires absente (404) → { rows: [] }, fiche fonctionnelle (AC4)', async () => {
    // Mock qui sert identite/stats mais 404 sur /territoires.
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/identite')) return new Response(JSON.stringify(identitePayload), { status: 200 })
      if (url.includes('/territoires')) return new Response('not found', { status: 404 })
      if (url.includes('/stats')) return new Response(JSON.stringify(statsPayloadOk), { status: 200 })
      return new Response('not found', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheEspeceData(60630))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBeNull()
    expect(result.current.territoires).toEqual({ rows: [] })
    expect(result.current.data.stats).toEqual(statsPayloadOk)
  })

})

describe('useFicheEspeceData — drapeau donneesLimitees + fetch /observations', () => {
  it('expose donneesLimitees=true et fetch /observations quand nb_obs < threshold', async () => {
    const fetchMock = makeFetchMock(statsPayloadLimitees)
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheEspeceData(60630))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.donneesLimitees).toBe(true)
    expect(result.current.data.observations).toEqual(observationsPayload)

    // /observations a bien été appelé
    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    const obsCall = urls.find((u) => u.includes('/observations'))
    expect(obsCall).toBeDefined()
    expect(obsCall).toContain(`limit=${DONNEES_LIMITEES_THRESHOLD}`)
  })

  it('expose donneesLimitees=false et ne fetch PAS /observations quand nb_obs ≥ threshold', async () => {
    const fetchMock = makeFetchMock(statsPayloadOk)
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheEspeceData(60630))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.donneesLimitees).toBe(false)
    expect(result.current.data.observations).toBeNull()
  })

  it('DONNEES_LIMITEES_THRESHOLD est exposé en constante (UX D2)', () => {
    expect(DONNEES_LIMITEES_THRESHOLD).toBe(5)
  })
})

describe('useFicheEspeceData — garde anti-308 (AC3/INV-C)', () => {
  // `trailingSlash: true` redirige `/stats` → `/stats/` en 308. Tous les call-sites
  // fiche espèce DOIVENT cibler l'URL canonique (pathname à slash final).
  it('identite + stats + observations + territoires sont ciblés avec slash final', async () => {
    const fetchMock = makeFetchMock(statsPayloadLimitees)
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheEspeceData(60630))
    await waitFor(() => expect(result.current.loading).toBe(false))
    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.length).toBeGreaterThanOrEqual(4) // identite + stats + territoires + observations
    for (const u of urls) {
      const pathname = new URL(u, 'http://localhost').pathname
      expect(pathname.endsWith('/')).toBe(true)
    }
    expect(urls.some((u) => u.includes('/api/especes/60630/identite/'))).toBe(true)
    expect(urls.some((u) => u.includes('/api/especes/60630/stats/'))).toBe(true)
    expect(urls.some((u) => u.includes('/api/especes/60630/observations/?'))).toBe(true)
    expect(urls.some((u) => u.includes('/api/especes/60630/territoires/'))).toBe(true)
  })
})

describe('useFicheEspeceData — React StrictMode (double-invoke montage)', () => {
  it('charge bien identite ET stats sous StrictMode (régression skeleton bloqué)', async () => {
    // StrictMode invoque l'effet 2× au montage (setup → cleanup → setup).
    // Régression : un ref muté synchroniquement faisait passer le 2e run dans la
    // branche « topType only » qui ne fetch jamais l'identité → titre/statuts/fil
    // d'Ariane figés en skeleton alors que les stats se chargeaient.
    const fetchMock = makeFetchMock(statsPayloadOk)
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useFicheEspeceData(60630), {
      wrapper: ({ children }) => <StrictMode>{children}</StrictMode>,
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data.identite).toEqual(identitePayload)
    expect(result.current.data.stats).toEqual(statsPayloadOk)
  })
})


describe('useFicheEspeceData — abort + erreurs', () => {
  it("appelle abort sur le controller au unmount sans muter l'état", async () => {
    let resolveFetch: (value: Response) => void = () => {}
    const pending = new Promise<Response>((resolve) => { resolveFetch = resolve })
    const fetchMock = vi.fn(() => pending)
    vi.stubGlobal('fetch', fetchMock)
    const abortSpy = vi.spyOn(AbortController.prototype, 'abort')

    const { result, unmount } = renderHook(() => useFicheEspeceData(60630))
    expect(result.current.loading).toBe(true)
    unmount()
    expect(abortSpy).toHaveBeenCalled()

    act(() => { resolveFetch(new Response(JSON.stringify(identitePayload), { status: 200 })) })
    // L'état figé reste loading=true (snapshot pré-unmount)
    expect(result.current.loading).toBe(true)
  })

  it("expose error='Erreur chargement fiche espèce' sur HTTP 500", async () => {
    const fetchMock = vi.fn(async () => new Response('boom', { status: 500 }))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useFicheEspeceData(60630))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBe('Erreur chargement fiche espèce')
  })

  it("ignore silencieusement AbortError (pas d'erreur posée)", async () => {
    const fetchMock = vi.fn(async () => {
      const err = new Error('aborted')
      err.name = 'AbortError'
      throw err
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useFicheEspeceData(60630))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(result.current.error).toBeNull()
  })
})
