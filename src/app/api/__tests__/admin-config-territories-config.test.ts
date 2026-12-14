// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests : clé `territories_config` côté route admin (story `backlog-territoires-5-registre-admin-chevron`,
 * D5-5, AC3). Une clé de type inconnue, ou un type générique allumé alors qu'il ne peut pas être
 * proposé, est refusée en 422, la clé nommée ; une ligne aux sept clés historiques passe comme
 * avant la story, sans requête de plus.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))
vi.mock('@/auth', () => ({ auth: vi.fn(async () => ({ user: { name: 'admin' } })) }))
vi.mock('@/lib/csrf', () => ({ requireCsrfHeader: vi.fn(() => null) }))

import pool from '@/lib/db'
import { POST } from '../admin/config/route'
import { TERRITOIRE_ORDER } from '@/lib/territoireConfig'
import { sqlRegistreTypes } from '@/lib/territoireConfigServeur'

const mockQuery = vi.mocked(pool.query)

function postReq(data: unknown): Request {
  return new Request('http://localhost/api/admin/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ key: 'territories_config', data }),
  })
}

const entree = (key: string, enabled = true, order = 0) => ({ key, label: key, enabled, order })
const LIGNE_SEPT_CLES = TERRITOIRE_ORDER.map((k, i) => entree(k, k !== 'mailles', i))

/** Le registre : `m5` construit, `dep` à construire, rendu à la lecture du registre ; l'UPSERT ensuite. */
function brancherBase(registre: unknown[] | Error): void {
  mockQuery.mockImplementation((async (sql: string) => {
    if (sql === sqlRegistreTypes()) {
      if (registre instanceof Error) throw registre
      return { rows: registre }
    }
    return { rows: [{ updated_at: new Date(), version: '2026-10-15 10:00:00.000001+00' }], rowCount: 1 }
  }) as never)
}
const ligne = (id_type: string, construit = true) => ({
  id_type, code_source: id_type.toUpperCase(), libelle: `Lib ${id_type}`, libelle_singulier: id_type,
  famille: 'administratif', construit,
})
const REGISTRE = [ligne('m5'), ligne('dep', false)]

const ecritures = () => mockQuery.mock.calls.filter(([sql]) => String(sql).includes('INSERT INTO'))
const lecturesDuRegistre = () => mockQuery.mock.calls.filter(([sql]) => sql === sqlRegistreTypes())

beforeEach(() => {
  mockQuery.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('territories_config : écriture (AC3)', () => {
  it('ligne aux sept clés : 200, aucune lecture du registre (statu quo)', async () => {
    brancherBase(REGISTRE)
    const res = await POST(postReq(LIGNE_SEPT_CLES))
    expect(res.status).toBe(200)
    expect(lecturesDuRegistre()).toHaveLength(0)
    expect(ecritures()).toHaveLength(1)
  })

  it('générique proposable allumé : 200', async () => {
    brancherBase(REGISTRE)
    const res = await POST(postReq([...LIGNE_SEPT_CLES, entree('m5', true, 7)]))
    expect(res.status).toBe(200)
    expect(ecritures()).toHaveLength(1)
  })

  it('clé inconnue : 422, la clé nommée, rien d’écrit', async () => {
    brancherBase(REGISTRE)
    const res = await POST(postReq([...LIGNE_SEPT_CLES, entree('foo', false, 7)]))
    expect(res.status).toBe(422)
    expect(JSON.stringify(await res.json())).toContain('foo')
    expect(ecritures()).toHaveLength(0)
  })

  it('générique pas encore construit allumé : 422 avec la raison ; éteint : 200', async () => {
    brancherBase(REGISTRE)
    const refuse = await POST(postReq([entree('dep', true)]))
    expect(refuse.status).toBe(422)
    expect(JSON.stringify(await refuse.json())).toContain('pas encore construit')
    expect(ecritures()).toHaveLength(0)
    const accepte = await POST(postReq([entree('dep', false)]))
    expect(accepte.status).toBe(200)
  })

  it('générique construit allumé : accepté sans lire son état ; vide ou à une seule zone, il est éteint à la lecture', async () => {
    // La route d'écriture ne lit aucun compte (garde de concordance) : l'état « vide » ou « une
    // seule zone » se juge à l'écran (verrou) et à la lecture (`resolveTypesTerritoire` l'éteint).
    brancherBase(REGISTRE)
    const res = await POST(postReq([entree('m5', true)]))
    expect(res.status).toBe(200)
    expect(mockQuery.mock.calls.every(([sql]) => !/total_obs|nb_zones/.test(String(sql)))).toBe(true)
  })

  it('instance sans zonage (42P01) : toute clé générique est inconnue', async () => {
    brancherBase(Object.assign(new Error('relation does not exist'), { code: '42P01' }))
    const res = await POST(postReq([entree('m5', false)]))
    expect(res.status).toBe(422)
    expect(JSON.stringify(await res.json())).toContain('Type de territoire inconnu : m5')
  })

  it('registre illisible : générique refusé (réessayer), rien d’écrit', async () => {
    brancherBase(new Error('timeout'))
    const res = await POST(postReq([entree('m5', false)]))
    expect(res.status).toBe(422)
    expect(JSON.stringify(await res.json())).toContain('Réessayez')
    expect(ecritures()).toHaveLength(0)
  })
})
