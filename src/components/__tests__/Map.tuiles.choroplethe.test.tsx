// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La carte d'accueil en tuiles : choroplèthe et sélection en `feature-state`, garde de peinture,
 * zoom et marqueur par `/api/territoires/bbox/` (story `backlog-contours-4-carte-accueil-tuiles`,
 * AC3, AC4, AC6 ; D4-6 à D4-10, D4-12).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'
import { carteTuiles } from './helpers/maplibreTuiles'
import { viderCacheTableContours } from '@/lib/data/tableContours'
import { CHOROPLETH_MAX_ZOOM } from '@/lib/choroplethConstants'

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

const TABLE = {
  v: '1-a',
  type: 'com',
  paliers: { min: 3, max: 12 },
  emprise: [1.4, 49.9, 2.4, 50.4],
  zones: [
    { id: 1, code: '80001', nom: 'Abbeville' },
    { id: 2, code: '80002', nom: 'Ailly' },
    { id: 3, code: '62879', nom: 'Warluzel', sans_obs: true },
  ],
}

let resoudreTable: ((r: Response) => void) | null = null
let tableDifferee = false
const routeParDefaut = async (url: string): Promise<Response> => {
  if (url.includes('/tuiles/table/')) {
    if (tableDifferee) return new Promise((res) => { resoudreTable = res })
    return json(TABLE)
  }
  if (url.includes('/territoires/bbox/')) return json({ minLng: 1.7, minLat: 50.0, maxLng: 1.9, maxLat: 50.2, point: [1.83, 50.1] })
  return json({ error: 'non mocké' }, 500)
}
const fetchMock = vi.fn(routeParDefaut)
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  carteTuiles.reinitialiser()
  viderCacheTableContours()
  fetchMock.mockReset().mockImplementation(routeParDefaut)
  tableDifferee = false
  resoudreTable = null
  vi.stubGlobal('fetch', fetchMock)
  storeState = createMockStoreState({
    activeTerritoireType: 'com',
    choroplethEnabled: true,
    choroplethMetric: 'obs',
    choroplethLoading: false,
    choroplethData: [
      { code: '80001', nom: 'Abbeville', nb_obs: 120, nb_esp: 30 },
      { code: '80002', nom: 'Ailly', nb_obs: 4, nb_esp: 2 },
    ],
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function monter() {
  const { default: Map } = await import('../Map')
  const rendu = render(<Map versionTuiles="1-a" />)
  return { ...rendu, Map }
}
const coucheChoro = () => carteTuiles.carte?.getLayer('communes-choropleth')

describe('AC3 : le choroplèthe en feature-state', () => {
  it('valeurs posées par identifiant entier, 0 aux zones absentes, aucune écriture de la géométrie', async () => {
    await monter()
    await waitFor(() => expect(coucheChoro()).toBeDefined())
    const carte = carteTuiles.carte
    expect(carte.etats.get(1)).toEqual({ v: 120 })
    expect(carte.etats.get(2)).toEqual({ v: 4 })
    expect(carte.etats.get(3)).toEqual({ v: 0 })
    expect(carte.appels('setData')).toEqual([])
    const couche = coucheChoro()
    expect(couche['source-layer']).toBe('zones')
    expect(couche.maxzoom).toBe(CHOROPLETH_MAX_ZOOM)
    expect((couche.paint['fill-color'] as unknown[]).slice(0, 5)).toEqual(
      ['step', ['coalesce', ['feature-state', 'v'], -1], 'rgba(0,0,0,0)', 0, '#e8e8e8'],
    )
    expect(JSON.stringify(couche)).not.toContain('choropleth_value')
  })

  it('changer d’analyse ou de données ne retire ni ne recrée la source', async () => {
    const { rerender, Map } = await monter()
    await waitFor(() => expect(coucheChoro()).toBeDefined())
    const carte = carteTuiles.carte
    const avant = [carte.appels('addSource').length, carte.appels('removeSource').length]

    storeState.choroplethMetric = 'species'
    storeState.choroplethData = [{ code: '80002', nom: 'Ailly', nb_obs: 4, nb_esp: 2 }]
    rerender(<Map versionTuiles="1-a" />)
    await waitFor(() => expect(carte.etats.get(2)).toEqual({ v: 2 }))
    expect(carte.etats.get(1)).toEqual({ v: 0 })
    expect([carte.appels('addSource').length, carte.appels('removeSource').length]).toEqual(avant)
  })

  it('le repeint de palette garde l’expression des tuiles', async () => {
    const { rerender, Map } = await monter()
    await waitFor(() => expect(coucheChoro()).toBeDefined())
    storeState.choroplethRampPreview = 'viridis'
    rerender(<Map versionTuiles="1-a" />)
    await waitFor(() => expect(carteTuiles.carte.appels('setPaintProperty').some(([, , p]) => p === 'fill-color')).toBe(true))
    const repeint = carteTuiles.carte.appels('setPaintProperty').filter(([, , p]) => p === 'fill-color').at(-1)!
    expect((repeint[3] as unknown[])[1]).toEqual(['coalesce', ['feature-state', 'v'], -1])
  })
})

describe('AC6 : la garde de peinture tient en tuiles', () => {
  const sansCouche = async () => {
    await waitFor(() => expect(carteTuiles.carte?.sources.get('communes')).toBeDefined())
    // Laisse passer les effets qui suivent la pose de la source.
    await new Promise((r) => setTimeout(r, 20))
    expect(coucheChoro()).toBeUndefined()
  }

  it('sans-reponse (le vrai zéro []) : aucune couche', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    storeState.choroplethData = []
    await monter()
    await sansCouche()
  })

  it('jointure-vide : aucun code servi dans la table, aucune couche', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    storeState.choroplethData = [{ code: '99999', nom: 'Ailleurs', nb_obs: 3, nb_esp: 1 }]
    await monter()
    await sansCouche()
    expect(warn.mock.calls.some(([m]) => /jointure-vide/.test(String(m)))).toBe(true)
    // Aucun gris posé : la zone sans valeur reste sans état, donc transparente.
    expect(carteTuiles.carte.etats.get(1)?.v).toBeUndefined()
  })

  it('enrichissement-incomplet : une valeur servie non finie, aucune couche', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    storeState.choroplethData = [{ code: '80001', nom: 'Abbeville', nb_obs: null, nb_esp: 3 }]
    await monter()
    await sansCouche()
  })

  it('course : les données du choroplèthe arrivent AVANT la table, la couche se pose à son arrivée', async () => {
    tableDifferee = true
    await monter()
    await waitFor(() => expect(resoudreTable).not.toBeNull())
    expect(coucheChoro()).toBeUndefined()
    resoudreTable!(json(TABLE))
    await waitFor(() => expect(coucheChoro()).toBeDefined())
    expect(carteTuiles.carte.etats.get(1)).toEqual({ v: 120 })
  })
})

describe('AC4 : sélection, zoom et marqueur', () => {
  it('un clic traduit l’identifiant de la tuile en code par la table', async () => {
    await monter()
    await waitFor(() => expect(carteTuiles.carte?.getLayer('communes-fill')).toBeDefined())
    carteTuiles.carte.cliquer('communes-fill', [{ id: 2, properties: {} }])
    expect(storeState.setSelectedCommune).toHaveBeenCalledWith('80002')
  })

  it('sélection : contour allumé par l’état, choroplèthe retiré, zoom sur la bbox, marqueur sur le point', async () => {
    const { rerender, Map } = await monter()
    await waitFor(() => expect(coucheChoro()).toBeDefined())
    storeState.selectedCommune = '80001'
    rerender(<Map versionTuiles="1-a" />)
    const carte = carteTuiles.carte
    await waitFor(() => expect(carte.etats.get(1)?.selectionnee).toBe(true))
    expect(coucheChoro()).toBeUndefined()
    await waitFor(() => expect(carte.appels('fitBounds').some(([, , o]) => (o as { maxZoom?: number }).maxZoom === 14)).toBe(true))
    expect(fetchMock.mock.calls.map(([u]) => String(u))).toContain('/api/territoires/bbox/?type=com&code=80001')
    const zoom = carte.appels('fitBounds').find(([, , o]) => (o as { maxZoom?: number }).maxZoom === 14)!
    expect(zoom[1]).toEqual([[1.7, 50.0], [1.9, 50.2]])
    expect(zoom[2]).toEqual({ padding: 100, maxZoom: 14 })

    carte.emettre('moveend')
    expect(carteTuiles.marqueurs.at(-1)?.point).toEqual([1.83, 50.1])
    expect(carteTuiles.marqueurs.at(-1)?.element.textContent).toBe('i')
  })

  it('une zone sans observation porte l’étiquette « 0 observation »', async () => {
    const { rerender, Map } = await monter()
    await waitFor(() => expect(carteTuiles.carte?.sources.get('communes')).toBeDefined())
    storeState.selectedCommune = '62879'
    rerender(<Map versionTuiles="1-a" />)
    await waitFor(() => expect(carteTuiles.carte.uniques.moveend?.length).toBeGreaterThan(0))
    carteTuiles.carte.emettre('moveend')
    expect(carteTuiles.marqueurs.at(-1)?.element.textContent).toBe('0 observation')
  })

  it('désélection : retour sur l’emprise de la table', async () => {
    const { rerender, Map } = await monter()
    await waitFor(() => expect(carteTuiles.carte?.sources.get('communes')).toBeDefined())
    storeState.selectedCommune = '80001'
    rerender(<Map versionTuiles="1-a" />)
    await waitFor(() => expect(carteTuiles.carte.etats.get(1)?.selectionnee).toBe(true))
    storeState.selectedCommune = null
    rerender(<Map versionTuiles="1-a" />)
    await waitFor(() => expect(carteTuiles.carte.etats.get(1)?.selectionnee).toBeUndefined())
    const retour = carteTuiles.carte.appels('fitBounds').at(-1)!
    expect(retour[1]).toEqual([[1.4, 49.9], [2.4, 50.4]])
    expect((retour[2] as { duration: number }).duration).toBe(1000)
  })

  it('bbox en échec : la sélection reste, ni zoom ni marqueur, erreur nommée', async () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchMock.mockImplementation(async (url: string) => (url.includes('/tuiles/table/') ? json(TABLE) : json({ error: 'x' }, 503)))
    const { rerender, Map } = await monter()
    await waitFor(() => expect(carteTuiles.carte?.sources.get('communes')).toBeDefined())
    const zooms = carteTuiles.carte.appels('fitBounds').length
    storeState.selectedCommune = '80001'
    rerender(<Map versionTuiles="1-a" />)
    await waitFor(() => expect(erreur.mock.calls.some(([m]) => /Boîte de la zone com\/80001/.test(String(m)))).toBe(true))
    expect(carteTuiles.carte.etats.get(1)?.selectionnee).toBe(true)
    expect(carteTuiles.carte.appels('fitBounds')).toHaveLength(zooms)
  })
})
