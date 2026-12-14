// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC4 — route Capsule Savoir espèce, **v2** (story backlog-capsule-savoir-v2).
 *   GET /api/especes/[cd_ref]/fait  →  { faits: FaitServi[] }  (liste ≤ 5)
 *
 * Mock `pool.query` (`vi.mock('@/lib/db')`). Vérifie : validation cd_ref, requête
 * paramétrée `ANY($1::int[])` + `vm()`, résolution LISTE (propres → complétion groupe →
 * `{ faits: [] }`), étiquette vernaculaire du nœud servi (AC6), enrichissement
 * best-effort, et fallback gracieux 42P01/42703 → 200 `{ faits: [] }` (jamais 500).
 *
 * Séquence de requêtes de la route : (1) taxref_species_map, (2) catalogue,
 * (3) taxon_facts, (4) taxref (vernaculaires).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { GET } from '../especes/[cd_ref]/fait/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
})

function call(cdRef: string) {
  const url = `http://localhost/api/especes/${cdRef}/fait`
  return GET(new Request(url), { params: Promise.resolve({ cd_ref: cdRef }) })
}

/** Ligne catalogue d'ascendance (mésange bleue, cd_ref 9999). */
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

const factRow = (id: number, cd_ref: number, fact_rank = 0, titre = 'Bleue vif', texte = 'Elle voit les UV.') => ({
  id,
  cd_ref,
  fact_rank,
  titre,
  texte,
  source: 'wikipedia_fr',
  source_url: 'https://fr.wikipedia.org/wiki/x',
})

describe('GET /api/especes/[cd_ref]/fait (v2 liste)', () => {
  it('cd_ref non numérique → 400, aucune requête', async () => {
    const res = await call('abc')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('faits propres (liste) → served = demandé, herite=false, param paramétré vm()', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ cd_ref_sp: 9999 }] } as never) // map (self)
      .mockResolvedValueOnce({ rows: [CAT_ROW] } as never) // catalogue
      .mockResolvedValueOnce({ rows: [factRow(1, 9999, 0, 'A'), factRow(2, 9999, 1, 'B')] } as never) // faits
      .mockResolvedValueOnce({ rows: [] } as never) // vern
    const res = await call('9999')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.faits).toHaveLength(2)
    expect(body.faits.map((f: { titre: string }) => f.titre)).toEqual(['A', 'B'])
    expect(body.faits[0].served_cd_ref).toBe(9999)
    expect(body.faits[0].herite).toBe(false)

    const [factSql, factParams] = mockQuery.mock.calls[2]
    expect(factSql).toContain('web.taxon_facts')
    expect(factSql).toContain('cd_ref = ANY($1::int[])')
    expect(factSql).toContain('validated_by_human = true')
    expect(factParams).toEqual([[9999, 186623, 186538, 185961, 185694, 183716]])
  })

  it('complétion par le groupe + étiquette vernaculaire du nœud servi (AC6)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ cd_ref_sp: 9999 }] } as never)
      .mockResolvedValueOnce({ rows: [CAT_ROW] } as never)
      .mockResolvedValueOnce({
        rows: [factRow(1, 9999, 0, 'Propre'), factRow(9, 186623, 0, 'Petits acrobates', 'La famille…')],
      } as never)
      .mockResolvedValueOnce({ rows: [{ cd_ref: 186623, nom_vern: 'Mésanges, Msg' }] } as never) // vern
    const res = await call('9999')
    const body = await res.json()
    expect(body.faits).toHaveLength(2)
    const herite = body.faits[1]
    expect(herite.titre).toBe('Petits acrobates')
    expect(herite.herite).toBe(true)
    expect(herite.served_cd_ref).toBe(186623)
    expect(herite.served_rang).toBe('famille')
    expect(herite.served_nom).toBe('Paridae')
    // Série `backlog-noms-fr` (story 4, D-N7) : un rang supra se nomme par le fichier des noms
    // (« Mésanges »), jamais par son `nom_vern` TaxRef, même quand une ligne TaxRef le porte.
    expect(herite.served_nom_vern).toBe('Mésanges')
    // La requête vernaculaire ne lit plus que les ESPÈCES candidates.
    const [vernSql, vernParams] = mockQuery.mock.calls[3]
    expect(vernSql).toContain('taxonomie.taxref')
    expect(vernSql).toContain('nom_vern')
    expect(vernParams).toEqual([[9999]])
  })

  it('aucun fait dans toute l’ascendance → { faits: [] }', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ cd_ref_sp: 9999 }] } as never)
      .mockResolvedValueOnce({ rows: [CAT_ROW] } as never)
      .mockResolvedValueOnce({ rows: [] } as never) // faits
      .mockResolvedValueOnce({ rows: [] } as never) // vern
    const res = await call('9999')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ faits: [] })
  })

  it('enrichissement best-effort : catalogue absent (42P01) mais faits DIRECTS présents → servis', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ cd_ref_sp: 9999 }] } as never) // map OK
      .mockRejectedValueOnce(Object.assign(new Error('no catalogue'), { code: '42P01' })) // catalogue swallow
      .mockResolvedValueOnce({ rows: [factRow(1, 9999)] } as never) // faits directs
      .mockResolvedValueOnce({ rows: [] } as never) // vern
    const res = await call('9999')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.faits).toHaveLength(1)
    expect(body.faits[0].served_cd_ref).toBe(9999)
  })

  it('vernaculaire best-effort : taxref absent (42P01) → faits servis ; un rang supra garde le nom du fichier', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ cd_ref_sp: 9999 }] } as never)
      .mockResolvedValueOnce({ rows: [CAT_ROW] } as never)
      .mockResolvedValueOnce({ rows: [factRow(9, 186623, 0, 'Fam')] } as never) // fait hérité
      .mockRejectedValueOnce(Object.assign(new Error('no taxref'), { code: '42P01' })) // vern swallow
    const res = await call('9999')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.faits[0].herite).toBe(true)
    // Série `backlog-noms-fr` (D-N7) : le fichier des noms ne dépend pas de la base.
    expect(body.faits[0].served_nom_vern).toBe('Mésanges')
  })

  it('vernaculaire best-effort : taxref absent (42P01) → l’espèce parente héritée a served_nom_vern null', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ cd_ref_sp: 9999 }] } as never) // sous-espèce 10001 → espèce 9999
      .mockResolvedValueOnce({ rows: [CAT_ROW] } as never)
      .mockResolvedValueOnce({ rows: [factRow(3, 9999, 0, 'Esp')] } as never) // fait hérité de l'espèce
      .mockRejectedValueOnce(Object.assign(new Error('no taxref'), { code: '42P01' })) // vern swallow
    const res = await call('10001')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.faits[0].served_rang).toBe('espece')
    expect(body.faits[0].herite).toBe(true)
    expect(body.faits[0].served_nom_vern).toBeNull()
  })

  it('backlog-noms-fr : famille absente du fichier ⇒ served_nom_vern null (l’étiquette dira le latin)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ cd_ref_sp: 9999 }] } as never)
      .mockResolvedValueOnce({ rows: [{ ...CAT_ROW, famille: 'Succineidae' }] } as never)
      .mockResolvedValueOnce({ rows: [factRow(9, 186623, 0, 'Fam')] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
    const body = await (await call('9999')).json()
    expect(body.faits[0].served_nom).toBe('Succineidae')
    expect(body.faits[0].served_nom_vern).toBeNull()
  })

  it('taxon_facts absente (42P01) → 200 { faits: [] } (pas de 500)', async () => {
    mockQuery.mockRejectedValue(
      Object.assign(new Error('relation "web.taxon_facts" does not exist'), { code: '42P01' }),
    )
    const res = await call('9999')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ faits: [] })
  })

  it('colonne absente (42703) → 200 { faits: [] }', async () => {
    mockQuery.mockRejectedValue(Object.assign(new Error('column x'), { code: '42703' }))
    const res = await call('9999')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ faits: [] })
  })

  it('erreur DB non-undefined → 500 générique sans fuite', async () => {
    mockQuery.mockRejectedValue(
      Object.assign(new Error('connection refused: secret-host:5432'), { code: '08006' }),
    )
    const res = await call('9999')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
