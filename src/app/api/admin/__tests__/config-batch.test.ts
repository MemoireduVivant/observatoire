// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-06-enregistrement-atomique` : la route par lot `POST /api/admin/config/batch`.
 *
 * Ce que ces tests prouvent, sur un client de pool simulé (`pool.connect`) :
 *  - les portes (CSRF, `auth()`, bac à sable, 401) précèdent TOUT accès à la base (AC1) ;
 *  - un lot mal formé (400) ou une valeur refusée (422) ne fait jamais `BEGIN` (AC2) ;
 *  - une erreur au milieu du lot fait `ROLLBACK` et rend le client (AC3) ;
 *  - une version périmée rend 409 et n'écrit rien (AC5) ;
 *  - les invalidations suivent le `COMMIT`, une fois par clé (AC6).
 *
 * ⚠️ Ce qu'ils ne prouvent PAS : la sémantique réelle de PostgreSQL (verrou, `NOW()` de début de
 * transaction). Le serveur Playwright n'a pas de base ; la preuve est ici sur l'ORDRE des requêtes.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

const client = { query: vi.fn(), release: vi.fn() }
vi.mock('@/lib/db', () => ({ default: { query: vi.fn(), connect: vi.fn() } }))
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: () => unknown) => fn,
}))
vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/betaFeatures', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/betaFeatures')>()),
  invalidateBetaFeaturesCache: vi.fn(),
}))
vi.mock('@/lib/appMode', () => ({
  invalidateAppModeCache: vi.fn(),
  invalidateDefaultWorldCache: vi.fn(),
}))

import { revalidateTag } from 'next/cache'
import { auth } from '@/auth'
import pool from '@/lib/db'
import { invalidateBetaFeaturesCache } from '@/lib/betaFeatures'
import { SANDBOX_LECTURE_SEULE } from '@/lib/sandboxAdmin'
import { POST } from '../config/batch/route'
import { GET } from '../config/route'
import { cleTableDe, CLES_LOGIQUES_ECRITURE, preparerEcritureApi } from '@/lib/adminConfigEcriture'

const mockAuth = vi.mocked(auth)
const mockConnect = vi.mocked(pool.connect)
const mockPoolQuery = vi.mocked(pool.query)

const req = (body: unknown, csrf = true) =>
  new Request('http://localhost/api/admin/config/batch/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(csrf ? { 'X-Requested-With': 'XMLHttpRequest' } : {}),
    },
    body: JSON.stringify(body),
  })

/** Les requêtes passées au client, réduites à leur premier mot-clé utile. */
const sqlPasses = () =>
  client.query.mock.calls.map(([sql]) => {
    const s = String(sql).trim()
    if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(s)) return s
    if (/FOR UPDATE/.test(s)) return 'LOCK'
    if (/unnest/.test(s)) return 'VERSIONS'
    if (/^INSERT/.test(s)) return 'INSERT'
    if (/^SELECT value/.test(s)) return 'ANTERIORITE'
    return s.slice(0, 20)
  })

const THEME = { primary_ramp: ['#2d5016'] }

const ecritOk = (t = '2026-10-03 10:00:00.000100+00') => ({
  rows: [{ updated_at: new Date('2026-10-03T10:00:00Z'), version: t }],
  rowCount: 1,
})

beforeEach(() => {
  vi.clearAllMocks()
  delete process.env.SANDBOX_ADMIN_ENABLED
  mockAuth.mockResolvedValue({ user: { name: 'admin' } } as never)
  mockConnect.mockResolvedValue(client as never)
  client.query.mockImplementation(async (sql: string) => {
    if (/^INSERT/.test(String(sql).trim())) return ecritOk()
    return { rows: [], rowCount: 0 }
  })
})

describe('AC1 — les portes précèdent tout accès à la base', () => {
  it('CSRF absent ⇒ 403, aucune connexion', async () => {
    const res = await POST(req({ changes: [{ key: 'theme', data: THEME }] }, false))
    expect(res.status).toBe(403)
    expect(mockConnect).not.toHaveBeenCalled()
  })

  it('bac à sable anonyme ⇒ 403 machine, `pool.connect` jamais appelé', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    mockAuth.mockResolvedValue(null as never)
    const res = await POST(req({ changes: [{ key: 'theme', data: THEME }] }))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: SANDBOX_LECTURE_SEULE })
    expect(mockConnect).not.toHaveBeenCalled()
    expect(mockPoolQuery).not.toHaveBeenCalled()
  })

  it('sans session hors bac à sable ⇒ 401, aucune connexion', async () => {
    mockAuth.mockResolvedValue(null as never)
    const res = await POST(req({ changes: [{ key: 'theme', data: THEME }] }))
    expect(res.status).toBe(401)
    expect(mockConnect).not.toHaveBeenCalled()
  })
})

describe('AC2 — rien ne s’écrit tant que tout le lot n’est pas valide', () => {
  it('clé hors whitelist ⇒ 400 sans `BEGIN`', async () => {
    const res = await POST(req({ changes: [{ key: 'theme', data: THEME }, { key: 'admin_auth', data: {} }] }))
    expect(res.status).toBe(400)
    expect(mockConnect).not.toHaveBeenCalled()
  })

  it('lot vide ⇒ 400', async () => {
    expect((await POST(req({ changes: [] }))).status).toBe(400)
    expect((await POST(req({}))).status).toBe(400)
    expect(mockConnect).not.toHaveBeenCalled()
  })

  it('même clé deux fois ⇒ 400 ; écriture entière et écriture de chemin de la même clé de table ⇒ 400', async () => {
    const deuxFois = await POST(req({ changes: [{ key: 'theme', data: THEME }, { key: 'theme', data: THEME }] }))
    expect(deuxFois.status).toBe(400)
    const melange = await POST(
      req({
        changes: [
          { key: 'features', data: {} },
          { key: 'features_fiche', data: { chart_info: true } },
        ],
      })
    )
    expect(melange.status).toBe(400)
    expect(mockConnect).not.toHaveBeenCalled()
  })

  it('deux écritures de CHEMIN de `features` (fiche, espèces) sont admises dans un même lot', async () => {
    const res = await POST(
      req({
        changes: [
          { key: 'features_fiche', data: { chart_info: true } },
          { key: 'features_especes', data: { show_apropos_especes: false } },
        ],
      })
    )
    expect(res.status).toBe(200)
  })

  it('valeur refusée sur la 2ᵉ entrée ⇒ 422 qui nomme la clé, sans `BEGIN`', async () => {
    const res = await POST(
      req({
        changes: [
          { key: 'app_mode', data: { mode: 'dual' } },
          { key: 'theme', data: { primary_ramp: ['pas-une-couleur'] } },
        ],
      })
    )
    expect(res.status).toBe(422)
    const corps = await res.json()
    expect(corps.cle).toBe('theme')
    expect(corps.champ).toBe('primary_ramp.0')
    expect(typeof corps.raison).toBe('string')
    expect(mockConnect).not.toHaveBeenCalled()
  })

  it('jeton de version mal formé ⇒ 400 sans `BEGIN`', async () => {
    const res = await POST(req({ changes: [{ key: 'app_mode', data: { mode: 'dual' }, version: 'hier' }] }))
    expect(res.status).toBe(400)
    expect(mockConnect).not.toHaveBeenCalled()
  })
})

describe('Revue 06 — correctifs', () => {
  it('une date impossible (forme valide) ⇒ 400 sans connexion', async () => {
    for (const version of ['2026-13-45 10:00:00+00', '2026-02-30 10:00:00+00', '2026-01-01 25:00:00+00']) {
      const res = await POST(req({ changes: [{ key: 'app_mode', data: { mode: 'dual' }, version }] }))
      expect(res.status, version).toBe(400)
    }
    expect(mockConnect).not.toHaveBeenCalled()
  })

  it('une invalidation qui lève APRÈS COMMIT ne transforme pas la réponse en échec', async () => {
    client.query.mockImplementation(async (sql: string) => {
      if (/^INSERT/.test(String(sql).trim())) return ecritOk()
      return { rows: [], rowCount: 0 }
    })
    vi.mocked(revalidateTag).mockImplementation(() => {
      throw new Error('cache KO')
    })
    const res = await POST(req({ changes: [{ key: 'theme', data: THEME }] }))
    expect(res.status).toBe(200)
    expect(sqlPasses()).toContain('COMMIT')
  })

  it('`pool.connect` qui rejette ⇒ 500 JSON, jamais une exception brute', async () => {
    mockConnect.mockRejectedValueOnce(new Error('pool saturé'))
    const res = await POST(req({ changes: [{ key: 'theme', data: THEME }] }))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Erreur de sauvegarde' })
  })
})

describe('AC3 — une transaction, un client, rendu quoi qu’il arrive', () => {
  it('chemin nominal : BEGIN, verrou, écritures dans l’ordre, COMMIT, client rendu', async () => {
    const res = await POST(
      req({
        changes: [
          { key: 'app_mode', data: { mode: 'dual' } },
          { key: 'beta_features', data: { pdf: true } },
        ],
      })
    )
    expect(res.status).toBe(200)
    expect(sqlPasses()).toEqual(['BEGIN', 'LOCK', 'INSERT', 'INSERT', 'COMMIT'])
    // Ordre du lot respecté, et verrou en ordre déterministe (trié).
    const inserts = client.query.mock.calls.filter(([s]) => /^INSERT/.test(String(s).trim()))
    expect(inserts.map(([, p]) => (p as unknown[])[0])).toEqual(['app_mode', 'beta_features'])
    const verrou = client.query.mock.calls.find(([s]) => /FOR UPDATE/.test(String(s)))!
    expect(verrou[1]).toEqual([['app_mode', 'beta_features']])
    expect(client.release).toHaveBeenCalledTimes(1)
  })

  it('erreur sur la 2ᵉ écriture d’un lot de 3 ⇒ ROLLBACK, la 1ʳᵉ n’est pas validée, client rendu, 500', async () => {
    let inserts = 0
    client.query.mockImplementation(async (sql: string) => {
      if (/^INSERT/.test(String(sql).trim())) {
        inserts += 1
        if (inserts === 2) throw Object.assign(new Error('relation "x" does not exist'), { code: '42P01' })
        return ecritOk()
      }
      return { rows: [], rowCount: 0 }
    })
    const res = await POST(
      req({
        changes: [
          { key: 'app_mode', data: { mode: 'dual' } },
          { key: 'beta_features', data: { pdf: true } },
          { key: 'default_world', data: { world: 'espece' } },
        ],
      })
    )
    expect(res.status).toBe(500)
    const corps = await res.json()
    expect(JSON.stringify(corps)).not.toMatch(/does not exist/)
    expect(sqlPasses()).toEqual(['BEGIN', 'LOCK', 'INSERT', 'INSERT', 'ROLLBACK'])
    expect(sqlPasses()).not.toContain('COMMIT')
    expect(client.release).toHaveBeenCalledTimes(1)
    expect(vi.mocked(revalidateTag)).not.toHaveBeenCalled()
  })

  it('un ROLLBACK qui échoue détruit le client au lieu de le rendre au pool', async () => {
    client.query.mockImplementation(async (sql: string) => {
      const s = String(sql).trim()
      if (/^INSERT/.test(s)) throw new Error('connexion perdue')
      if (s === 'ROLLBACK') throw new Error('connexion perdue')
      return { rows: [], rowCount: 0 }
    })
    const res = await POST(req({ changes: [{ key: 'app_mode', data: { mode: 'dual' } }] }))
    expect(res.status).toBe(500)
    expect(client.release).toHaveBeenCalledWith(true)
  })
})

describe('AC5 — conflit de version', () => {
  it('version différente ⇒ 409 avec les clés, ROLLBACK, aucune écriture', async () => {
    client.query.mockImplementation(async (sql: string) => {
      if (/unnest/.test(String(sql))) return { rows: [{ key: 'features' }], rowCount: 1 }
      if (/^INSERT/.test(String(sql).trim())) return ecritOk()
      return { rows: [], rowCount: 0 }
    })
    const res = await POST(
      req({
        changes: [
          { key: 'app_mode', data: { mode: 'dual' }, version: '2026-10-03 10:00:00.0001+00' },
          { key: 'features_fiche', data: { chart_info: true }, version: '2026-10-03 09:00:00.0004+00' },
        ],
      })
    )
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'conflit_version', cles: ['features_fiche'] })
    expect(sqlPasses()).toEqual(['BEGIN', 'LOCK', 'VERSIONS', 'ROLLBACK'])
    expect(client.release).toHaveBeenCalledTimes(1)
  })

  it('la version se compare EN SQL sur la clé de table, texte complet transmis tel quel', async () => {
    await POST(
      req({
        changes: [
          { key: 'kpi_placement_surface', data: { fiche: 'entete' }, version: '2026-10-03 10:00:00.000100+02' },
          { key: 'theme', data: THEME, version: null },
        ],
      })
    )
    const controle = client.query.mock.calls.find(([s]) => /unnest/.test(String(s)))!
    expect(String(controle[0])).toMatch(/::timestamptz/)
    expect(controle[1]).toEqual([
      ['kpi_placement', 'theme'],
      ['2026-10-03 10:00:00.000100+02', null],
    ])
  })

  it('version absente ⇒ aucun contrôle (écrans non migrés)', async () => {
    await POST(req({ changes: [{ key: 'app_mode', data: { mode: 'dual' } }] }))
    expect(sqlPasses()).not.toContain('VERSIONS')
  })
})

describe('AC6 — réponse et invalidations après COMMIT', () => {
  it('200 avec updated_at ISO et jetons par clé ; invalidations APRÈS COMMIT, une fois par clé', async () => {
    const ordre: string[] = []
    client.query.mockImplementation(async (sql: string) => {
      const s = String(sql).trim()
      if (s === 'COMMIT') ordre.push('COMMIT')
      if (/^INSERT/.test(s)) return ecritOk()
      return { rows: [], rowCount: 0 }
    })
    vi.mocked(revalidateTag).mockImplementation(() => {
      ordre.push('revalidate')
    })
    const res = await POST(
      req({
        changes: [
          { key: 'beta_features', data: { pdf: true } },
          { key: 'theme', data: THEME },
        ],
      })
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      updated_at: { beta_features: '2026-10-03T10:00:00.000Z', theme: '2026-10-03T10:00:00.000Z' },
      versions: { beta_features: '2026-10-03 10:00:00.000100+00', theme: '2026-10-03 10:00:00.000100+00' },
    })
    expect(ordre[0]).toBe('COMMIT')
    expect(ordre.filter((o) => o === 'revalidate')).toHaveLength(2)
    expect(vi.mocked(invalidateBetaFeaturesCache)).toHaveBeenCalledTimes(1)
  })
})

describe('Jeton de version (AC4)', () => {
  it('deux updated_at distants de 300 µs donnent deux jetons différents', async () => {
    // Même milliseconde côté JS : un jeton dérivé d'un `Date` les confondrait.
    const memeMs = new Date('2026-10-03T10:00:00.000Z')
    mockPoolQuery.mockImplementation(async (sql: unknown) => {
      if (/updated_at::text/.test(String(sql))) {
        return {
          rows: [
            { key: 'theme', updated_at: memeMs, version: '2026-10-03 10:00:00.000100+00' },
            { key: 'features', updated_at: memeMs, version: '2026-10-03 10:00:00.000400+00' },
          ],
        } as never
      }
      return { rows: [] } as never
    })
    const res = await GET()
    const corps = await res.json()
    expect(corps.versions.theme).not.toBe(corps.versions.features)
    expect(corps.versions).toEqual({
      theme: '2026-10-03 10:00:00.000100+00',
      features: '2026-10-03 10:00:00.000400+00',
      // Portées de `layout_config_monde` : `null` explicite quand la ligne est absente.
      'layout_config_monde.territoire': null,
      'layout_config_monde.espece': null,
    })
  })

  it('les versions passent par le même filtre de lecture que les valeurs (`admin_auth` absente)', async () => {
    mockPoolQuery.mockImplementation(async (sql: unknown) => {
      if (/updated_at::text/.test(String(sql))) {
        return {
          rows: [
            { key: 'admin_auth', updated_at: new Date(), version: '2026-10-03 10:00:00+00' },
            { key: 'theme', updated_at: new Date(), version: '2026-10-03 10:00:00+00' },
          ],
        } as never
      }
      return { rows: [] } as never
    })
    const corps = await (await GET()).json()
    expect(corps.versions.admin_auth).toBeUndefined()
    expect(corps.versions.theme).toBeDefined()
  })
})

describe('Noyau — clés logiques', () => {
  it('la clé de table déclarée d’une clé logique est bien celle que sa préparation écrit', () => {
    const exemples: Record<string, unknown> = {
      features_fiche: { chart_info: true },
      features_especes: { show_apropos_especes: false },
      features_annee_debut: { default_year_start: 2000 },
      features_territoire: { share: true },
      kpi_placement_surface: { fiche: 'entete' },
      // Story `backlog-sommaire-5-ecriture-layout-par-monde` (AC10) : une feuille d'un monde.
      layout_config_monde: { mondes: { espece: { presentation: { titres: 'page' } } } },
    }
    expect([...CLES_LOGIQUES_ECRITURE].sort()).toEqual(Object.keys(exemples).sort())
    for (const [cle, data] of Object.entries(exemples)) {
      const prep = preparerEcritureApi(cle, data)
      expect(prep.ok, cle).toBe(true)
      if (prep.ok) expect(prep.ecriture.cleTable).toBe(cleTableDe(cle))
    }
  })
})
