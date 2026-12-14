// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story 17-6 — routes mailles filtrées.
 *   - /api/especes/[cd_ref]/mailles       (espèce)
 *   - /api/taxons/[rang]/[cd_ref]/mailles  (taxon supra — miroir)
 *
 * Vérifie : paramètres temporels → clauses SQL correctes ; filtre absent = SQL
 * stateless identique à 8-7 (AC-CARTE.10) ; ETag + 304 (AC-CARTE.9) ;
 * fallback 42P01 / 501 inchangés (AC-CARTE.8) ; vm() multi-tenant inchangé.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/especeServerData', () => ({
  getTaxonLbNom: vi.fn(),
}))
vi.mock('@/lib/dbSchema', () => ({
  vm: (name: string) => `web.${name}`,
  USE_GEOM_SIMPLIFIED: true,
}))

import pool from '@/lib/db'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { GET as getEspeceMailles } from '../especes/[cd_ref]/mailles/route'
import { GET as getTaxonMailles } from '../taxons/[rang]/[cd_ref]/mailles/route'
import { buildTaxonMaillesSql } from '@/lib/taxonStatsQueries'

const mockQuery = vi.mocked(pool.query)
const mockGetTaxonLbNom = vi.mocked(getTaxonLbNom)

beforeEach(() => {
  mockQuery.mockReset()
  mockGetTaxonLbNom.mockReset()
})

const mailleRows = [
  { code_zone: 'E001N120', nb_obs: '42', geometry: { type: 'Polygon', coordinates: [] } },
  { code_zone: 'E002N120', nb_obs: '10', geometry: { type: 'Polygon', coordinates: [] } },
]

function callEspece(cdRef: string, qs = '') {
  const url = `http://localhost/api/especes/${cdRef}/mailles${qs ? '?' + qs : ''}`
  return getEspeceMailles(new Request(url), { params: Promise.resolve({ cd_ref: cdRef }) })
}

function callTaxon(rang: string, cdRef: string, qs = '') {
  const url = `http://localhost/api/taxons/${rang}/${cdRef}/mailles${qs ? '?' + qs : ''}`
  return getTaxonMailles(new Request(url), { params: Promise.resolve({ rang, cd_ref: cdRef }) })
}

// ─────────────────── Route espèce /mailles ───────────────────────────────────

describe('GET /api/especes/[cd_ref]/mailles', () => {
  it('cd_ref invalide → 400, aucune requête', async () => {
    const res = await callEspece('abc')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('sans filtre → SQL identique à stateless (AC-CARTE.10)', async () => {
    mockQuery.mockResolvedValue({ rows: mailleRows } as never)
    await callEspece('67890')

    const { sql: statelessSql } = buildTaxonMaillesSql('web.observatoire_mailles', 'web.geom_simplified', 'cd_ref')
    const calledSql = mockQuery.mock.calls[0]?.[0] as string
    expect(calledSql).toBe(statelessSql)

    const calledParams = mockQuery.mock.calls[0]?.[1] as unknown[]
    expect(calledParams).toEqual([67890])
  })

  it('?mois=5,6 → clause mois_obs dans le SQL, params [cdRef, [5,6]]', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await callEspece('67890', 'mois=5,6')

    const calledSql = mockQuery.mock.calls[0]?.[0] as string
    expect(calledSql).toContain('mois_obs = ANY($2::int[])')

    const calledParams = mockQuery.mock.calls[0]?.[1] as unknown[]
    expect(calledParams).toEqual([67890, [5, 6]])
  })

  it('?annee_min=2010&annee_max=2022 → clauses an_obs dans le SQL', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await callEspece('67890', 'annee_min=2010&annee_max=2022')

    const calledSql = mockQuery.mock.calls[0]?.[0] as string
    expect(calledSql).toContain('an_obs >= $2')
    expect(calledSql).toContain('an_obs <= $3')

    const calledParams = mockQuery.mock.calls[0]?.[1] as unknown[]
    expect(calledParams).toEqual([67890, 2010, 2022])
  })

  it('combinaison mois+annee → clauses et params cohérents', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await callEspece('67890', 'mois=3&annee_min=2018&annees=2018,2019')

    const calledSql = mockQuery.mock.calls[0]?.[0] as string
    expect(calledSql).toContain('mois_obs = ANY($2::int[])')
    expect(calledSql).toContain('an_obs >= $3')
    expect(calledSql).toContain('an_obs = ANY($4::int[])')

    const calledParams = mockQuery.mock.calls[0]?.[1] as unknown[]
    expect(calledParams).toEqual([67890, [3], 2018, [2018, 2019]])
  })

  it('features renvoyées avec nb_obs numérique', async () => {
    mockQuery.mockResolvedValue({ rows: mailleRows } as never)
    const res = await callEspece('67890')
    const body = await res.json() as { features: { properties: { nb_obs: number } }[] }
    expect(body.features[0].properties.nb_obs).toBe(42)
    expect(body.features[1].properties.nb_obs).toBe(10)
  })

  it('ETag présent dans la réponse (AC-CARTE.9)', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    const res = await callEspece('67890', 'mois=5')
    expect(res.headers.get('etag')).toBeTruthy()
  })

  it('If-None-Match correspondant → 304 (AC-CARTE.9)', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    // Première requête pour obtenir l'ETag
    const first = await callEspece('67890', 'mois=5')
    const etag = first.headers.get('etag') ?? ''

    // Deuxième requête avec If-None-Match
    const url = 'http://localhost/api/especes/67890/mailles?mois=5'
    const req = new Request(url, { headers: { 'if-none-match': etag } })
    const second = await getEspeceMailles(req, { params: Promise.resolve({ cd_ref: '67890' }) })
    expect(second.status).toBe(304)
    // ETag dérivé de la data → la DB est requêtée pour le calculer (le 304 économise
    // la sérialisation + le transfert du body, pas la requête). Et il VARIE au REFRESH VM.
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('42P01 → 200 features=[] (gracieux multi-tenant)', async () => {
    mockQuery.mockRejectedValue({ code: '42P01' })
    const res = await callEspece('67890')
    expect(res.status).toBe(200)
    const body = await res.json() as { features: unknown[] }
    expect(body.features).toEqual([])
  })
})

// ─────────────────── Route taxon /mailles ────────────────────────────────────

describe('GET /api/taxons/[rang]/[cd_ref]/mailles', () => {
  it('rang invalide → 400', async () => {
    const res = await callTaxon('genre', '12345')
    expect(res.status).toBe(400)
  })

  it('cd_ref invalide → 400', async () => {
    const res = await callTaxon('classe', 'abc')
    expect(res.status).toBe(400)
  })

  it('lbNom null → 200 features=[]', async () => {
    mockGetTaxonLbNom.mockResolvedValue(null)
    const res = await callTaxon('classe', '12345')
    expect(res.status).toBe(200)
    const body = await res.json() as { features: unknown[] }
    expect(body.features).toEqual([])
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('sans filtre → SQL stateless identique à 8-7 (AC-CARTE.10 miroir)', async () => {
    mockGetTaxonLbNom.mockResolvedValue('Aves')
    mockQuery.mockResolvedValue({ rows: mailleRows } as never)
    await callTaxon('classe', '12345')

    const { sql: statelessSql } = buildTaxonMaillesSql('web.observatoire_mailles', 'web.geom_simplified', 'classe')
    const calledSql = mockQuery.mock.calls[0]?.[0] as string
    expect(calledSql).toBe(statelessSql)
  })

  it('?mois=5 → clause mois_obs dans le SQL (miroir)', async () => {
    mockGetTaxonLbNom.mockResolvedValue('Aves')
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await callTaxon('classe', '12345', 'mois=5')

    const calledSql = mockQuery.mock.calls[0]?.[0] as string
    expect(calledSql).toContain('mois_obs = ANY($2::int[])')
  })

  it('ETag présent + 304 sur If-None-Match correspondant', async () => {
    mockGetTaxonLbNom.mockResolvedValue('Aves')
    mockQuery.mockResolvedValue({ rows: [] } as never)
    const first = await callTaxon('classe', '12345', 'mois=5')
    const etag = first.headers.get('etag') ?? ''

    const url = 'http://localhost/api/taxons/classe/12345/mailles?mois=5'
    const req = new Request(url, { headers: { 'if-none-match': etag } })
    const second = await getTaxonMailles(req, { params: Promise.resolve({ rang: 'classe', cd_ref: '12345' }) })
    expect(second.status).toBe(304)
    // getTaxonLbNom appelé 2× (1 par requête, pour résoudre le périmètre).
    expect(mockGetTaxonLbNom).toHaveBeenCalledTimes(2)
    // ETag dérivé de la data → pool.query appelé 2× (le 304 économise body + transfert,
    // pas la requête) ; l'ETag VARIE au REFRESH VM (pas de choroplèthe périmée).
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })
})
