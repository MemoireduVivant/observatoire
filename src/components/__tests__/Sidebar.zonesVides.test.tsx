// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-zones-vides-2-communes` (AC3, AC4, AC7) : une commune sans observation dans la
 * liste et la recherche de l'accueil.
 *
 * Le test traverse la VRAIE route `/api/territoires/stats` en `zones_affichees = referentiel` : la
 * base rend la ligne de Warluzel à 0 (branche `UNION ALL`), la réponse JSON nourrit la Sidebar.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, cleanup, fireEvent, waitFor, screen } from '@testing-library/react'

// ─── La route : base mockée, porte du preview neutralisée ─────────────────────
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
  getSeuilEmprisePrevisualise: async () => null,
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
import { SQL_ETAT_ZONES_VIDES, viderCachesZonesAffichees } from '@/lib/zonesAfficheesServeur'
import { SQL_ETAT_EMPRISE, viderCachesSeuilEmprise } from '@/lib/seuilEmprise'
import Sidebar from '../Sidebar'

const mockQuery = vi.mocked(pool.query)

const LIGNES_BASE = [
  { code: '62001', nom: 'Ablain-Saint-Nazaire', nb_obs: 40, nb_esp: 12, dep_nom: null, nom_ambigu: null, dep_ambigu: null },
  { code: '62879', nom: 'Warluzel', nb_obs: 0, nb_esp: 0, dep_nom: 'Pas-de-Calais', nom_ambigu: false, dep_ambigu: false },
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

const lignes = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('[data-testid="zone-row"]'))

beforeEach(async () => {
  vi.clearAllMocks()
  viderCachesZonesAffichees()
  viderCachesSeuilEmprise()
  store.init(baseState())
  Element.prototype.scrollIntoView = vi.fn() as unknown as Element['scrollIntoView']
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo']
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia

  mockQuery.mockImplementation((async (sql: string, params?: unknown[]) => {
    if (sql === SQL_ETAT_ZONES_VIDES) return { rows: [{ contours: true, parts_hors_liens: false }] }
    if (sql === SQL_ETAT_EMPRISE) return { rows: [{ parts: false, publiee: false }] }
    if (/admin_config/.test(sql)) return { rows: params?.[0] === 'zones_affichees' ? [{ value: { mode: 'referentiel' } }] : [] }
    if (/UNION ALL/.test(sql)) return { rows: LIGNES_BASE }
    return { rows: [] }
  }) as never)
  const reponse = await getStats(new Request('http://localhost/api/territoires/stats?type=com&accueil=1&zv=1'))
  loadTerritoireStatsMock.mockResolvedValue(await reponse.json())
})

afterEach(() => cleanup())

describe('liste de l’accueil : commune sans observation', () => {
  it('AC3 : la Sidebar demande les zones vides à la liste quand l’accueil les montre', async () => {
    render(<Sidebar zonesVidesAccueil />)
    await waitFor(() => expect(loadTerritoireStatsMock).toHaveBeenCalled())
    expect(loadTerritoireStatsMock.mock.calls[0][3]).toBe(true)
  })

  it('AC3 : sans le réglage, la Sidebar ne les demande pas', async () => {
    render(<Sidebar />)
    await waitFor(() => expect(loadTerritoireStatsMock).toHaveBeenCalled())
    expect(loadTerritoireStatsMock.mock.calls[0][3]).toBe(false)
  })

  it('AC4 : Warluzel listée « 0 obs. 0 esp. », sans icône de fiche ; la commune observée garde la sienne', async () => {
    const { container } = render(<Sidebar zonesVidesAccueil />)
    await waitFor(() => expect(lignes(container)).toHaveLength(2))
    const [observee, vide] = lignes(container)
    expect(vide.getAttribute('title')).toBe('Warluzel')
    expect(vide.textContent).toMatch(/0 obs\.\s*0 esp\./)
    expect(vide.querySelector('[title="Ouvrir la fiche territoire"]')).toBeNull()
    expect(observee.querySelector('[title="Ouvrir la fiche territoire"]')).not.toBeNull()
  })

  it('AC7 : « warluzel » trouve Warluzel', async () => {
    const { container } = render(<Sidebar zonesVidesAccueil />)
    await waitFor(() => expect(lignes(container)).toHaveLength(2))
    fireEvent.change(screen.getByPlaceholderText('Nom de la commune'), { target: { value: 'warluzel' } })
    await waitFor(() => expect(lignes(container).map((r) => r.getAttribute('title'))).toEqual(['Warluzel']))
    expect(screen.queryByText(/Aucune commune ne correspond/)).toBeNull()
  })

  it('AC7 : une recherche sans résultat le dit', async () => {
    const { container } = render(<Sidebar zonesVidesAccueil />)
    await waitFor(() => expect(lignes(container)).toHaveLength(2))
    fireEvent.change(screen.getByPlaceholderText('Nom de la commune'), { target: { value: 'saint pol' } })
    await waitFor(() => expect(lignes(container)).toHaveLength(0))
    expect(screen.getByText('Aucune commune ne correspond à « saint pol »')).not.toBeNull()
  })
})
