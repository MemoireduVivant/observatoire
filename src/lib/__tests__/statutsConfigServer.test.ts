// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-statuts-s6` — la découverte SERVEUR des membres (`getInventaireStatuts`).
 *
 * ⚠️ **Écrit en revue adverse**, sur deux défauts que la preuve unitaire d'origine ne pouvait
 * pas voir : elle ne testait que l'agrégateur pur, jamais la lecture. Or c'est la lecture qui
 * décide de quoi l'écran admin parle — et ses deux modes de panne sont muets.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const query = vi.fn()
vi.mock('@/lib/db', () => ({ default: { query: (...a: unknown[]) => query(...a) } }))
vi.mock('@/lib/dbSchema', () => ({ vm: (n: string) => `web.${n}` }))

import { getInventaireStatuts } from '@/lib/statutsConfigServer'

/** Une ligne d'inventaire telle que la remonte le `SELECT … GROUP BY v.cd_ref`. */
const ligne = (familles: string[], listes: Array<[string, string]>) => ({
  familles,
  listes: listes.map(([cd_type_statut, cd_sig]) => ({ cd_type_statut, cd_sig })),
})

const META_ROWS = [
  { cd_type_statut: 'LRN', cd_sig: 'TERFXFR', libelle: 'Liste rouge nationale', niveau: 'Territoire' },
]

beforeEach(() => query.mockReset())

describe('getInventaireStatuts — le repli, et ce qui le déclenche', () => {
  it('⛔ une VM catalogue PRÉSENTE mais VIDE bascule sur le repli, elle ne fige pas un inventaire à zéro', async () => {
    // ⚠️ Le patron du projet est « absente **OU VIDE** » (`coldVmFirstRows`). Sans le second
    // terme, une VM créée et pas encore rafraîchie rendait `familles: []` avec des listes
    // toutes à « 0 espèce » : le garde-fou « non déterminable » (qui exige les DEUX vides) ne
    // se déclenchait pas, aucun fieldset Familles n'était rendu, et l'avertissement de vidage
    // ne pouvait plus jamais se lever. L'admin masquait à l'aveugle sur des volumes faux.
    query
      .mockResolvedValueOnce({ rows: META_ROWS }) // getMetaListesLr
      .mockResolvedValueOnce({ rows: [] }) // VM catalogue : présente, vide
      .mockResolvedValueOnce({ rows: [ligne(['Liste rouge'], [['LRN', 'TERFXFR']])] }) // repli

    const inv = await getInventaireStatuts()
    expect(inv.nbTaxonsAvecBloc, 'le repli n’a pas été tenté').toBe(1)
    expect(inv.familles.map((f) => f.cle)).toEqual(['Liste rouge'])
  })

  it('une VM ABSENTE (42P01) bascule aussi — comportement d’origine, non régressé', async () => {
    query
      .mockResolvedValueOnce({ rows: META_ROWS })
      .mockRejectedValueOnce(Object.assign(new Error('relation does not exist'), { code: '42P01' }))
      .mockResolvedValueOnce({ rows: [ligne(['Liste rouge'], [['LRN', 'TERFXFR']])] })

    expect((await getInventaireStatuts()).nbTaxonsAvecBloc).toBe(1)
  })

  it('les DEUX sources muettes ⇒ inventaire VIDE, jamais une énumération inventée (AC5)', async () => {
    query
      .mockResolvedValueOnce({ rows: META_ROWS })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })

    const inv = await getInventaireStatuts()
    expect(inv).toEqual({ listes: [], familles: [], nbTaxonsAvecBloc: 0 })
  })

  it('⛔ le `GROUP BY` des métadonnées ne réintroduit pas les colonnes BRUTES', async () => {
    // ⚠️ Les y remettre ANNULE la normalisation : une base au `cd_sig` rembourré (`bpchar`) ou
    // de casse variable rend alors plusieurs lignes pour une même `cleListeLr`, et le
    // TypeScript garde la PREMIÈRE ARRIVÉE — c'est-à-dire le plan PostgreSQL. Un `VACUUM`
    // pouvait faire disparaître le `niveau_admin` d'une liste, seul discriminant entre les
    // deux LRR de la base mesurée : l'admin cochait une case sans savoir laquelle. 3ᵉ volet d'INV-007,
    // rejoué dans l'écran de réglage.
    query.mockResolvedValue({ rows: [] })
    await getInventaireStatuts()
    const sqlMeta = String(query.mock.calls[0][0])
    const groupBy = sqlMeta.slice(sqlMeta.indexOf('GROUP BY'))
    expect(groupBy).toContain('upper(trim(v.cd_type_statut))')
    expect(groupBy, 'colonne brute dans le GROUP BY : la normalisation est annulée').not.toMatch(
      /,\s*v\.cd_type_statut\b/
    )
    expect(groupBy, 'colonne brute dans le GROUP BY : la normalisation est annulée').not.toMatch(
      /,\s*v\.cd_sig\b/
    )
  })
})
