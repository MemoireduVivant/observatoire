// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests route — /api/taxons/[rang]/[cd_ref]/enfants-media (story 18-23).
 *
 * Mock `pool.query` (`vi.mock('@/lib/db')`) + `getPhotosNcAllowed`
 * (`vi.mock('@/lib/adminConfig')`). Vérifie : gardes rang/cd_ref (400), payload
 * conforme au contrat + ordre `nb_obs DESC` + `nbEspecesTotal` (COUNT séparé),
 * filtre tenant SQL (clause commerciale embarquée quand NC masqué), fallback
 * gracieux 42P01/42703 → EMPTY (200), catalogue peuplé mais aucune photo
 * (`especes: []` + `nbEspecesTotal > 0`), 500 générique sans fuite.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/adminConfig', () => ({ getPhotosNcAllowed: vi.fn() }))

import pool from '@/lib/db'
import { getPhotosNcAllowed } from '@/lib/adminConfig'
import { seedBase, isoWeek } from '@/lib/taxonMediaSeed'
import { GET } from '../taxons/[rang]/[cd_ref]/enfants-media/route'

const mockQuery = vi.mocked(pool.query)
const mockNc = vi.mocked(getPhotosNcAllowed)

// Horloge figée : la route calcule `seedBase(rang, isoWeek(new Date()))` (AC8). On
// neutralise l'horloge pour que le `$2` injecté soit déterministe et asserté.
const FIXED_DATE = new Date('2026-01-05T12:00:00Z') // lundi semaine ISO 2
const expectedSeed = (rang: 'regne' | 'phylum' | 'classe' | 'ordre' | 'famille') =>
  seedBase(rang, isoWeek(FIXED_DATE))

beforeEach(() => {
  mockQuery.mockReset()
  mockNc.mockReset()
  mockNc.mockResolvedValue(true) // défaut AuRA (NC autorisé)
  vi.useFakeTimers()
  vi.setSystemTime(FIXED_DATE)
})

afterEach(() => {
  vi.useRealTimers()
})

function call(rang: string, cdRef: string) {
  const url = `http://localhost/api/taxons/${rang}/${cdRef}/enfants-media`
  return GET(new Request(url), { params: Promise.resolve({ rang, cd_ref: cdRef }) })
}

// La route fait 2 requêtes EN PARALLÈLE : calls[0] = COUNT, calls[1] = SELECT.
const countRows = { rows: [{ nb_especes_total: 42 }] }
const selectRows = {
  rows: [
    {
      cd_ref: 60585,
      nom: 'Renard roux',
      nom_valide: 'Vulpes vulpes',
      nb_obs: 1234,
      url: 'a/medium.jpg',
      license: 'cc-by',
      attribution: '(c) A',
      author: 'A',
      source_url: 'https://www.inaturalist.org/photos/1',
    },
    {
      cd_ref: 60981,
      nom: 'Blaireau européen',
      nom_valide: 'Meles meles',
      nb_obs: 789,
      url: 'b/medium.jpg',
      license: 'cc0',
      attribution: null,
      author: null,
      source_url: null,
    },
  ],
}

describe('GET /api/taxons/[rang]/[cd_ref]/enfants-media — gardes', () => {
  it('rang non supra (espece) → 400, aucune requête', async () => {
    const res = await call('espece', '186212')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('rang invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('rang non supra (genre) → 400', async () => {
    const res = await call('genre', '186212')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('cd_ref non numérique → 400, aucune requête', async () => {
    const res = await call('famille', 'abc')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/enfants-media — contrat', () => {
  it('payload conforme, ordre nb_obs DESC préservé, nbEspecesTotal du COUNT', async () => {
    mockQuery.mockResolvedValueOnce(countRows as never).mockResolvedValueOnce(selectRows as never)
    const res = await call('famille', '186212')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.nbEspecesTotal).toBe(42)
    expect(body.especes).toHaveLength(2)
    expect(body.especes[0]).toEqual({
      cd_ref: 60585,
      nom: 'Renard roux',
      nom_valide: 'Vulpes vulpes',
      nb_obs: 1234,
      photo: {
        url: 'a/medium.jpg',
        license: 'cc-by',
        attribution: '(c) A',
        author: 'A',
        source_url: 'https://www.inaturalist.org/photos/1',
      },
    })
    // ordre conservé tel que renvoyé par le SQL (nb_obs DESC)
    expect(body.especes.map((e: { cd_ref: number }) => e.cd_ref)).toEqual([60585, 60981])

    // COUNT = calls[0] (1 param), SELECT = calls[1] (cd_ref + limite), vm() partout.
    const [countSql, countParams] = mockQuery.mock.calls[0]
    expect(countSql).toContain('web.observatoire_especes_catalogue')
    // COUNT(DISTINCT cd_ref_sp) — dédup SSES→espèce (ADR-20-04, story backlog-cd-ref-sp-comptage-especes).
    expect(countSql).toContain('COUNT(DISTINCT c.cd_ref_sp)::int')
    expect(countParams).toEqual([186212])

    const [selectSql, selectParams] = mockQuery.mock.calls[1]
    expect(selectSql).toContain('web.observatoire_especes_catalogue')
    expect(selectSql).toContain('web.taxon_media')
    expect(selectSql).toContain('WHERE c.cd_ref_famille = $1')
    // $1 = cd_ref, $2 = seedBase (Date figée), $3 = ENFANTS_MEDIA_LIMIT (AC8/AC10).
    expect(selectParams).toEqual([186212, expectedSeed('famille'), 10])
  })

  it('catalogue peuplé mais AUCUNE photo (select 0 ligne) → especes:[], nbEspecesTotal>0', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ nb_especes_total: 17 }] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
    const res = await call('ordre', '1')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ especes: [], nbEspecesTotal: 17 })
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/enfants-media — filtre tenant (AC3)', () => {
  it('NC autorisé → AUCUNE clause licence dans le SELECT', async () => {
    mockQuery.mockResolvedValueOnce(countRows as never).mockResolvedValueOnce(selectRows as never)
    await call('famille', '186212')
    const [selectSql] = mockQuery.mock.calls[1]
    expect(selectSql).not.toContain('lower(tm.license) IN')
  })

  it('NC masqué → clause licence dans EXISTS ET LATERAL (filtre SQL, pas JS — AC2/AC6)', async () => {
    mockNc.mockResolvedValue(false)
    // l'espèce dont la SEULE photo est NC est déjà filtrée par le SQL → absente du jeu.
    mockQuery
      .mockResolvedValueOnce(countRows as never)
      .mockResolvedValueOnce({ rows: [selectRows.rows[1]] } as never) // commerciale seule (cc0)
    const res = await call('famille', '186212')
    const body = await res.json()
    expect(body.especes.map((e: { cd_ref: number }) => e.cd_ref)).toEqual([60981])
    const [selectSql] = mockQuery.mock.calls[1]
    expect(selectSql).toContain("'cc0'")
    // exactement 2 occurrences : EXISTS du CTE eligibles + sous-select du LATERAL.
    expect((selectSql as string).split('lower(tm.license) IN').length - 1).toBe(2)
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/enfants-media — seed du pick photo (AC8/AC9)', () => {
  it('seedBase injecté en $2 (Date figée ⇒ valeur exacte, ≠ now() runtime)', async () => {
    mockQuery.mockResolvedValueOnce(countRows as never).mockResolvedValueOnce(selectRows as never)
    await call('phylum', '186212')
    const [, selectParams] = mockQuery.mock.calls[1]
    expect(selectParams).toEqual([186212, expectedSeed('phylum'), 10])
  })

  it('divergence inter-niveau (AC9) : même cd_ref, le $2 diffère entre rangs de fiche', async () => {
    mockQuery.mockResolvedValue(countRows as never) // COUNT pour les deux appels
    mockQuery
      .mockResolvedValueOnce(countRows as never)
      .mockResolvedValueOnce(selectRows as never)
      .mockResolvedValueOnce(countRows as never)
      .mockResolvedValueOnce(selectRows as never)
    await call('regne', '186212')
    await call('phylum', '186212')
    const seedRegne = mockQuery.mock.calls[1][1] as number[]
    const seedPhylum = mockQuery.mock.calls[3][1] as number[]
    // Animalia (regne) et Chordata (phylum) servent un offset différent pour la même
    // espèce ⇒ photo potentiellement différente entre fiches parentes (sans toucher la
    // route espèce, qui reste figée sur le rang 0 canonique).
    expect(seedRegne[1]).not.toBe(seedPhylum[1])
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/enfants-media — fallback gracieux (AC4)', () => {
  it('table/VM absente (42P01) → 200 EMPTY', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('relation "web.taxon_media" does not exist'), { code: '42P01' })
    )
    mockQuery.mockResolvedValueOnce(countRows as never)
    const res = await call('famille', '186212')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ especes: [], nbEspecesTotal: 0 })
  })

  it('colonne absente (42703) → 200 EMPTY', async () => {
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('column does not exist'), { code: '42703' }))
    mockQuery.mockResolvedValueOnce(countRows as never)
    const res = await call('classe', '186')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ especes: [], nbEspecesTotal: 0 })
  })

  it('erreur DB non-undefined → 500 générique sans fuite', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('connection refused: secret-host:5432'), { code: '08006' })
    )
    mockQuery.mockResolvedValueOnce(countRows as never)
    const res = await call('famille', '186212')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
