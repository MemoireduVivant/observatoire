// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-lr-regionale-noms-de-lieux`, lot B (AC9, AC10) : écrire `region_ref`.
 *
 * - un `cd_sig` qui n'est pas une Liste rouge régionale de la base est refusé (D4 : un choix parmi
 *   ce que la base porte, jamais une région devinée ni saisie) ;
 * - l'enregistrement revalide le catalogue, dont la clé de cache contient la région.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
const revalidateTag = vi.fn()
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: (...a: unknown[]) => revalidateTag(...a),
  revalidatePath: vi.fn(),
}))

import { preparerSection } from '@/lib/adminConfig'
import { invaliderApresEcriture } from '@/lib/adminConfigEcriture'
import { CATALOGUE_CACHE_TAG } from '@/lib/cacheTags'

const exec = (rows: unknown[] | Error) => ({
  query: vi.fn(async () => {
    if (rows instanceof Error) throw rows
    return { rows }
  }),
})

beforeEach(() => revalidateTag.mockReset())

describe('region_ref : vérifiée contre la base (AC9)', () => {
  it('une LRR présente passe ; les codes partent en `$1`, jamais dans la chaîne', async () => {
    const prep = preparerSection('region_ref', { cd_sig: ['inseer32'] })
    expect(prep.success).toBe(true)
    if (!prep.success) return
    expect(prep.ecriture.verifier).toBeDefined()
    const e = exec([{ cd_sig: 'INSEER32' }])
    expect(await prep.ecriture.verifier!(e as never)).toBeNull()
    const [sql, params] = e.query.mock.calls[0] as unknown as [string, unknown[]]
    expect(sql).not.toMatch(/INSEE/)
    expect(params).toEqual([['INSEER32']])
  })

  it('un code qui n’est pas une LRR de la base : refusé, nommé', async () => {
    const prep = preparerSection('region_ref', { cd_sig: ['INSEER99'] })
    if (!prep.success) throw new Error('préparation refusée')
    const refus = await prep.ecriture.verifier!(exec([]) as never)
    expect(refus?.success).toBe(false)
    expect(refus?.raison).toContain('INSEER99')
  })

  // Story `backlog-lr-region-ref-liste-complete` (AC10) : la carte montre grisées les LRR de TaxRef
  // que la base n'a pas activées. La garde lit `v_bdc_status` (textes activés), jamais
  // `bdc_statut_text` : un tel code n'y a aucune ligne, il est refusé.
  it('une LRR de TaxRef non activée dans la base : refusée', async () => {
    const prep = preparerSection('region_ref', { cd_sig: ['INSEER53'] })
    if (!prep.success) throw new Error('préparation refusée')
    const e = exec([])
    const refus = await prep.ecriture.verifier!(e as never)
    const [sql] = e.query.mock.calls[0] as unknown as [string]
    expect(sql).toMatch(/FROM taxonomie\.v_bdc_status/)
    expect(sql).not.toMatch(/bdc_statut_text/)
    expect(refus?.success).toBe(false)
    expect(refus?.raison).toContain('INSEER53')
  })

  it('base illisible : refus (une garde d’écriture échoue bruyamment)', async () => {
    const prep = preparerSection('region_ref', { cd_sig: ['INSEER32'] })
    if (!prep.success) throw new Error('préparation refusée')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await prep.ecriture.verifier!(exec(new Error('boom')) as never))?.success).toBe(false)
  })

  it('aucune région (retour au défaut) : rien à vérifier, aucune requête', () => {
    const prep = preparerSection('region_ref', { cd_sig: [] })
    if (!prep.success) throw new Error('préparation refusée')
    expect(prep.ecriture.verifier).toBeUndefined()
  })
})

describe('region_ref : fraîcheur du catalogue (AC10)', () => {
  it('l’enregistrement revalide le catalogue', () => {
    invaliderApresEcriture('region_ref')
    expect(revalidateTag).toHaveBeenCalledWith(CATALOGUE_CACHE_TAG, { expire: 0 })
  })
})
