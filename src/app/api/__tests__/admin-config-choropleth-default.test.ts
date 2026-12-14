// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — clé `choropleth_default` côté route admin (story backlog-choropleth-d).
 *
 * Couvre :
 *  - AC2 : `choropleth_default` ∈ ALLOWED_API_KEYS (écriture, échec bruyant) ET ∈
 *    PUBLIC_CONFIG_KEYS (lecture publique — `getAdminConfig` la sert quand la ligne existe).
 *    ⚠️ Deux assertions SÉPARÉES, jamais un test d'égalité des deux listes. (Cette règle des
 *    whitelists jumelles n'est PAS INV-002 — elle a été retirée du registre en 22-3.)
 *  - AC8 : le schéma Zod refuse un filtre invalide (rang hors whitelist ; libellé au lieu d'un
 *    cd_ref_sp pour une espèce) ⇒ 4xx BRUYANT, aucune écriture.
 *  - Écriture valide → 200, UNE seule ligne écrite ciblant `choropleth_default`.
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
import { POST } from '../admin/config/route'
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'

const mockQuery = vi.mocked(pool.query)

function postReq(key: string, data: unknown): Request {
  return new Request('http://localhost/api/admin/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ key, data }),
  })
}

beforeEach(() => {
  mockQuery.mockReset()
})

// ⚠️ AC2 — deux assertions SÉPARÉES : ne jamais tester l'égalité des deux whitelists.
describe('AC2 — whitelists (écriture ET lecture publique)', () => {
  it('choropleth_default est ÉCRIVABLE via l’API (ALLOWED_API_KEYS)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(postReq('choropleth_default', { metric: 'species', filtre: null }))
    expect(res.status).toBe(200) // pas de 400 « Clé invalide »
  })

  it('choropleth_default EST servi en lecture publique (∈ PUBLIC_CONFIG_KEYS)', async () => {
    // La preuve directe : `getAdminConfig()` remonte la ligne. L'oublier serait un échec MUET —
    // le défaut tenant ne s'appliquerait jamais côté visiteur.
    const { getAdminConfig } = await import('@/lib/adminConfig')
    mockQuery.mockResolvedValueOnce({
      rows: [
        { key: 'choropleth_default', value: { metric: 'species', filtre: { rang: 'groupe', valeur: 'Oiseaux', label: 'Oiseaux' } } },
      ],
      rowCount: 1,
    } as never)
    const config = await getAdminConfig()
    expect(config.choropleth_default).toEqual({
      metric: 'species',
      filtre: { rang: 'groupe', valeur: 'Oiseaux', label: 'Oiseaux' },
    })
  })

  it('vierge (aucune ligne) ⇒ clé ABSENTE de la config (delete au merge, résout null → AC7)', async () => {
    const { getAdminConfig } = await import('@/lib/adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)
    const config = await getAdminConfig()
    expect(config).not.toHaveProperty('choropleth_default')
  })
})

describe('AC8 — filtre invalide rejeté AVANT écriture (schéma bruyant)', () => {
  const invalides: unknown[] = [
    { metric: 'obs', filtre: { rang: 'genre', valeur: 'Vulpes' } }, // rang hors whitelist
    { metric: 'obs', filtre: { rang: 'espece', valeur: 'Renard roux' } }, // libellé au lieu d'un cd_ref_sp
    { metric: 'obs', filtre: { rang: 'espece', valeur: '0' } }, // la fausse espèce du groupe NULL (revue backlog-noms-fr-0, F1)
    { metric: 'garbage', filtre: null }, // métrique hors whitelist
    { metric: 'obs', filtre: { rang: 'groupe' } }, // valeur manquante
    { metric: 'obs', filtre: { rang: 'groupe', valeur: 'Oiseaux', extra: 1 } }, // clé parasite (.strict)
    {}, // métrique manquante
  ]

  for (const data of invalides) {
    it(`rejette ${JSON.stringify(data)} sans écrire`, async () => {
      const res = await POST(postReq('choropleth_default', data))
      expect([400, 422]).toContain(res.status)
      expect(mockQuery).not.toHaveBeenCalled()
    })
  }

  it('le schéma est .strict() sur le filtre — une clé inconnue est refusée, pas ignorée', () => {
    expect(
      ADMIN_SCHEMAS.choropleth_default.safeParse({ metric: 'obs', filtre: { rang: 'groupe', valeur: 'Oiseaux', wat: true } }).success,
    ).toBe(false)
  })

  it('accepte une espèce dont la valeur est un cd_ref_sp entier', () => {
    expect(
      ADMIN_SCHEMAS.choropleth_default.safeParse({ metric: 'obs', filtre: { rang: 'espece', valeur: '60585', label: 'Vulpes vulpes' } }).success,
    ).toBe(true)
  })
})

describe('écriture valide — UNE ligne ciblant choropleth_default', () => {
  it('200 + UPSERT sur la clé choropleth_default avec la valeur postée', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const data = { metric: 'species', filtre: { rang: 'famille', valeur: 'Canidae', label: 'Canidés' } }
    const res = await POST(postReq('choropleth_default', data))
    expect(res.status).toBe(200)
    expect(mockQuery).toHaveBeenCalledTimes(1)
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toMatch(/ON CONFLICT \(key\)/)
    expect(params[0]).toBe('choropleth_default')
    expect(JSON.parse(params[1] as string)).toEqual(data)
  })
})
