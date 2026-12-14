// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — /api/territoires/calendar
 *
 * Stratégie : mock de pool.query, appel direct du handler.
 * Couvre : filtre mono-mois dans le SQL (AC1), discrimination PNR/RNN (AC2),
 *          erreurs 400 code manquant et type non supporté (AC5), plus aucun identifiant de
 *          nomenclature (statuts lus par code dans la couche, story `backlog-sensibilite-5b`).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

// Story A5 — la requête principale passe par `queryWithTimeout` (ceinture de route) ; le
// délégué ne transmet que (sql, params) pour garder les assertions historiques lisibles.
// ⚠️ A8 — la valeur ci-dessous est **INERTE** : le délégué ignore son 3ᵉ argument, et la route
// ne s'en sert que pour composer un message de journal. Ne JAMAIS la lire comme la ceinture
// réelle ni y écrire une assertion d'ordre : elle comparerait le mock à lui-même. La garde de
// la vraie valeur vit dans `src/lib/__tests__/db.poolHygiene.test.ts`.
vi.mock('@/lib/db', () => {
  const query = vi.fn()
  const queryWithTimeout = vi.fn((sql: unknown, params: unknown) => query(sql, params))
  return {
    default: { query },
    queryWithTimeout,
    PG_STATEMENT_TIMEOUT: '57014',
    TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS: 30_000,
  }
})
// Story A5 — la garde de volume a ses propres tests ; neutralisée ici pour que `mockQuery`
// reste dédié à la requête de la route.
vi.mock('@/lib/territoireVolume', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/territoireVolume')>()),
  decideVolumeTerritoire: vi.fn(async () => ({ tooLarge: false, nbObs: 1_000 })),
}))

// Story backlog-perimetre-regnes-admin — périmètre LIBRE (instance sans ligne
// `admin_config['perimetre_regnes']`, le cas nominal). Sans ce mock, le résolveur
// lirait `admin_config` via `pool.query` et deviendrait le PREMIER appel du fichier,
// décalant les assertions SQL ci-dessous. Câblage réel couvert par la garde statique
// `src/lib/__tests__/perimetreRegnesCablage.test.ts`.
vi.mock('@/lib/perimetreRegnes', () => ({
  getPerimetreRegnes: async () => ({ regnes: [] }),
  sqlFiltreRegne: () => ({ clause: '', params: [] }),
  sqlPerimetreRegne: () => ({ joins: '', clause: '', params: [] }),
}))


import pool from '@/lib/db'
import { GET } from '../route'
import { attendreSeuleLaCarteDesTypes } from '@/test/carteDesTypes'

const mockQuery = vi.mocked(pool.query)

function makeRequest(params: Record<string, string>) {
  const url = new URL('http://localhost/api/territoires/calendar')
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v))
  return new Request(url.toString())
}

beforeEach(() => {
  mockQuery.mockReset()
  mockQuery.mockResolvedValue({ rows: [] } as any)
})

describe('GET /api/territoires/calendar', () => {
  it('Test 1 — SQL contient le filtre mono-mois date_trunc (AC1)', async () => {
    const res = await GET(makeRequest({ type: 'com', code: '80021' }))
    expect(res.status).toBe(200)
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).toContain("date_trunc('month', z.date_min) = date_trunc('month', z.date_max)")
  })

  it('Test 2 — type=pnr → $1 = PNR (bat.type_code discrimine PNR) (AC2)', async () => {
    const res = await GET(makeRequest({ type: 'pnr', code: 'PNR-001' }))
    expect(res.status).toBe(200)
    const params = mockQuery.mock.calls[0][1] as unknown[]
    expect(params[0]).toBe('PNR')
    expect(params[1]).toBe('PNR-001')
  })

  it('Test 3 — type=rnn → $1 = RNN (bat.type_code discrimine RNN, pas de fuite PNR↔RNN) (AC2)', async () => {
    const res = await GET(makeRequest({ type: 'rnn', code: 'RNN-001' }))
    expect(res.status).toBe(200)
    const params = mockQuery.mock.calls[0][1] as unknown[]
    expect(params[0]).toBe('RNN')
    expect(params[1]).toBe('RNN-001')
  })

  it('Test 4 — code manquant → 400', async () => {
    const res = await GET(makeRequest({ type: 'com' }))
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('Test 5 — type non supporté → 400', async () => {
    const res = await GET(makeRequest({ type: 'inconnu', code: '12345' }))
    expect(res.status).toBe(400)
    attendreSeuleLaCarteDesTypes(mockQuery, 'inconnu')
  })

  it('Test 6 : plus aucun identifiant de nomenclature, deux paramètres seulement au périmètre libre', async () => {
    const res = await GET(makeRequest({ type: 'com', code: '80021' }))
    expect(res.status).toBe(200)
    const params = mockQuery.mock.calls[0][1] as unknown[]
    expect(params).toEqual(['COM', '80021'])
    expect(mockQuery.mock.calls[0][0] as string).not.toMatch(/id_nomenclature|ref_nomenclatures/)
  })
})
