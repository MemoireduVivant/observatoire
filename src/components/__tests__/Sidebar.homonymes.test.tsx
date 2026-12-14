// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-communes-homonymes-departement` (AC3, AC6) : deux communes du même nom se
 * distinguent dans la liste de l'accueil.
 *
 * ⚠️ Le test traverse la VRAIE route `/api/territoires/stats` : les lignes de la base (avec les
 * faits de `zones_referentiel`) entrent par `pool.query`, la réponse JSON de la route nourrit la
 * Sidebar, qui rend `ZoneRow`. Une fixture déjà mise en forme ne pourrait pas rougir sur le code
 * d'avant la story, où la route servait « Abancourt » deux fois.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, cleanup, fireEvent, waitFor, screen } from '@testing-library/react'

// ─── La route : base mockée, porte du preview neutralisée ─────────────────────
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))
vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  const query = vi.fn()
  return { ...reel, default: { query }, queryWithTimeout: vi.fn((sql: unknown, params: unknown) => query(sql, params)) }
})

// ─── La Sidebar : même montage que Sidebar.test.tsx ───────────────────────────
const store = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  let state: Record<string, unknown> = {}
  return {
    get: () => state,
    init: (s: Record<string, unknown>) => { state = s; listeners.clear() },
    set: (patch: Record<string, unknown>) => {
      state = { ...state, ...patch }
      listeners.forEach((l) => l())
    },
    subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } },
  }
})
vi.mock('@/store/useAppStore', async () => {
  const React_ = await import('react')
  return {
    useAppStore: (selector?: (s: Record<string, unknown>) => unknown) => {
      const snap = React_.useSyncExternalStore(store.subscribe, store.get, store.get)
      return selector ? selector(snap) : snap
    },
  }
})
// Virtualiseur « tout monter » : jsdom ne calcule aucun layout (cf. Sidebar.test.tsx).
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 86,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({ index, start: index * 86, key: index, size: 86 })),
    measure: () => {},
    measureElement: () => {},
    scrollToIndex: vi.fn(),
    scrollToOffset: vi.fn(),
  }),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
const loadTerritoireStatsMock = vi.fn()
vi.mock('@/utils/csvLoader', () => ({
  loadTerritoireStats: (...args: unknown[]) => loadTerritoireStatsMock(...args),
}))
vi.mock('@/components/ChoroplethControls', () => ({ default: () => null }))
vi.mock('@/components/ChoroplethTaxoSearch', () => ({ default: () => null }))
vi.mock('@/components/ToggleSwitch', () => ({ default: () => null }))

import pool from '@/lib/db'
import { GET as getStats } from '@/app/api/territoires/stats/route'
import Sidebar from '../Sidebar'

const mockQuery = vi.mocked(pool.query)

/** Les lignes que rend la base : la VM jointe à `zones_referentiel`, triée par nom puis code. */
const LIGNES_BASE = [
  { code: '59001', nom: 'Abancourt', nb_obs: 3, nb_esp: 2, dep_nom: 'Nord', nom_ambigu: true, dep_ambigu: false },
  { code: '60001', nom: 'Abancourt', nb_obs: 12, nb_esp: 6, dep_nom: 'Oise', nom_ambigu: true, dep_ambigu: false },
  { code: '60002', nom: 'Abbecourt', nb_obs: 20, nb_esp: 5, dep_nom: null, nom_ambigu: null, dep_ambigu: null },
]

function baseState() {
  return {
    selectedCommune: null,
    setSelectedCommune: vi.fn((v: string | null) => store.set({ selectedCommune: v })),
    selectedZone: null,
    setSelectedZone: vi.fn((v: unknown) => store.set({ selectedZone: v })),
    showCommunes: true,
    setShowCommunes: vi.fn(),
    show3D: false,
    setShow3D: vi.fn(),
    mapStyle: 'streets',
    setMapStyle: vi.fn(),
    setCommuneData: vi.fn(),
    activeTerritoireType: 'com',
    setActiveTerritoireType: vi.fn(),
    typesTerritoire: null,
    adminBasemapsConfig: null,
    choroplethEnabled: false,
    choroplethError: null,
    choroplethConfigRows: null,
    setChoroplethEnabled: vi.fn(),
    choroplethFiltre: null,
  }
}

const libelles = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('[data-testid="zone-row"]')).map((r) => r.getAttribute('title'))

beforeEach(async () => {
  vi.clearAllMocks()
  store.init(baseState())
  Element.prototype.scrollIntoView = vi.fn() as unknown as Element['scrollIntoView']
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo']
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia

  mockQuery.mockResolvedValue({ rows: LIGNES_BASE } as never)
  const reponse = await getStats(new Request('http://localhost/api/territoires/stats?type=com'))
  const zones = await reponse.json()
  loadTerritoireStatsMock.mockResolvedValue(zones)
})

afterEach(() => cleanup())

describe('liste de l’accueil : communes homonymes', () => {
  it('Abancourt (Nord) et Abancourt (Oise) : deux libellés distincts, le nom unique reste nu', async () => {
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container } = render(<Sidebar />)
    await waitFor(() => expect(libelles(container)).toHaveLength(3))
    expect(libelles(container)).toEqual(['Abancourt (Nord)', 'Abancourt (Oise)', 'Abbecourt'])
    // La clé React reste le code : aucune collision signalée entre les deux Abancourt.
    expect(erreurs.mock.calls.some((c) => /same key/i.test(String(c[0])))).toBe(false)
    erreurs.mockRestore()
  })

  it('AC6 : « abancourt » trouve les deux communes', async () => {
    const { container } = render(<Sidebar />)
    await waitFor(() => expect(libelles(container)).toHaveLength(3))
    fireEvent.change(screen.getByPlaceholderText('Nom de la commune'), { target: { value: 'abancourt' } })
    await waitFor(() => expect(libelles(container)).toEqual(['Abancourt (Nord)', 'Abancourt (Oise)']))
  })
})
