// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC3 (story analytics-3) — **exécution** du rollup (`ensureRollup`).
 *
 * Ce fichier existe à cause d'une faute trouvée en revue de code : le mémo d'origine était
 * « un rollup par process et par **jour** ». Il tenait la lettre de l'anti-tempête et
 * contredisait frontalement l'AC3 (« le jour courant est TOUJOURS recalculé ») : sur un
 * process long, l'admin qui ouvrait l'écran à 9 h puis le rechargeait à 18 h pour le montrer
 * à son élu voyait **exactement les mêmes chiffres**, F5 compris. Rien ne cassait — c'est
 * précisément ce qui rend la faute invisible.
 *
 * Les trois propriétés gardées ici : **fraîcheur** (on rejoue), **anti-tempête** (une seule
 * promesse en vol), **anti-martèlement** (back-off après échec).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/dbSchema', () => ({ vm: (name: string) => `tenant.${name}` }))

import pool from '@/lib/db'
import { ensureRollup, resetRollupMemo } from '../rollupRunner'
import { bornePremierPassage } from '../rollup'
import { jourParis } from '../jour'

const mockQuery = vi.mocked(pool.query)

/** Nombre d'upserts réellement émis (l'INSERT, pas le SELECT MAX(jour)). */
function upserts(): unknown[][] {
  return mockQuery.mock.calls.filter((c) => /INSERT\s+INTO/i.test(String(c[0])))
}

function brancher(dernierJour: string | null = null) {
  mockQuery.mockImplementation((async (sql: string) => {
    if (String(sql).includes('MAX(jour)')) return { rows: [{ m: dernierJour }] }
    return { rows: [] }
  }) as never)
}

beforeEach(() => {
  mockQuery.mockReset()
  resetRollupMemo()
  brancher()
})

describe('ensureRollup — fraîcheur (le jour courant est TOUJOURS recalculé)', () => {
  it('REJOUE le rollup après la fenêtre de fraîcheur, le même jour', async () => {
    const t0 = 1_800_000_000_000
    await ensureRollup(t0)
    await ensureRollup(t0 + 61_000) // même journée parisienne, 61 s plus tard
    expect(upserts()).toHaveLength(2)
  })

  it('ne rejoue PAS dans la fenêtre de fraîcheur (anti-tempête)', async () => {
    const t0 = 1_800_000_000_000
    await ensureRollup(t0)
    await ensureRollup(t0 + 1_000)
    await ensureRollup(t0 + 30_000)
    expect(upserts()).toHaveLength(1)
  })

  it('deux appels SIMULTANÉS partagent la même promesse (pool max:5)', async () => {
    const t0 = 1_800_000_000_000
    await Promise.all([ensureRollup(t0), ensureRollup(t0)])
    expect(upserts()).toHaveLength(1)
  })
})

describe('ensureRollup — borne du premier passage', () => {
  it('table de rollup VIDE ⇒ borne explicite, jamais `null` (= tout l’historique)', async () => {
    brancher(null)
    await ensureRollup(1_800_000_000_000)
    expect(upserts()[0][1]).toEqual([bornePremierPassage(jourParis())])
  })

  it('table déjà peuplée ⇒ borne INCLUSIVE sur le dernier jour roulé (jour partiel)', async () => {
    const hier = '2020-01-01' // très antérieur à aujourd'hui : la borne reste ce jour-là
    brancher(hier)
    await ensureRollup(1_800_000_000_000)
    expect(upserts()[0][1]).toEqual([hier])
  })
})

describe('ensureRollup — fail-safe et anti-martèlement', () => {
  it('ne rejette JAMAIS, même si la DB throw (table absente, lecture seule, timeout)', async () => {
    mockQuery.mockRejectedValue(new Error('42P01') as never)
    await expect(ensureRollup(1_800_000_000_000)).resolves.toBeUndefined()
  })

  it('après un échec, attend le back-off avant de retenter (pas un rollup par chargement)', async () => {
    mockQuery.mockRejectedValue(new Error('boom') as never)
    const t0 = 1_800_000_000_000
    await ensureRollup(t0)
    const apresPremier = mockQuery.mock.calls.length
    await ensureRollup(t0 + 61_000) // au-delà de la fraîcheur, mais dans le back-off
    expect(mockQuery.mock.calls.length).toBe(apresPremier)
    await ensureRollup(t0 + 121_000) // back-off écoulé ⇒ nouvelle tentative
    expect(mockQuery.mock.calls.length).toBeGreaterThan(apresPremier)
  })
})
