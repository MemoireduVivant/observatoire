// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du helper VM-first → live (story backlog-perf-fiche-taxon, T1/T2).
 *
 * Vérifie le contrat de fallback gracieux (miroir de `fetchTaxonKpi`) :
 *   - VM avec lignes → on lit la VM, le live n'est PAS appelé ;
 *   - VM avec 0 ligne (taxon absent / refresh en retard) → fallback live ;
 *   - VM absente (42P01/42703) → fallback live ;
 *   - toute autre erreur → relancée (jamais masquée).
 *
 * ANCRE-TEST @invariant:INV-005 · @inv-mutation (moitié « fallback gracieux 42P01 »).
 * La moitié « jamais dans HEALTH_EXPECTED_VMS » est ancrée dans
 * `src/app/api/__tests__/health.test.ts`.
 * Mutation de contrôle : relancer l'erreur au lieu de retomber sur le live quand le code
 * appartient à `PG_UNDEFINED` ⇒ `it.each(['42P01','42703'])` rougit.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import pool from '@/lib/db'
import { coldVmFirstRows } from '../coldVmFirst'

vi.mock('@/lib/db', () => ({
  default: { query: vi.fn() },
}))

const mockQuery = pool.query as unknown as ReturnType<typeof vi.fn>

const VM = { sql: 'SELECT 1 FROM vm WHERE rang = $1 AND nom_taxon = $2', params: ['classe', 'Aves'] }
const LIVE = { sql: 'SELECT 1 FROM observatoire_commune WHERE classe = $1', params: ['Aves'] }

function pgError(code: string): Error & { code: string } {
  return Object.assign(new Error(`pg ${code}`), { code })
}

describe('coldVmFirstRows', () => {
  beforeEach(() => mockQuery.mockReset())

  it('VM avec lignes → renvoie les lignes VM, live JAMAIS appelé', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ n: 1 }, { n: 2 }] })
    const rows = await coldVmFirstRows(VM, LIVE)
    expect(rows).toEqual([{ n: 1 }, { n: 2 }])
    expect(mockQuery).toHaveBeenCalledTimes(1)
    expect(mockQuery).toHaveBeenCalledWith(VM.sql, VM.params)
  })

  it('VM avec 0 ligne → fallback live', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [] }) // VM vide
      .mockResolvedValueOnce({ rows: [{ n: 42 }] }) // live
    const rows = await coldVmFirstRows(VM, LIVE)
    expect(rows).toEqual([{ n: 42 }])
    expect(mockQuery).toHaveBeenCalledTimes(2)
    expect(mockQuery).toHaveBeenLastCalledWith(LIVE.sql, LIVE.params)
  })

  it.each(['42P01', '42703'])('VM absente (%s) → fallback live', async (code) => {
    mockQuery
      .mockRejectedValueOnce(pgError(code)) // VM absente
      .mockResolvedValueOnce({ rows: [{ n: 7 }] }) // live
    const rows = await coldVmFirstRows(VM, LIVE)
    expect(rows).toEqual([{ n: 7 }])
    expect(mockQuery).toHaveBeenCalledTimes(2)
    expect(mockQuery).toHaveBeenLastCalledWith(LIVE.sql, LIVE.params)
  })

  it('autre erreur SQL → relancée, live JAMAIS appelé', async () => {
    mockQuery.mockRejectedValueOnce(pgError('42601')) // syntax error, pas un undefined
    await expect(coldVmFirstRows(VM, LIVE)).rejects.toMatchObject({ code: '42601' })
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})
