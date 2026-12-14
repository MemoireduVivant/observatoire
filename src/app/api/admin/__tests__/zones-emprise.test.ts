// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests de la route GET /api/admin/zones-emprise (story `backlog-territoires-6`, AC7) : les parts de
 * surface d'un type pour l'aperçu de l'écran « Zones montrées autour du territoire ».
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import { auth } from '@/auth'
import pool from '@/lib/db'
import { SQL_ETAT_EMPRISE, viderCachesSeuilEmprise } from '@/lib/seuilEmprise'
import { SQL_COMPTES_EMPRISE, SQL_ZONES_EMPRISE } from '@/lib/zonesEmpriseSql'
import { GET } from '../zones-emprise/route'

const mockAuth = vi.mocked(auth)
const mockQuery = vi.mocked(pool.query)
const req = (q: string) => new Request(`http://localhost/api/admin/zones-emprise?${q}`)

function base(etat: { parts: boolean; publiee: boolean }, panne = false) {
  mockQuery.mockImplementation((async (sql: string) => {
    if (sql === SQL_ETAT_EMPRISE) return { rows: [etat] }
    if (panne) throw new Error('base indisponible')
    if (sql === SQL_COMPTES_EMPRISE) {
      return { rows: [{ genre: 'contenue', zones: 100 }, { genre: 'nulle', zones: 40 }, { genre: 'bord', zones: 1 }] }
    }
    if (sql === SQL_ZONES_EMPRISE) {
      return {
        rows: [
          { genre: 'bord', code: 'b05', libelle: 'Bord', part: 0.05, nb_obs: '30' },
          { genre: 'nulle', code: 'n1', libelle: 'Voisine', part: 0, nb_obs: '500' },
          { genre: 'exception', code: 'c1', libelle: 'Contenue', part: 1, nb_obs: null },
        ],
      }
    }
    return { rows: [] }
  }) as never)
}

beforeEach(() => {
  mockAuth.mockReset()
  mockQuery.mockReset()
  viderCachesSeuilEmprise()
})

describe('GET /api/admin/zones-emprise', () => {
  it('401 sans session (hors bac à sable)', async () => {
    mockAuth.mockResolvedValue(null as never)
    base({ parts: true, publiee: true })
    expect((await GET(req('type=com'))).status).toBe(401)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('400 pour un type inconnu ou l’emprise elle-même', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as never)
    base({ parts: true, publiee: true })
    expect((await GET(req('type=nope!'))).status).toBe(400)
    expect((await GET(req('type=emprise'))).status).toBe(400)
  })

  it('sans emprise publiée : zones null, aucune lecture des parts', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as never)
    base({ parts: true, publiee: false })
    const corps = await (await GET(req('type=com'))).json()
    expect(corps).toEqual({ emprise: { publiee: false, partsCalculees: true }, type: 'com', zones: null })
    expect(mockQuery.mock.calls.every(([sql]) => sql === SQL_ETAT_EMPRISE)).toBe(true)
  })

  it('avec emprise : comptes par genre, zones de bord, nulles et exceptions, en paramètres', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as never)
    base({ parts: true, publiee: true })
    const res = await GET(req('type=com&codes=c1,%20c1,,x'))
    expect(res.status).toBe(200)
    const corps = await res.json()
    expect(corps.zones).toEqual({
      comptes: {
        contenue: 100,
        bord: 1,
        nulle: 40,
        inconnue: 0,
      },
      bord: [{ code: 'b05', libelle: 'Bord', part: 0.05, nbObs: 30 }],
      nulles: [{ code: 'n1', libelle: 'Voisine', part: 0, nbObs: 500 }],
      exceptions: [{ code: 'c1', libelle: 'Contenue', part: 1, nbObs: null }],
    })
    const appel = mockQuery.mock.calls.find(([sql]) => sql === SQL_ZONES_EMPRISE)!
    expect(appel[1]).toEqual(['COM', 'com', ['c1', 'x']])
    expect(SQL_ZONES_EMPRISE).toContain('FROM diffusion.zonage_zone z')
    expect(SQL_ZONES_EMPRISE).toMatch(/\n\s+JOIN web\.territoire_stats_summary s ON s\.area_type = \$2 AND s\.code = z\.code/)
  })

  it('base indisponible : 200 et indisponible, jamais un 500', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as never)
    base({ parts: true, publiee: true }, true)
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const res = await GET(req('type=com'))
    erreur.mockRestore()
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ zones: null, indisponible: true })
  })
})
