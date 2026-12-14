// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-05-bas-choropleth-style-cle`, AC1 (preuve du bug, écrite AVANT le
 * correctif) puis AC5 (le visiteur reçoit le style par la porte publique).
 *
 * ⛔ **Le bug, tel qu'il vivait en production.** Le visiteur ANONYME d'un tenant ne recevait
 * jamais le style choroplèthe réglé dans `/admin/carte` : `useChoroplethData` le lisait sur
 * `/api/admin/choropleth-config`, que le middleware (et la route elle-même) ferment par un 401
 * à toute requête sans session. Le `catch` était muet, et la carte peignait les rampes par
 * défaut. L'administrateur, lui, connecté, voyait ses couleurs : personne ne pouvait s'en
 * apercevoir depuis l'écran qui les règle.
 *
 * ⚠️ **Test d'INTÉGRATION, pas un test de hook à loaders doublés**, et c'est ce qui le rend
 * capable de rougir pour la bonne raison : le vrai hook, les vrais loaders (`fetchApi`,
 * `fetchAdminJson`), le vrai store et la VRAIE route `/api/choropleth-ui`. Seuls sont doublés
 * le réseau (un `fetch` qui joue le serveur d'un visiteur anonyme : 401 sur toute la branche
 * `/api/admin/`) et la base (`pool.query`). Doubler les loaders aurait prouvé ce qu'on leur
 * fait rendre, pas ce qu'un anonyme reçoit.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

// Même rebranchement que `src/app/api/__tests__/choropleth-ui.test.ts` : sous Vitest il n'y a
// aucun contexte de requête, donc la porte unique est rebranchée sur la lecture LIVE (pas de
// preview). Le chemin exercé est celui d'un visiteur sans `?preview=`.
vi.mock('@/lib/adminConfigEffective', async () => ({
  requetePorteUnPreview: async () => false,
  getAdminConfigForRequest: async () => (await import('@/lib/adminConfig')).getAdminConfig(),
}))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))

import pool from '@/lib/db'
import { GET as getChoroplethUi } from '@/app/api/choropleth-ui/route'
import { useChoroplethData } from '../useChoroplethData'
import { useAppStore } from '@/store/useAppStore'

const mockQuery = vi.mocked(pool.query)

/** Le style du TENANT, en base : une rampe que les défauts du produit ne portent pas. */
const RAMPE_TENANT = ['#fcfbfd', '#dadaeb', '#9e9ac8', '#6a51a3', '#3f007d']
const LIGNES_TABLE = [
  {
    metric: 'obs',
    color_start: RAMPE_TENANT[0],
    color_end: RAMPE_TENANT[4],
    ramp: RAMPE_TENANT,
    fill_opacity: 0.8,
    outline_color_light: '#123456',
    outline_color_dark: null,
  },
]

/** La base simulée : `admin_config` (lignes passées), `choropleth_config` (la table legacy). */
function baseSimulee(lignesAdminConfig: Array<{ key: string; value: unknown }>) {
  mockQuery.mockImplementation((async (sql: string) => {
    if (/choropleth_config/.test(sql)) return { rows: LIGNES_TABLE, rowCount: LIGNES_TABLE.length }
    if (/admin_config/.test(sql)) {
      return { rows: lignesAdminConfig.map((l) => ({ ...l, updated_at: new Date() })), rowCount: lignesAdminConfig.length }
    }
    return { rows: [], rowCount: 0 }
  }) as never)
}

/** Les URL que le hook a demandées au réseau, pour l'AC5. */
let appels: string[] = []

/** Le serveur d'un visiteur ANONYME : toute la branche `/api/admin/` répond 401. */
function serveurAnonyme() {
  appels = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (entree: RequestInfo | URL) => {
      const url = String(entree)
      appels.push(url)
      if (url.includes('/api/admin/')) {
        return new Response(JSON.stringify({ error: 'Non autorisé' }), { status: 401 })
      }
      if (url.includes('/api/choropleth-ui')) return getChoroplethUi()
      // Données de la carte : vides, elles n'intéressent pas ce test.
      return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
    }),
  )
}

beforeEach(() => {
  mockQuery.mockReset()
  useAppStore.setState({ choroplethEnabled: true, choroplethColorConfig: null, choroplethConfigRows: null })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AC1 : le visiteur ANONYME reçoit le style du tenant', () => {
  it('⭐ instance non migrée (table seule, clé absente) : la carte peint la rampe du TENANT', async () => {
    baseSimulee([])
    serveurAnonyme()
    renderHook(() => useChoroplethData())

    await waitFor(() => {
      expect(useAppStore.getState().choroplethColorConfig?.obs?.ramp).toEqual(RAMPE_TENANT)
    })
    const obs = useAppStore.getState().choroplethColorConfig!.obs
    expect(obs.fill_opacity).toBe(0.8)
    expect(obs.outline_color_light).toBe('#123456')
    expect(obs.outline_color_dark).toBeNull()
  })

  it('⭐ instance migrée (clé `choropleth_style` présente) : la clé fait foi, pas la table', async () => {
    baseSimulee([
      {
        key: 'choropleth_style',
        value: {
          obs: { ramp: ['#000000', '#ffffff'], fill_opacity: 0.6, outline_color_light: null, outline_color_dark: null },
        },
      },
    ])
    serveurAnonyme()
    renderHook(() => useChoroplethData())

    await waitFor(() => {
      expect(useAppStore.getState().choroplethColorConfig?.obs?.ramp).toEqual(['#000000', '#ffffff'])
    })
    expect(useAppStore.getState().choroplethColorConfig!.obs.fill_opacity).toBe(0.6)
  })
})

describe('réessai : une coupure au chargement ne fige pas les rampes par défaut', () => {
  it('⭐ le jeton « Réessayer » ramène le style du tenant', async () => {
    baseSimulee([])
    serveurAnonyme()
    // Les DEUX premiers appels à la route publique échouent (bootstrap, et premier essai de
    // l'effet de style) : c'est la coupure réseau du chargement.
    const fetchServeur = vi.mocked(fetch)
    const servir = fetchServeur.getMockImplementation()!
    let echecs = 0
    fetchServeur.mockImplementation(async (entree) => {
      if (String(entree).includes('/api/choropleth-ui') && echecs < 2) {
        echecs++
        appels.push(String(entree))
        return new Response('{}', { status: 503 })
      }
      return servir(entree)
    })
    renderHook(() => useChoroplethData())
    await waitFor(() => expect(echecs).toBe(2))
    expect(useAppStore.getState().choroplethColorConfig).toBeNull()

    useAppStore.setState({ choroplethReloadToken: useAppStore.getState().choroplethReloadToken + 1 })

    await waitFor(() => {
      expect(useAppStore.getState().choroplethColorConfig?.obs?.ramp).toEqual(RAMPE_TENANT)
    })
  })
})

describe('AC5 : la porte publique, et elle seule', () => {
  it('⛔ le hook ne sollicite plus AUCUNE route `/api/admin/` depuis l’accueil public', async () => {
    baseSimulee([])
    serveurAnonyme()
    renderHook(() => useChoroplethData())

    await waitFor(() => {
      expect(useAppStore.getState().choroplethColorConfig).not.toBeNull()
    })
    expect(appels.some((u) => u.includes('/api/choropleth-ui'))).toBe(true)
    expect(appels.filter((u) => u.includes('/api/admin/'))).toEqual([])
  })
})

describe('backlog-admin-26, AC6 : l’épaisseur des contours arrive au store par le bootstrap', () => {
  it('le store démarre à 1, le cran « Normal »', () => {
    // Valeur initiale du slice, lue sur un store neuf (pas l'état laissé par un autre test).
    expect(useAppStore.getInitialState().choroplethOutlineWidthFactor).toBe(1)
  })

  it('⭐ le réglage du tenant est posé, que le choroplèthe soit actif ou non', async () => {
    useAppStore.setState({ choroplethEnabled: false, choroplethOutlineWidthFactor: 1 })
    baseSimulee([{ key: 'choropleth_style', value: { outline_width_factor: 0.5 } }])
    serveurAnonyme()
    renderHook(() => useChoroplethData())
    await waitFor(() => expect(useAppStore.getState().choroplethOutlineWidthFactor).toBe(0.5))
  })

  it('une réponse d’un serveur antérieur, sans le champ, donne 1, jamais `undefined`', async () => {
    useAppStore.setState({ choroplethOutlineWidthFactor: 0.5 })
    appels = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (entree: RequestInfo | URL) => {
        appels.push(String(entree))
        const corps = String(entree).includes('/api/choropleth-ui') ? { allowed_ranks: ['groupe'] } : []
        return new Response(JSON.stringify(corps), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }),
    )
    renderHook(() => useChoroplethData())
    await waitFor(() => expect(appels.some((u) => u.includes('/api/choropleth-ui'))).toBe(true))
    await waitFor(() => expect(useAppStore.getState().choroplethOutlineWidthFactor).toBe(1))
  })
})
