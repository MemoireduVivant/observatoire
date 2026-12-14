// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-liste-patrimoniale-colonnes-lr` (AC3) : en-têtes des colonnes de Listes rouges,
 * résolus côté serveur depuis la base, sans jamais afficher un code.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { resoudreColonnesLr, NOMS_LIEUX_LR_SQL, LIBELLES_TYPES_LR_SQL, LISTES_PRESENTES_SQL } from '../nomsListesLr'

const mockQuery = vi.mocked(pool.query)

const statsConfig = (colonnes_lr?: string[]) => [
  { key: 'phenologie', label: 'Phénologie', enabled: true, visible_by_default: true, order: 0 },
  { key: 'listePatrimoniale', label: 'Espèces patrimoniales', enabled: true, visible_by_default: true, order: 1, colonnes_lr },
]

beforeEach(() => {
  mockQuery.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

/** Répond selon la requête, pas selon l'ordre d'appel (elles partent en parallèle). */
function repondre(lieux: object[], types: object[], presentes?: object[]) {
  mockQuery.mockImplementation((async (sql: string, params: unknown[]) => {
    if (sql === NOMS_LIEUX_LR_SQL) return { rows: lieux }
    if (sql === LIBELLES_TYPES_LR_SQL) return { rows: types }
    if (sql === LISTES_PRESENTES_SQL) {
      // Par défaut, toutes les listes demandées sont présentes en base.
      const [typesDemandes] = params as [string[]]
      return { rows: presentes ?? typesDemandes.flatMap((t) => [{ cd_type_statut: t, cd_sig: 'INSEER32' }, { cd_type_statut: t, cd_sig: 'TERFXFR' }, { cd_type_statut: t, cd_sig: 'EUROPE' }]) }
    }
    return { rows: [] }
  }) as never)
}

describe('resoudreColonnesLr', () => {
  it('sans réglage : [] et aucune requête', async () => {
    expect(await resoudreColonnesLr(statsConfig())).toEqual([])
    expect(await resoudreColonnesLr(undefined)).toEqual([])
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('nomme les colonnes dans l’ordre réglé, requêtes paramétrées sur les seules clés choisies', async () => {
    repondre(
      [
        { cd_sig: 'INSEER32', lb_adm_tr: 'Hauts-de-France' },
        { cd_sig: 'TERFXFR', lb_adm_tr: 'France métropolitaine' },
      ],
      [{ cd_type_statut: 'LRN', lb_type_statut: 'Liste rouge nationale' }]
    )
    const colonnes = await resoudreColonnesLr(statsConfig(['LRR|INSEER32', 'LRN|TERFXFR']))
    expect(colonnes).toEqual([
      { cle: 'LRR|INSEER32', libelle: 'Liste rouge Hauts-de-France' },
      { cle: 'LRN|TERFXFR', libelle: 'Liste rouge France métropolitaine' },
    ])
    const appels = mockQuery.mock.calls as unknown as [string, unknown[]][]
    const lieux = appels.find(([sql]) => sql === NOMS_LIEUX_LR_SQL)
    const types = appels.find(([sql]) => sql === LIBELLES_TYPES_LR_SQL)
    expect(lieux?.[1]).toEqual([['INSEER32', 'TERFXFR']])
    expect(types?.[1]).toEqual([['LRN', 'LRR']])
    for (const [sql] of appels) expect(sql).not.toMatch(/INSEE|TERFXFR|LRN'/)
  })

  it('base sans les tables de noms : replis, jamais un code, jamais une erreur', async () => {
    mockQuery.mockRejectedValue(Object.assign(new Error('relation does not exist'), { code: '42P01' }))
    const colonnes = await resoudreColonnesLr(statsConfig(['LRR|INSEER32', 'LRN|TERFXFR']))
    expect(colonnes.map((c) => c.libelle)).toEqual(['Liste rouge Région 32', 'Liste rouge'])
    for (const c of colonnes) expect(c.libelle).not.toMatch(/INSEE|TERFXFR/)
  })

  it('R4 : une liste que la base ne porte pas est ignorée à l’écran', async () => {
    repondre([{ cd_sig: 'TERFXFR', lb_adm_tr: 'France métropolitaine' }], [], [{ cd_type_statut: 'LRN', cd_sig: 'TERFXFR' }])
    expect(await resoudreColonnesLr(statsConfig(['LRR|INSEER22', 'LRN|TERFXFR']))).toEqual([
      { cle: 'LRN|TERFXFR', libelle: 'Liste rouge France métropolitaine' },
    ])
  })

  it('un lieu sans nom retombe sur le libellé du type lu en base', async () => {
    repondre([], [{ cd_type_statut: 'LRE', lb_type_statut: 'Liste rouge européenne' }])
    expect(await resoudreColonnesLr(statsConfig(['LRE|EUROPE']))).toEqual([
      { cle: 'LRE|EUROPE', libelle: 'Liste rouge européenne' },
    ])
  })
})
