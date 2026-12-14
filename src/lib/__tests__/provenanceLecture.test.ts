// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-instances-gbif-5a-bloc-provenance`, AC9 — **la lecture n'est pas muette**.
 *
 * La clé `provenance` est écrite par l'opérateur en SQL (D-5a-4) : il n'y a AUCUN POST pour
 * trahir une whitelist de lecture oubliée. Si `provenance` manquait à `PUBLIC_CONFIG_KEYS`, la
 * ligne existerait en base, `getAdminConfig()` rendrait `{}`, `resolveProvenance({})` rendrait
 * `null`, et le bloc n'apparaîtrait jamais, sans une erreur nulle part.
 *
 * Ce test prend donc la chaîne dans l'ordre où elle vit : une ligne en base (pool mocké) →
 * `getAdminConfig()` → `resolveProvenance(config.provenance)`, exactement l'expression que le
 * RootLayout passe à `ProvenanceProvider` (le montage est verrouillé par
 * `provenanceCablage.test.ts`).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))

import pool from '@/lib/db'
import { getAdminConfig } from '@/lib/adminConfig'
import { formatLigneProvenance, resolveProvenance } from '@/lib/provenance'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
})

describe('AC9 — une ligne `provenance` écrite en base arrive résolue au RootLayout', () => {
  it('la valeur stockée traverse `getAdminConfig()` puis le résolveur', async () => {
    const stockee = {
      source: 'GBIF',
      extraction_le: '2026-09-22',
      referentiel: 'TaxRef v18',
      taxons_non_apparies: 0,
    }
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'provenance', value: stockee }],
      rowCount: 1,
    } as never)

    const config = await getAdminConfig()
    expect(
      config.provenance,
      '`provenance` n’est pas sortie de `getAdminConfig()` : elle manque à `PUBLIC_CONFIG_KEYS`. ' +
        'Panne MUETTE : la ligne est en base, et aucun bloc ne s’affichera jamais.',
    ).toEqual(stockee)

    const resolue = resolveProvenance(config.provenance)
    expect(resolue).not.toBeNull()
    expect(formatLigneProvenance(resolue!)).toEqual([
      'Source : GBIF',
      'extraction du 22 septembre 2026',
      'TaxRef v18',
      '0 taxon non rattaché à TaxRef',
    ])
  })

  it('AC1 — aucune ligne en base ⇒ `{}` ⇒ aucune provenance (statu quo)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)
    const config = await getAdminConfig()
    expect(config.provenance).toEqual({})
    expect(resolveProvenance(config.provenance)).toBeNull()
  })

  it('base indisponible ⇒ aucune provenance, jamais une exception', async () => {
    mockQuery.mockRejectedValueOnce(new Error('ECONNREFUSED'))
    const config = await getAdminConfig()
    expect(resolveProvenance(config.provenance)).toBeNull()
  })

  it('une valeur remplace ENTIÈREMENT le défaut (aucun merge avec une extraction précédente)', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'provenance', value: { source: 'GBIF' } }],
      rowCount: 1,
    } as never)
    const config = await getAdminConfig()
    expect(config.provenance).toEqual({ source: 'GBIF' })
  })
})
