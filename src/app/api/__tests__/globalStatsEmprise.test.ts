// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le grand compteur de l'accueil, quand l'instance a déclaré son emprise (story
 * `backlog-territoires-3-emprise-instance`, AC6 ; décisions D3-5 et D3-6).
 *
 * ⛔ CE QUE CES TESTS GARDENT. Avec une emprise publiée, l'accueil affiche UN chiffre, celui des
 * observations rattachées à l'emprise, comptées une fois, quel que soit le type choisi dans le
 * chevron. Sans emprise (VM `home_emprise` absente, vide, ou à valeurs nulles), la route doit
 * jouer EXACTEMENT le chemin d'avant la story : même SQL, mêmes paramètres, même réponse. Un
 * repli qui rendrait 0, ou un 500, sur une instance qui n'a rien déclaré serait une panne visible
 * à l'endroit le plus vu du site.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { GET as getGlobalStats } from '../data/global-stats/route'
import { attendreSeuleLaCarteDesTypes } from '@/test/carteDesTypes'

const mockQuery = vi.mocked(pool.query)
const req = (params = '') => new Request(`http://localhost/api/data/global-stats${params}`)

const erreur = (code: string, message: string) => Object.assign(new Error(message), { code })

/** Le chemin d'avant la story, tel qu'il est lu dans `home_global_stats` (premier essai). */
const SQL_DU_STATU_QUO = `SELECT COALESCE(total_obs_distinct, total_obs)::text AS total_obs, total_esp::text
                FROM web.home_global_stats WHERE area_type = $1`

const ligneEmprise = { obs_emprise: '575224', esp_emprise: '7129' }
const ligneType = { total_obs: '576454', total_esp: '7134' }

beforeEach(() => {
  mockQuery.mockReset()
})

describe('emprise publiée : un seul chiffre pour tous les types', () => {
  it.each(['com', 'epci', 'mailles'])('?type=%s rend les compteurs de l’emprise, en une seule requête', async (type) => {
    mockQuery.mockResolvedValueOnce({ rows: [ligneEmprise] } as never)
    const res = await getGlobalStats(req(`?type=${type}`))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ totalObs: 575224, totalEsp: 7129 })
    expect(mockQuery).toHaveBeenCalledTimes(1)
    const [sql, params] = mockQuery.mock.calls[0] as unknown as [string, unknown[]]
    expect(sql).toContain('home_emprise')
    expect(sql).not.toContain('home_global_stats')
    expect(params).toEqual(['EMPRISE'])
  })
})

describe('sans emprise : le chemin d’avant la story, inchangé', () => {
  const casDeRepli: Array<[string, () => void]> = [
    ['VM absente (42P01)', () => mockQuery.mockRejectedValueOnce(erreur('42P01', 'relation "web.home_emprise" does not exist'))],
    ['colonne absente (42703)', () => mockQuery.mockRejectedValueOnce(erreur('42703', 'column "total_esp" does not exist'))],
    ['aucune ligne', () => mockQuery.mockResolvedValueOnce({ rows: [] } as never)],
    ['ligne à NULL', () => mockQuery.mockResolvedValueOnce({ rows: [{ obs_emprise: null, esp_emprise: '12' }] } as never)],
  ]

  it.each(casDeRepli)('%s ⇒ la requête et la réponse du statu quo, jamais 0', async (_nom, preparer) => {
    preparer()
    mockQuery.mockResolvedValueOnce({ rows: [ligneType] } as never)
    const res = await getGlobalStats(req('?type=com'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ totalObs: 576454, totalEsp: 7134 })
    expect(mockQuery).toHaveBeenCalledTimes(2)
    const [sql, params] = mockQuery.mock.calls[1] as unknown as [string, unknown[]]
    expect(sql).toBe(SQL_DU_STATU_QUO)
    expect(params).toEqual(['com'])
  })

  it('une erreur ordinaire sur l’emprise est journalisée, puis le statu quo est servi', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mockQuery.mockRejectedValueOnce(new Error('connexion perdue')).mockResolvedValueOnce({ rows: [ligneType] } as never)
    const res = await getGlobalStats(req('?type=epci'))
    expect(await res.json()).toEqual({ totalObs: 576454, totalEsp: 7134 })
    expect(journal).toHaveBeenCalledTimes(1)
    expect(String(journal.mock.calls[0][0])).toContain('emprise')
    journal.mockRestore()
  })

  it('une VM absente ne journalise rien : c’est l’état normal d’une instance sans emprise', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mockQuery
      .mockRejectedValueOnce(erreur('42P01', 'relation "web.home_emprise" does not exist'))
      .mockResolvedValueOnce({ rows: [ligneType] } as never)
    await getGlobalStats(req('?type=com'))
    expect(journal).not.toHaveBeenCalled()
    journal.mockRestore()
  })

  it('un type hors whitelist reste un 400, sans aucune requête', async () => {
    const res = await getGlobalStats(req('?type=invalid'))
    expect(res.status).toBe(400)
    attendreSeuleLaCarteDesTypes(mockQuery, 'invalid')
  })
})
