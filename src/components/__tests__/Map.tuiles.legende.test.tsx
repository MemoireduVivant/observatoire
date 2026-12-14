// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La légende du choroplèthe suit ce que la carte en tuiles peint vraiment (story
 * `backlog-contours-7-retrait`, D7-6) : les cas de `Map.choroplethPaintGuard.test.tsx`,
 * `Map.choroplethBootstrap.test.tsx` et `Map.cadrageEmprise.test.tsx`, écrits pour le chemin
 * GeoJSON retiré, portés sur la source vectorielle. Les quatre motifs de la garde et la course
 * « données avant la table » vivent dans `Map.tuiles.choroplethe.test.tsx`.
 *
 * ⚠️ La légende ne lit que le store : elle ne peut pas déduire seule que la carte a refusé de
 * peindre. Sans le câblage `paintBlocked` / `zonesGrises`, AC1 du lot `-h` troquerait un mensonge
 * (carte grise) pour un autre (seuils quantiles au-dessus d'une carte que plus rien ne peint).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'
import { carteTuiles } from './helpers/maplibreTuiles'
import { viderCacheTableContours } from '@/lib/data/tableContours'
import { CHOROPLETH_FIT_MAX_ZOOM } from '@/lib/choroplethConstants'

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
  ],
}

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })
let tableAbsente = false
const fetchMock = vi.fn(async (url: string) => {
  if (url.includes('/tuiles/table/')) return tableAbsente ? json({ error: 'x', reason: 'contours-absents' }, 404) : json(TABLE)
  if (url.includes('/territoires/bbox/')) return json({ minLng: 1.7, minLat: 50.0, maxLng: 1.9, maxLat: 50.2, point: [1.83, 50.1] })
  return json({ error: 'non mocké' }, 500)
})

const etatCarte = (overrides: Record<string, unknown>) =>
  createMockStoreState({
    activeTerritoireType: 'com',
    choroplethEnabled: true,
    choroplethMetric: 'obs',
    choroplethLoading: false,
    ...overrides,
  })

let warn: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  carteTuiles.reinitialiser()
  viderCacheTableContours()
  // `mockReset`, pas `mockClear` : depuis vitest 4, le `vi.restoreAllMocks()` de l'`afterEach` ne
  // remet plus un `vi.fn` à son implémentation d'origine (il ne restaure que les `vi.spyOn`). Un
  // `mockImplementation` posé dans un test (cas epci) fuirait sinon dans les suivants ; `mockReset`
  // rend l'implémentation passée à `vi.fn(…)`.
  fetchMock.mockReset()
  tableAbsente = false
  vi.stubGlobal('fetch', fetchMock)
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function monter(props: Record<string, unknown> = {}) {
  const { default: Map } = await import('../Map')
  const rendu = render(<Map versionTuiles="1-a" {...props} />)
  return { ...rendu, Map }
}
const sourcePosee = () => waitFor(() => expect(carteTuiles.carte?.sources.get('communes')).toBeDefined())

describe('la légende suit la garde de peinture (AC1 du lot -h, en tuiles)', () => {
  it('fait TAIRE la légende quand la garde bloque (jointure vide)', async () => {
    storeState = etatCarte({ choroplethData: [{ code: 'CODE-INCONNU', nb_obs: 42, nb_esp: 7 }] })
    await monter()
    await sourcePosee()
    await new Promise((r) => setTimeout(r, 20))
    // `legendTitle` de l'analyse `obs`, présent dans le seul état `ready`.
    expect(screen.queryByText('Observations')).toBeNull()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('jointure-vide'))
  })

  it('LAISSE PARLER la légende dans le cas nominal (un câblage qui bloque toujours passerait le cas ci-dessus)', async () => {
    storeState = etatCarte({ choroplethData: [{ code: '80001', nb_obs: 10, nb_esp: 3 }] })
    await monter()
    await waitFor(() => expect(screen.queryByText('Observations')).not.toBeNull())
  })

  it('vrai zéro (`[]`) : la carte se tait, la légende le VERBALISE', async () => {
    storeState = etatCarte({ choroplethData: [] })
    await monter()
    await sourcePosee()
    await waitFor(() => expect(screen.getByText('Aucune donnée à afficher pour cette analyse.')).toBeTruthy())
    expect(carteTuiles.carte.getLayer('communes-choropleth')).toBeUndefined()
  })

  it('tait « gris = aucune observation » quand toutes les zones portent des données', async () => {
    storeState = etatCarte({
      choroplethData: [
        { code: '80001', nb_obs: 10, nb_esp: 3 },
        { code: '80002', nb_obs: 50, nb_esp: 12 },
      ],
    })
    await monter()
    await waitFor(() => expect(screen.queryByText(/classes · quantiles/)).not.toBeNull())
    expect(screen.queryByText(/gris = aucune observation/)).toBeNull()
  })

  it('dit « gris = aucune observation » dès qu’une zone de la table est absente de la réponse', async () => {
    // 80002 absente : vrai zéro, état `v = 0`, gris d'absence.
    storeState = etatCarte({ choroplethData: [{ code: '80001', nb_obs: 10, nb_esp: 3 }] })
    await monter()
    await waitFor(() => expect(screen.queryByText(/gris = aucune observation/)).not.toBeNull())
    expect(carteTuiles.carte.etats.get(2)).toEqual({ v: 0 })
  })

  it('ne pose JAMAIS deux fois la couche, et ne boucle pas (aucune auto-notification)', async () => {
    storeState = etatCarte({ choroplethData: [{ code: '80001', nb_obs: 10, nb_esp: 3 }] })
    await monter()
    await waitFor(() => expect(carteTuiles.carte?.getLayer('communes-choropleth')).toBeDefined())
    await new Promise((r) => setTimeout(r, 50))
    expect(carteTuiles.carte.appels('addLayer').filter(([, id]) => id === 'communes-choropleth')).toHaveLength(1)
    expect(carteTuiles.carte.appels('removeFeatureState').length).toBeLessThan(10)
  })
})

/**
 * La branche « pas de source » de l'effet : elle s'exécute AVANT toute lecture des états de
 * données. La rendre inconditionnelle court-circuitait les rangs `loading`, `error` et `empty` du
 * réducteur de la légende (mutation-check du 2026-08-02). Sans VM, la source n'arrive jamais.
 */
describe('source absente (instance sans VM) : le drapeau ne mange pas les états de `-g1`', () => {
  beforeEach(() => { tableAbsente = true })

  it('FAIT TAIRE la légende quand la réponse est arrivée et qu’aucune carte ne la porte', async () => {
    storeState = etatCarte({ choroplethData: [{ code: '80001', nb_obs: 10, nb_esp: 3 }] })
    await monter()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 30))
    expect(carteTuiles.carte.sources.has('communes')).toBe(false)
    expect(screen.queryByText('Observations')).toBeNull()
  })

  it('LAISSE le squelette de chargement quand la réponse est encore en vol', async () => {
    storeState = etatCarte({ choroplethData: null, choroplethLoading: true })
    await monter()
    await new Promise((r) => setTimeout(r, 30))
    expect(carteTuiles.carte.sources.has('communes')).toBe(false)
    expect(screen.getByText('Chargement de l’analyse…')).toBeTruthy()
  })
})

describe('cadrage sur l’emprise de l’instance (story backlog-territoires-3, D3-7)', () => {
  it('avec une emprise publiée : atterrissage et retour à la désélection visent sa boîte, options inchangées', async () => {
    storeState = etatCarte({ choroplethEnabled: false, choroplethData: null })
    const emprise = [[0, 1], [2, 3]]
    const { rerender, Map } = await monter({ cadrageEmprise: emprise })
    await sourcePosee()
    await waitFor(() => expect(carteTuiles.carte.appels('fitBounds').length).toBeGreaterThan(0))
    const atterrissage = carteTuiles.carte.appels('fitBounds')[0]
    expect(atterrissage[1]).toEqual(emprise)
    expect(atterrissage[2]).toMatchObject({ padding: 50, maxZoom: CHOROPLETH_FIT_MAX_ZOOM, duration: 1200 })

    storeState.selectedCommune = '80001'
    rerender(<Map versionTuiles="1-a" cadrageEmprise={emprise} />)
    await waitFor(() => expect(carteTuiles.carte.etats.get(1)?.selectionnee).toBe(true))
    storeState.selectedCommune = null
    rerender(<Map versionTuiles="1-a" cadrageEmprise={emprise} />)
    await waitFor(() => expect(carteTuiles.carte.etats.get(1)?.selectionnee).toBeUndefined())
    const retour = carteTuiles.carte.appels('fitBounds').at(-1)!
    expect(retour[1]).toEqual(emprise)
    expect(retour[2]).toMatchObject({ padding: 50, maxZoom: CHOROPLETH_FIT_MAX_ZOOM, duration: 1000 })
  })

  it('un autre type (epci) : la désélection d’une zone revient aussi à l’emprise publiée', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/tuiles/table/')) return json({ ...TABLE, type: 'epci', zones: [{ id: 5, code: '200070837', nom: 'CC Ponthieu' }] })
      return json({ minLng: 1.7, minLat: 50.0, maxLng: 1.9, maxLat: 50.2, point: [1.83, 50.1] })
    })
    storeState = etatCarte({ activeTerritoireType: 'epci', choroplethEnabled: false, choroplethData: null })
    const emprise = [[0, 1], [2, 3]]
    const { rerender, Map } = await monter({ cadrageEmprise: emprise })
    await sourcePosee()
    storeState.selectedZone = { type: 'epci', code: '200070837', nom: 'CC Ponthieu' }
    rerender(<Map versionTuiles="1-a" cadrageEmprise={emprise} />)
    await waitFor(() => expect(carteTuiles.carte.etats.get(5)?.selectionnee).toBe(true))
    storeState.selectedZone = null
    rerender(<Map versionTuiles="1-a" cadrageEmprise={emprise} />)
    await waitFor(() => expect(carteTuiles.carte.etats.get(5)?.selectionnee).toBeUndefined())
    expect(carteTuiles.carte.appels('fitBounds').at(-1)![1]).toEqual(emprise)
  })
})
