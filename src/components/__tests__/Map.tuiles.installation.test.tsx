// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La carte d'accueil en tuiles : installation, absence de contours et destructeurs (story
 * `backlog-contours-4-carte-accueil-tuiles`, AC1, AC5 ; D4-1, D4-2, D4-5, D4-13, D4-14). Le repli
 * GeoJSON (AC2 de la story 4) est retiré par la story `backlog-contours-7-retrait` : sans VM, ou
 * table en échec, la carte n'a pas de contours (D7-4, AC3).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'
import { carteTuiles } from './helpers/maplibreTuiles'
import { viderCacheTableContours } from '@/lib/data/tableContours'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }))
vi.mock('maplibre-gl', () => import('./helpers/maplibreTuiles'))

let storeState: Record<string, unknown>
vi.mock('@/store/useAppStore', () => {
  const hook = vi.fn((selector?: (s: unknown) => unknown) => (selector ? selector(storeState) : storeState)) as unknown as {
    (s?: unknown): unknown
    getState: () => unknown
  }
  hook.getState = () => storeState
  return { useAppStore: hook }
})

const TABLE_COM = {
  // La version de la table diffère de la prop : la page a été servie avant une bascule (D4-2).
  v: '9-zz',
  type: 'com',
  paliers: { min: 5, max: 12 },
  emprise: [1.4, 49.9, 2.4, 50.4],
  zones: [
    { id: 1, code: '80001', nom: 'Abbeville' },
    { id: 2, code: '62879', nom: 'Warluzel', sans_obs: true },
  ],
}
const TABLE_EPCI = {
  v: '9-zz',
  type: 'epci',
  paliers: { min: 3, max: 12 },
  emprise: null,
  zones: [{ id: 1, code: '200070837', nom: 'CC Ponthieu' }, { id: 7, code: '84', nom: 'Homonyme' }],
}

type Route = (url: string) => Response | Promise<Response>
let routes: Route
const fetchMock = vi.fn(async (url: string) => routes(url))
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })
const demandes = (motif: RegExp) => fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => motif.test(u))

beforeEach(() => {
  carteTuiles.reinitialiser()
  viderCacheTableContours()
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
  routes = (url) => {
    if (url.includes('/tuiles/table/') && url.includes('type=com')) return json(TABLE_COM)
    if (url.includes('/tuiles/table/') && url.includes('type=epci')) return json(TABLE_EPCI)
    return json({ error: 'non mocké' }, 500)
  }
  storeState = createMockStoreState({ activeTerritoireType: 'com', choroplethEnabled: false })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function monter(props: Record<string, unknown> = { versionTuiles: '1-a' }) {
  const { default: Map } = await import('../Map')
  const rendu = render(<Map {...props} />)
  return { ...rendu, Map }
}

describe('AC1 : le mode tuiles s’installe', () => {
  it('une table, puis une source vectorielle aux paliers, au gabarit de la version de la table, aucun GeoJSON', async () => {
    await monter()
    await waitFor(() => expect(carteTuiles.carte?.sources.get('communes')).toBeDefined())
    expect(demandes(/tuiles\/table/)).toEqual(['/api/territoires/tuiles/table/?type=com&v=1-a'])
    const source = carteTuiles.carte.sources.get('communes')
    expect(source.type).toBe('vector')
    expect(source.minzoom).toBe(5)
    expect(source.maxzoom).toBe(12)
    expect(source.tiles).toHaveLength(1)
    expect(source.tiles[0]).toMatch(/^https?:\/\/[^/]+\/api\/territoires\/tuiles\/\{z\}\/\{x\}\/\{y\}\/\?type=com&v=9-zz$/)
    expect(demandes(/geojson/)).toEqual([])
  })

  it('les couches lisent la couche MVT ; la sélection passe par l’état, sans filtre', async () => {
    await monter()
    await waitFor(() => expect(carteTuiles.carte?.getLayer('communes-line-selected')).toBeDefined())
    for (const id of ['communes-fill', 'communes-line', 'communes-line-selected']) {
      expect(carteTuiles.carte.getLayer(id)['source-layer']).toBe('zones')
    }
    const selection = carteTuiles.carte.getLayer('communes-line-selected')
    expect(selection.filter).toBeUndefined()
    expect(selection.paint['line-opacity']).toEqual(['case', ['boolean', ['feature-state', 'selectionnee'], false], 1, 0])
    expect(selection.paint['line-color']).toBe('#cd853f')
  })

  it('D4-14 : le zoom minimal monte au premier palier de la table, jamais au-dessous du réglage', async () => {
    await monter()
    await waitFor(() => expect(carteTuiles.carte?.appels('setMinZoom')).toHaveLength(1))
    expect(carteTuiles.carte.minZoom).toBe(5)
  })

  it('D4-12 : l’atterrissage se cadre sur l’emprise de la table quand l’instance n’en publie pas', async () => {
    await monter()
    await waitFor(() => expect(carteTuiles.carte?.appels('fitBounds').length).toBeGreaterThan(0))
    expect(carteTuiles.carte.appels('fitBounds')[0][1]).toEqual([[1.4, 49.9], [2.4, 50.4]])
  })

  it('D4-12 : l’emprise publiée l’emporte sur celle de la table', async () => {
    await monter({ versionTuiles: '1-a', cadrageEmprise: [[0, 1], [2, 3]] })
    await waitFor(() => expect(carteTuiles.carte?.appels('fitBounds').length).toBeGreaterThan(0))
    expect(carteTuiles.carte.appels('fitBounds')[0][1]).toEqual([[0, 1], [2, 3]])
  })
})

describe('D7-4 (story backlog-contours-7-retrait, AC3) : sans contours, rien d’autre', () => {
  /** Le dernier `setMapLoading` : le spinner ne reste jamais allumé sur une carte sans contours. */
  const chargement = () => (storeState.setMapLoading as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0]

  it('versionTuiles nulle : aucune requête de table ni de tuile, aucune source, spinner éteint, aucun bruit', async () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    await monter({})
    await waitFor(() => expect(chargement()).toBe(false))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(carteTuiles.carte.sources.size).toBe(0)
    expect(carteTuiles.carte.appels('setMinZoom')).toEqual([])
    expect(erreur).not.toHaveBeenCalled()
  })

  it('404 contours-absents : une seule demande, aucune source, en silence', async () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    routes = () => json({ error: 'x', reason: 'contours-absents' }, 404)
    await monter()
    await waitFor(() => expect(chargement()).toBe(false))
    expect(demandes(/tuiles\/table/)).toHaveLength(1)
    expect(carteTuiles.carte.sources.get('communes')).toBeUndefined()
    expect(erreur).not.toHaveBeenCalled()
  })

  it('503 puis la table : un nouvel essai, puis la carte en tuiles', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      let n = 0
      routes = (url) => (url.includes('/tuiles/table/') && n++ === 0 ? json({ error: 'coupure' }, 503) : json(TABLE_COM))
      await monter()
      await waitFor(() => expect(demandes(/tuiles\/table/)).toHaveLength(1))
      await vi.advanceTimersByTimeAsync(1100)
      await waitFor(() => expect(carteTuiles.carte?.sources.get('communes')?.type).toBe('vector'))
      expect(demandes(/tuiles\/table/)).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('503 deux fois : aucune source, une erreur nommée ; un changement de type redemande', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      routes = () => json({ error: 'coupure' }, 503)
      const { rerender, Map } = await monter()
      await waitFor(() => expect(demandes(/tuiles\/table/)).toHaveLength(1))
      await vi.advanceTimersByTimeAsync(1100)
      await waitFor(() => expect(erreur.mock.calls.some(([m]) => /type com, carte sans contours/.test(String(m)))).toBe(true))
      expect(demandes(/tuiles\/table/)).toHaveLength(2)
      expect(carteTuiles.carte.sources.get('communes')).toBeUndefined()
      expect(chargement()).toBe(false)

      routes = (url) => json(url.includes('type=epci') ? TABLE_EPCI : TABLE_COM)
      storeState.activeTerritoireType = 'epci'
      rerender(<Map versionTuiles="1-a" />)
      await waitFor(() => expect(carteTuiles.carte.sources.get('communes')?.tiles?.[0]).toContain('type=epci'))
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('AC5 : les destructeurs', () => {
  it('changement de type : source NEUVE (jamais setTiles), aucun état de l’ancien type', async () => {
    storeState.selectedCommune = '80001'
    const { rerender, Map } = await monter()
    await waitFor(() => expect(carteTuiles.carte?.etats.get(1)).toEqual({ selectionnee: true }))
    const carte = carteTuiles.carte

    storeState.selectedCommune = null
    storeState.activeTerritoireType = 'epci'
    // L'EPCI 84 et une sélection d'un autre type portant le même code : rien ne doit passer.
    storeState.selectedZone = { type: 'dep', code: '84', nom: 'Vaucluse' }
    rerender(<Map versionTuiles="1-a" />)

    await waitFor(() => expect(carte.sources.get('communes')?.tiles?.[0]).toContain('type=epci'))
    expect(carte.appels('setTiles')).toEqual([])
    const ordre = carte.journal.map(([op, id]) => `${op}:${id ?? ''}`)
    expect(ordre.lastIndexOf('removeSource:communes')).toBeLessThan(ordre.lastIndexOf('addSource:communes'))
    expect([...carte.etats.keys()]).toEqual([])
    expect(carte.etats.get(7)).toBeUndefined()
  })

  it('changement de fond : la source et ses couches sont reportées, aucune source reposée', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { rerender, Map } = await monter()
      await waitFor(() => expect(carteTuiles.carte?.sources.get('communes')).toBeDefined())
      const carte = carteTuiles.carte
      const poses = carte.appels('addSource').length

      storeState.mapStyle = 'satellite'
      rerender(<Map versionTuiles="1-a" />)
      await waitFor(() => expect(carte.appels('setStyle').length).toBeGreaterThanOrEqual(2))
      const options = carte.appels('setStyle').at(-1)![1] as { transformStyle: (p: unknown, s: unknown) => any }
      const precedent = {
        version: 8,
        sources: { communes: carte.sources.get('communes') },
        layers: carte.layers,
      }
      const suivant = options.transformStyle(precedent, { version: 8, sources: {}, layers: [{ id: 'fond', type: 'background' }] })
      expect(Object.keys(suivant.sources)).toContain('communes')
      expect(suivant.layers.map((l: { id: string }) => l.id)).toEqual(
        ['fond', ...carte.layers.filter((l) => l.id.startsWith('communes')).map((l) => l.id)],
      )

      // Le style a changé, la source a survécu : le filet ne repose rien, il repose les états.
      carte.emettre('styledata')
      await vi.advanceTimersByTimeAsync(150)
      expect(carte.appels('addSource')).toHaveLength(poses)
      expect(carte.appels('removeFeatureState').length).toBeGreaterThan(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('source perdue par une reconstruction : le filet styledata la repose, en tuiles', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      await monter()
      await waitFor(() => expect(carteTuiles.carte?.sources.get('communes')).toBeDefined())
      const carte = carteTuiles.carte
      for (const id of ['communes-choropleth', 'communes-line-selected', 'communes-line', 'communes-fill']) carte.removeLayer(id)
      carte.removeSource('communes')
      carte.emettre('styledata')
      await vi.advanceTimersByTimeAsync(10)
      expect(carte.sources.get('communes')?.type).toBe('vector')
      expect(demandes(/geojson/)).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('un type sans contours après un type en tuiles : la source et ses couches partent, le zoom minimal revient (D7-4)', async () => {
    const { rerender, Map } = await monter()
    await waitFor(() => expect(carteTuiles.carte?.sources.get('communes')?.type).toBe('vector'))
    const carte = carteTuiles.carte
    routes = () => json({ error: 'x', reason: 'contours-absents' }, 404)
    storeState.activeTerritoireType = 'epci'
    rerender(<Map versionTuiles="1-a" />)
    await waitFor(() => expect(carte.sources.get('communes')).toBeUndefined())
    expect(carte.minZoom).toBe(4)
    expect(carte.layers.filter((l) => String(l.id).startsWith('communes'))).toEqual([])
  })
})
