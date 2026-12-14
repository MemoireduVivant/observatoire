// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — clé `kpi_placement` côté ROUTE ADMIN (story `backlog-kpi-placement-1-cle-resolveur`,
 * ajoutés en revue adverse le 2026-09-02).
 *
 * ⚠️ **Pourquoi ce fichier existe alors que `src/lib/__tests__/kpiPlacement.test.ts` teste déjà
 * les deux whitelists** : là-bas, la preuve est une garde de SOURCE (le littéral figure-t-il
 * dans le bon bloc ?). Elle mord sur la suppression de la ligne, mais elle ne dit rien de la
 * valeur EFFECTIVEMENT servie. La mutation la plus probable — un `delete merged['kpi_placement']`
 * ajouté par mimétisme avec `share_config` / `choropleth_default` / `representations_config`,
 * dont `adminConfig.ts` discute longuement à quelques lignes de là — laisse la garde de source
 * verte pendant que `getAdminConfig()` rend `undefined` et que la surface publique sert `'flux'`
 * pour toujours. Deux rideaux, deux portes : celui-ci est le COMPORTEMENT.
 *
 * Patron repris à l'identique de `admin-config-statuts.test.ts` (clé `statuts_config`).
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

describe('AC9 — whitelists : ÉCRITURE bruyante, LECTURE muette', () => {
  it('`kpi_placement` est ÉCRIVABLE via l’API (∈ ALLOWED_API_KEYS)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(postReq('kpi_placement', { fiche: 'entete' }))
    expect(res.status).toBe(200) // pas de 400 « Clé invalide »
  })

  it('`kpi_placement` EST servi en LECTURE (∈ PUBLIC_CONFIG_KEYS) — l’oubli serait MUET', async () => {
    const { getAdminConfig } = await import('@/lib/adminConfig')
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'kpi_placement', value: { fiche: 'entete' } }],
      rowCount: 1,
    } as never)
    const config = await getAdminConfig()
    // ⚠️ Une valeur PARTIELLE doit survivre intacte : `territoire` ne doit être ni matérialisé
    // par le défaut, ni perdu. C'est la promesse « le deep-merge en lecture EST la migration ».
    expect(config.kpi_placement).toEqual({ fiche: 'entete' })
  })

  it('instance vierge : le défaut `{}` est servi, aucune ligne DB requise (AC7)', async () => {
    const { getAdminConfig } = await import('@/lib/adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)
    const config = await getAdminConfig()
    expect(config.kpi_placement).toEqual({})
  })
})

describe('AC8 — le rejet est BRUYANT et vaut 422, jamais une coercition silencieuse', () => {
  it('une valeur hors enum est rejetée en 422 (pas 400, pas 200)', async () => {
    // ⚠️ Le 400 est réservé à une clé de SECTION inconnue (précédent C-AC2 de
    // `backlog-filtres-territoire-sections-avancees`). Confondre les deux rendrait le
    // diagnostic admin illisible.
    const res = await POST(postReq('kpi_placement', { fiche: 'nimporte_quoi' }))
    expect(res.status).toBe(422)
  })

  it('une clé inconnue dans le payload est rejetée en 422 (`.strict()`)', async () => {
    const res = await POST(postReq('kpi_placement', { futur: 'entete' }))
    expect(res.status).toBe(422)
  })

  it('une clé admin inexistante reste un 400 « Clé invalide » — les deux codes ne se confondent pas', async () => {
    const res = await POST(postReq('kpi_placement_typo', { fiche: 'entete' }))
    expect(res.status).toBe(400)
  })
})
