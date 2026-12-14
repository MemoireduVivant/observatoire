// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * État de la barrière de la source (story backlog-sensibilite-6a, AC6). La requête elle-même est
 * jouée sous les deux comptes par `scripts/roles/harnais_roles.ts` (`ok` puis `rompue`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { etatBarriere } from '@/lib/barriereSource'
import { lireBarriereSource } from '@/lib/barriereSourceServeur'

const mockQuery = vi.mocked(pool.query)

afterEach(() => {
  mockQuery.mockReset()
  vi.useRealTimers()
})

describe('etatBarriere', () => {
  it('lisible : rompue ; illisible : ok ; absente : sans_objet', () => {
    expect(etatBarriere({ rows: [{ existe: true, lisible: true }] })).toBe('rompue')
    expect(etatBarriere({ rows: [{ existe: true, lisible: false }] })).toBe('ok')
    expect(etatBarriere({ rows: [{ existe: false, lisible: false }] })).toBe('sans_objet')
  })

  it('réponse absente ou mal formée : indisponible, jamais ok', () => {
    for (const r of [null, undefined, {}, { rows: [] }, { rows: [{ existe: 't', lisible: 'f' }] }]) {
      expect(etatBarriere(r as never)).toBe('indisponible')
    }
  })
})

describe('lireBarriereSource (admin)', () => {
  it('rend l’état lu en base', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ existe: true, lisible: true }] } as never)
    await expect(lireBarriereSource()).resolves.toBe('rompue')
  })

  it('base en erreur : indisponible', async () => {
    mockQuery.mockRejectedValueOnce(new Error('ECONNREFUSED'))
    await expect(lireBarriereSource()).resolves.toBe('indisponible')
  })

  it('base qui ne répond pas : indisponible au délai, la page admin n’attend pas', async () => {
    vi.useFakeTimers()
    mockQuery.mockReturnValueOnce(new Promise(() => {}) as never)
    const p = lireBarriereSource(2000)
    await vi.advanceTimersByTimeAsync(2000)
    await expect(p).resolves.toBe('indisponible')
  })
})
