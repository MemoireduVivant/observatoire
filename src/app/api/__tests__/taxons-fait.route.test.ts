// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC4 — route Capsule Savoir taxon supra, **v2** (story backlog-capsule-savoir-v2).
 *   GET /api/taxons/[rang]/[cd_ref]/fait  →  { faits: FaitServi[] }  (liste ≤ 5)
 *
 * Mock `pool.query`. Vérifie : garde `isTaxonRangSupra` (espece/genre → 400),
 * validation cd_ref, requête paramétrée + `vm()` + colonne `catalogueRangCol`,
 * résolution LISTE (propres / complétion rang supérieur / `{ faits: [] }`), étiquette
 * vernaculaire (AC6), fallback gracieux 42P01 → 200 `{ faits: [] }`, 500 sans fuite.
 *
 * Séquence de requêtes : (1) catalogue, (2) taxon_facts. Depuis la série `backlog-noms-fr`
 * (story 4, D-N7), plus de (3) taxref : tous les nœuds servis sont des rangs supra, nommés par le
 * fichier des noms. Les `mockResolvedValueOnce` « vern » restants ne sont plus consommés.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { GET } from '../taxons/[rang]/[cd_ref]/fait/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
})

function call(rang: string, cdRef: string) {
  const url = `http://localhost/api/taxons/${rang}/${cdRef}/fait`
  return GET(new Request(url), { params: Promise.resolve({ rang, cd_ref: cdRef }) })
}

const CAT_ROW = {
  nom_valide: 'Cyanistes caeruleus',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Aves',
  ordre: 'Passeriformes',
  famille: 'Paridae',
  cd_ref_regne: 183716,
  cd_ref_phylum: 185694,
  cd_ref_classe: 185961,
  cd_ref_ordre: 186538,
  cd_ref_famille: 186623,
}

const factRow = (id: number, cd_ref: number, fact_rank = 0, titre = 'T', texte = 'Texte') => ({
  id,
  cd_ref,
  fact_rank,
  titre,
  texte,
  source: 'wikipedia_fr',
  source_url: 'https://x',
})

describe('GET /api/taxons/[rang]/[cd_ref]/fait (v2 liste)', () => {
  it('refuse un rang non supra (espece) → 400, aucune requête', async () => {
    const res = await call('espece', '186623')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('rang invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('refuse un rang non supra (genre) → 400', async () => {
    const res = await call('genre', '186623')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('cd_ref non numérique → 400, aucune requête', async () => {
    const res = await call('famille', 'abc')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('faits propres sur la famille → served = famille (herite=false), colonne + params corrects', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [CAT_ROW] } as never) // catalogue
      .mockResolvedValueOnce({ rows: [factRow(1, 186623, 0, 'Petits acrobates')] } as never) // faits
      .mockResolvedValueOnce({ rows: [] } as never) // vern
    const res = await call('famille', '186623')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.faits).toHaveLength(1)
    expect(body.faits[0].titre).toBe('Petits acrobates')
    expect(body.faits[0].served_cd_ref).toBe(186623)
    expect(body.faits[0].served_rang).toBe('famille')
    expect(body.faits[0].herite).toBe(false)

    const [catSql, catParams] = mockQuery.mock.calls[0]
    expect(catSql).toContain('web.observatoire_especes_catalogue')
    expect(catSql).toContain('WHERE cd_ref_famille = $1')
    expect(catParams).toEqual([186623])

    const [factSql, factParams] = mockQuery.mock.calls[1]
    expect(factSql).toContain('web.taxon_facts')
    expect(factParams).toEqual([[186623, 186538, 185961, 185694, 183716]])
  })

  it('complétion par un rang supérieur (règne) → herite=true + vernaculaire (AC6)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [CAT_ROW] } as never)
      .mockResolvedValueOnce({ rows: [factRow(5, 183716, 0, 'Les animaux')] } as never)
      .mockResolvedValueOnce({ rows: [{ cd_ref: 183716, nom_vern: 'Animaux' }] } as never)
    const res = await call('famille', '186623')
    const body = await res.json()
    expect(body.faits[0].served_cd_ref).toBe(183716)
    expect(body.faits[0].served_rang).toBe('regne')
    expect(body.faits[0].served_nom).toBe('Animalia')
    expect(body.faits[0].served_nom_vern).toBe('Animaux')
    expect(body.faits[0].herite).toBe(true)
  })

  it('backlog-noms-fr (D-N7) : le nom vient du fichier, jamais du nom_vern TaxRef ; aucune 3e requête', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [CAT_ROW] } as never)
      .mockResolvedValueOnce({ rows: [factRow(6, 185961, 0, 'Les oiseaux')] } as never)
    const body = await (await call('famille', '186623')).json()
    expect(body.faits[0].served_nom).toBe('Aves')
    expect(body.faits[0].served_nom_vern).toBe('Oiseaux')
    expect(mockQuery).toHaveBeenCalledTimes(2)
    expect(mockQuery.mock.calls.some(([sql]) => String(sql).includes('taxonomie.taxref'))).toBe(false)
  })

  it('backlog-noms-fr : rang absent du fichier ⇒ served_nom_vern null (l’étiquette dira le latin)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ ...CAT_ROW, ordre: 'Xyziformes' }] } as never)
      .mockResolvedValueOnce({ rows: [factRow(7, 186538, 0, 'Ordre')] } as never)
    const body = await (await call('famille', '186623')).json()
    expect(body.faits[0].served_nom).toBe('Xyziformes')
    expect(body.faits[0].served_nom_vern).toBeNull()
  })

  it('aucun fait dans l’ascendance → { faits: [] }', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [CAT_ROW] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
    const res = await call('classe', '185961')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ faits: [] })
  })

  it('catalogue absent (42P01) mais faits DIRECTS présents → servis (best-effort)', async () => {
    mockQuery
      .mockRejectedValueOnce(Object.assign(new Error('no catalogue'), { code: '42P01' })) // catalogue swallow
      .mockResolvedValueOnce({ rows: [factRow(1, 186623)] } as never) // faits directs
      .mockResolvedValueOnce({ rows: [] } as never) // vern
    const res = await call('famille', '186623')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.faits).toHaveLength(1)
    expect(body.faits[0].served_cd_ref).toBe(186623)
  })

  it('taxon_facts absente (42P01) → 200 { faits: [] }', async () => {
    mockQuery.mockRejectedValue(
      Object.assign(new Error('relation "web.taxon_facts" does not exist'), { code: '42P01' }),
    )
    const res = await call('famille', '186623')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ faits: [] })
  })

  it('colonne absente (42703) → 200 { faits: [] }', async () => {
    mockQuery.mockRejectedValue(Object.assign(new Error('column x'), { code: '42703' }))
    const res = await call('famille', '186623')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ faits: [] })
  })

  it('erreur DB non-undefined → 500 générique sans fuite', async () => {
    mockQuery.mockRejectedValue(
      Object.assign(new Error('connection refused: secret-host:5432'), { code: '08006' }),
    )
    const res = await call('famille', '186623')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
