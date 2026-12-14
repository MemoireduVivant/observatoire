// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/** Route `/api/especes/[cd_ref]/sous-especes` (lot comptage, D4). */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { GET } from '../[cd_ref]/sous-especes/route'

const mockQuery = vi.mocked(pool.query)
const appel = (cd: string) => GET(new Request('http://x'), { params: Promise.resolve({ cd_ref: cd }) })
const pgError = (code: string) => Object.assign(new Error(code), { code })

beforeEach(() => mockQuery.mockReset())

describe('GET /api/especes/[cd_ref]/sous-especes', () => {
  it('rend les sous-espèces et le total du groupe', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ cd_ref: 971792, nom_valide: 'Gomphocerippus brunneus brunneus', nom_vern: null, nb_obs: '1330', nb_communes: 522, nb_obs_groupe: '2415', nb_communes_groupe: 947 }],
    } as never)
    const body = await (await appel('971791')).json()
    expect(body.sous_especes).toEqual([{ cd_ref: 971792, nom_valide: 'Gomphocerippus brunneus brunneus', nom_vern: null, nb_obs: 1330, nb_communes: 522 }])
    expect(body.groupe).toEqual({ nb_obs: 2415, nb_communes: 947 })
    // Le cd_ref part en paramètre positionnel, l'espèce elle-même est exclue.
    expect(mockQuery.mock.calls[0][1]).toEqual([971791])
    expect(String(mockQuery.mock.calls[0][0])).toMatch(/cd_ref_sp = \$1 AND cd_ref <> \$1/)
  })

  it('aucune sous-espèce ⇒ liste vide, groupe null', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    expect(await (await appel('4117')).json()).toEqual({ sous_especes: [], groupe: null })
  })

  it.each(['42P01', '42703'])('dégradé (%s) ⇒ jamais en cache partagé : le bloc doit revenir dès la bascule', async (code) => {
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('x'), { code }))
    const res = await GET(new Request('http://localhost/api/especes/1/sous-especes'), { params: Promise.resolve({ cd_ref: '1' }) })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it.each(['42P01', '42703'])('VM absente ou d’ancien schéma (%s) ⇒ bloc vide, jamais un 500', async (code) => {
    mockQuery.mockRejectedValueOnce(pgError(code))
    const res = await appel('4117')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ sous_especes: [], groupe: null })
  })

  it('cd_ref invalide ⇒ 400, aucune requête', async () => {
    const res = await appel('abc')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })
})
