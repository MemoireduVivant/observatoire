// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — clé `default_world` côté route admin (story backlog-monde-par-defaut-url-racine,
 * volet AC3).
 *
 * Couvre :
 *  - AC3.1 : `default_world` ∈ ALLOWED_API_KEYS (écriture) ET ∉ PUBLIC_CONFIG_KEYS (lecture).
 *  - AC3.2 : POST valide → 200 + `invalidateDefaultWorldCache()` appelé.
 *  - AC3.3 : payloads invalides → 4xx, aucune écriture.
 *  - AC3.4 : PAS de gate croisé — préférence écrivable même en mono-monde (D4).
 *  - AC5.4 : INV-A étendu — l'écriture ne touche QUE la ligne `default_world`.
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
vi.mock('@/lib/betaFeatures', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  invalidateBetaFeaturesCache: vi.fn(),
}))
vi.mock('@/lib/appMode', () => ({
  invalidateAppModeCache: vi.fn(),
  invalidateDefaultWorldCache: vi.fn(),
}))

import pool from '@/lib/db'
import { invalidateDefaultWorldCache, invalidateAppModeCache } from '@/lib/appMode'
import { POST } from '../admin/config/route'
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'

const mockQuery = vi.mocked(pool.query)
const mockInvalidate = vi.mocked(invalidateDefaultWorldCache)

function postReq(key: string, data: unknown): Request {
  return new Request('http://localhost/api/admin/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ key, data }),
  })
}

beforeEach(() => {
  mockQuery.mockReset()
  vi.mocked(invalidateAppModeCache).mockReset()
  mockInvalidate.mockReset()
})

// ⚠️ DEUX assertions SÉPARÉES — jamais un test d'égalité des deux listes : elles divergent
// légitimement dans les deux sens (`app_mode`/`default_world` sont server-only ;
// `site_access`/`region_ref` ne sont pas écrits par cette route).
// ⚠️ Ce n'est PAS INV-002 (= gate `share_config` à sens unique) : la règle des whitelists
// jumelles a été retirée du registre en 22-3. Discipline de projet, pas invariant.
describe('AC3.1 — whitelists (deux assertions séparées)', () => {
  it('default_world est ÉCRIVABLE via l’API (ALLOWED_API_KEYS)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(postReq('default_world', { world: 'espece' }))
    expect(res.status).toBe(200) // pas de 400 « Clé invalide »
  })

  it('default_world n’est PAS servi en lecture publique (∉ PUBLIC_CONFIG_KEYS)', async () => {
    // La preuve directe : `getAdminConfig()` ignore la ligne — la clé n'apparaît jamais
    // dans la config publique, même présente en base. C'est VOULU (D7), pas un oubli.
    const { getAdminConfig } = await import('@/lib/adminConfig')
    mockQuery.mockResolvedValueOnce({
      rows: [
        { key: 'default_world', value: { world: 'espece' } },
        // Témoin : une clé PUBLIQUE dans le même lot. Sans lui, ce test passerait à VIDE
        // si `getAdminConfig` tombait dans son catch (→ défauts, sans default_world).
        { key: 'seo', value: { site_name: 'TEMOIN' } },
      ],
      rowCount: 2,
    } as never)
    const config = await getAdminConfig()

    expect(config.seo.site_name).toBe('TEMOIN') // la boucle de merge a bien tourné
    expect(config).not.toHaveProperty('default_world') // …et a bien ignoré la clé server-only
  })
})

describe('AC3.2 — POST valide invalide le cache', () => {
  it('200 + invalidateDefaultWorldCache() appelé', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(postReq('default_world', { world: 'espece' }))
    expect(res.status).toBe(200)
    expect(mockInvalidate).toHaveBeenCalledTimes(1)
  })

  it('AC5.4 — INV-A étendu : UNE seule ligne écrite, ciblant default_world', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    await POST(postReq('default_world', { world: 'espece' }))

    expect(mockQuery).toHaveBeenCalledTimes(1)
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toMatch(/ON CONFLICT \(key\)/)
    expect(params[0]).toBe('default_world')
    expect(JSON.parse(params[1] as string)).toEqual({ world: 'espece' })
    // Jamais app_mode, jamais features.
    expect(vi.mocked(invalidateAppModeCache)).not.toHaveBeenCalled()
  })
})

describe('AC3.3 — payloads invalides rejetés AVANT écriture', () => {
  // `'dual'` est un *mode*, pas un *monde* : le laisser passer produirait une valeur
  // que `isMonde()` rejetterait à la lecture ⇒ réglage silencieusement sans effet.
  const invalides: unknown[] = [{ world: 'dual' }, { world: '' }, { world: 42 }, {}, { world: null }]

  for (const data of invalides) {
    it(`rejette ${JSON.stringify(data)} sans écrire`, async () => {
      const res = await POST(postReq('default_world', data))
      expect([400, 422]).toContain(res.status)
      expect(mockQuery).not.toHaveBeenCalled()
      expect(mockInvalidate).not.toHaveBeenCalled()
    })
  }

  it('le schéma est .strict() — une clé inconnue est refusée, pas ignorée', () => {
    expect(ADMIN_SCHEMAS.default_world.safeParse({ world: 'espece', mode: 'dual' }).success).toBe(false)
  })
})

describe('AC3.4 — PAS de gate croisé (D4)', () => {
  it('écrire default_world=espece alors qu’app_mode=territoire retourne 200', async () => {
    // Le périmètre tranche à la LECTURE (landingFor), jamais à l'écriture : un gate ici ne
    // protégerait ni de l'ORDRE des changements, ni des écritures hors UI (psql/seed).
    // L'état {app_mode:'territoire', default_world:'espece'} est LÉGAL et le reste (D5).
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(postReq('default_world', { world: 'espece' }))
    expect(res.status).toBe(200)
  })
})

describe('previewAdminConfigSchema — default_world et app_mode PRÉVISUALISABLES (backlog-admin-04a)', () => {
  // ⚠️ Inversé le 2026-10-02 : ce test affirmait l'inverse (§Écarts #2,
  // « le preview transite à travers la redirection »). La 307 de `/` lit désormais le monde
  // prévisualisé ; le preview reste confiné à l'instance qui pose `SANDBOX_ADMIN_ENABLED`.
  it('le schéma preview porte app_mode et default_world (rouge d’origine : `unrecognized_keys`)', async () => {
    const { previewAdminConfigSchema } = await import('@/lib/adminSchemas')
    expect(previewAdminConfigSchema.safeParse({ default_world: { world: 'espece' } }).success).toBe(true)
    expect(previewAdminConfigSchema.safeParse({ app_mode: { mode: 'espece' } }).success).toBe(true)
  })

  it('…avec leurs schémas d’écriture : `dual` n’est jamais un monde, une clé inconnue est refusée', async () => {
    const { previewAdminConfigSchema } = await import('@/lib/adminSchemas')
    expect(previewAdminConfigSchema.safeParse({ default_world: { world: 'dual' } }).success).toBe(false)
    expect(previewAdminConfigSchema.safeParse({ default_world: { world: 'espece', x: 1 } }).success).toBe(false)
    expect(previewAdminConfigSchema.safeParse({ app_mode: { mode: 'tout' } }).success).toBe(false)
  })
})
