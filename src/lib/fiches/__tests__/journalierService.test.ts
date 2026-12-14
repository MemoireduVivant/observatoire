// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests service `fetchJournalierBySet` (story 18-59) — re-query SUPRA discriminant.
 *
 * Sœur de `fetchJournalier` (17-4) : agrège la VM densité sur un SET de `cd_ref` borné
 * au périmètre du taxon. Vérifie : set vide → [] sans requête ; VM-first nominal
 * (`ANY($1::int[])`, params `[cdRefs, lbNom]`) ; fallback gracieux `42P01` → [] (instance
 * mdv, jamais 500) ; erreur DB non-undefined propagée (un vrai bug ne doit pas être masqué).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { fetchJournalierBySet } from '../journalierService'

const mockQuery = vi.mocked(pool.query)
const pgUndefined = (code: string) => Object.assign(new Error(`undefined ${code}`), { code })

beforeEach(() => { mockQuery.mockReset() })

describe('fetchJournalierBySet — set vide', () => {
  it('cdRefs = [] → [] sans requête', async () => {
    const out = await fetchJournalierBySet('classe', 'Aves', [])
    expect(out).toEqual([])
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('fetchJournalierBySet — VM-first nominal', () => {
  it('lit la VM densité : ANY($1::int[]), params [cdRefs, lbNom], nb_obs converti', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { date_iso: '2024-05-01', nb_obs: '4' },
        { date_iso: '2024-05-02', nb_obs: '12' },
      ],
    } as never)
    const out = await fetchJournalierBySet('classe', 'Aves', [60630, 60585])
    expect(out).toEqual([
      { date_iso: '2024-05-01', nb_obs: 4 },
      { date_iso: '2024-05-02', nb_obs: 12 },
    ])
    expect(mockQuery).toHaveBeenCalledTimes(1)
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('observatoire_calendrier_densite')
    expect(sql).toContain('cd_ref = ANY($1::int[])')
    expect(sql).toContain('classe = $2')
    expect(params).toEqual([[60630, 60585], 'Aves'])
  })
})

describe('fetchJournalierBySet — fallback gracieux', () => {
  it('VM absente (42P01) → [] (instance mdv, pas de scan live par set)', async () => {
    mockQuery.mockRejectedValueOnce(pgUndefined('42P01'))
    const out = await fetchJournalierBySet('classe', 'Aves', [60630])
    expect(out).toEqual([])
    // Aucune seconde requête (pas de fallback live grain-jour par set, cf. JSDoc).
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('colonne absente (42703) → [] (fallback gracieux)', async () => {
    mockQuery.mockRejectedValueOnce(pgUndefined('42703'))
    const out = await fetchJournalierBySet('classe', 'Aves', [60630])
    expect(out).toEqual([])
  })

  it('erreur DB non-undefined → propagée (vrai bug non masqué)', async () => {
    mockQuery.mockRejectedValueOnce(new Error('connection refused'))
    await expect(fetchJournalierBySet('classe', 'Aves', [60630])).rejects.toThrow('connection refused')
  })
})
