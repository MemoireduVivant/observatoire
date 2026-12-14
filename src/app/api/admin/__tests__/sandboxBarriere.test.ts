// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-revue-demo` (AC4, constat B5-C-06) : sur une instance qui pose
 * `SANDBOX_ADMIN_ENABLED` et dont la barrière `site_access` est active, une lecture anonyme de
 * `/api/admin/*` rend le même verdict que le reste du site. Avant, le bac à sable levait la garde
 * NextAuth et la barrière n'était jamais consultée : un anonyme lisait les agrégats d'une
 * instance privée.
 *
 * INV-011 (énoncé canonique: docs/invariants/README.md) — ancre-test.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

const barriere = vi.hoisted(() => ({ etat: { kind: 'activee', version: 1 } as { kind: string; version?: number } }))

vi.mock('@/auth', () => ({ auth: vi.fn(async () => null) }))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() }, pool: { query: vi.fn() } }))
vi.mock('@/lib/siteAccessEtat', () => ({ lireEtatSiteAccess: vi.fn(async () => barriere.etat) }))
vi.mock('@/lib/seuilEmprise', () => ({
  lireEtatEmprise: vi.fn(async () => ({ publiee: true, partsCalculees: true })),
  filtreEmpriseActif: vi.fn(() => true),
}))
vi.mock('@/lib/territoireConfigServeur', () => ({
  resolveTerritoireConfig: vi.fn(async () => ({ areaTypeCode: 'COM' })),
}))

import pool from '@/lib/db'
import { GET as getZonesEmprise } from '../zones-emprise/route'
import { GET as getConfig } from '../config/route'

const mockQuery = vi.mocked(pool.query)
const JETON = 'jeton-de-service-de-test-assez-long-32c'

beforeEach(() => {
  mockQuery.mockReset()
  mockQuery.mockResolvedValue({ rows: [{ genre: 'bord', code: '80001', libelle: 'Zone X', part: 0.5, nb_obs: 1234 }] } as never)
  barriere.etat = { kind: 'activee', version: 1 }
  vi.unstubAllEnvs()
  vi.stubEnv('SANDBOX_ADMIN_ENABLED', 'true')
  vi.stubEnv('AUTH_SECRET', 'secret-de-test')
  vi.stubEnv('SITE_ACCESS_SERVICE_TOKEN', JETON)
})

describe('bac à sable, barrière active : la lecture anonyme passe par la barrière', () => {
  it('sans cookie d’accès, GET /api/admin/zones-emprise rend 401 et ne lit aucune donnée', async () => {
    const res = await getZonesEmprise(new Request('http://x/api/admin/zones-emprise?type=com&codes=80001'))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'site_access_required' })
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('sans cookie d’accès, GET /api/admin/config rend 401 lui aussi', async () => {
    const res = await getConfig(new Request('http://x/api/admin/config'))
    expect(res.status).toBe(401)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('avec un credential de la barrière (badge de service), la lecture est servie', async () => {
    const res = await getZonesEmprise(
      new Request('http://x/api/admin/zones-emprise?type=com&codes=80001', { headers: { authorization: `Bearer ${JETON}` } }),
    )
    expect(res.status).toBe(200)
  })

  it('barrière désactivée : la lecture du bac à sable est servie, comme avant', async () => {
    barriere.etat = { kind: 'desactivee' }
    const res = await getZonesEmprise(new Request('http://x/api/admin/zones-emprise?type=com&codes=80001'))
    expect(res.status).toBe(200)
  })

  it('sans le drapeau, l’anonyme garde son 401 habituel (contrôle)', async () => {
    vi.stubEnv('SANDBOX_ADMIN_ENABLED', '')
    barriere.etat = { kind: 'desactivee' }
    const res = await getZonesEmprise(new Request('http://x/api/admin/zones-emprise?type=com'))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Non autorisé' })
  })
})
