// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Paire D1 (story `backlog-sensibilite-5a`, AC6) : échantillon déterministe, et la paire rougit
 * quand la route dessine plus que le grain précis de la couche. Faux contexte, sans base.
 */
import { describe, it, expect } from 'vitest'
import D1, { echantillonner } from '../paires/d1-points-grain-precis'
import { comparer, type Contexte, type ReponseHttp } from '../types'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

const espece = (cd_ref: number, nb_obs: number, cd_ref_sp: number | null = cd_ref) =>
  ({ cd_ref, nb_obs, cd_ref_sp, nom_valide: `Taxon ${cd_ref}` }) as unknown as EspeceCatalogue

function contexte(feed: EspeceCatalogue[], route: (cd: number) => ReponseHttp, couche: (cd: number) => [number, number]): Contexte {
  return {
    aujourdhui: '2026-10-10',
    schema: 'web',
    perimetre: { regnes: [] },
    compter: () => {},
    memo: async <T,>() => feed as unknown as T,
    get: async (chemin) => route(Number(/especes\/(\d+)\/points/.exec(chemin)?.[1])),
    sql: async <T extends Record<string, unknown>>(_texte: string, params?: readonly unknown[]) => {
      const [dessines, non_ponctuelles] = couche(params?.[0] as number)
      return [{ dessines, non_ponctuelles }] as unknown as T[]
    },
  }
}

const reponse = (n: number, nb: number): ReponseHttp =>
  ({ statut: 200, corps: { features: Array.from({ length: n }, () => ({})), meta: { nb_non_ponctuelles: nb } } }) as unknown as ReponseHttp

describe('D1 — les routes de points ne servent-elles que le grain précis ?', () => {
  it('échantillon : espèces seules, sous le plafond de points, trois plus et trois moins observées', () => {
    const feed = [espece(1, 30_000), espece(2, 900), espece(3, 800), espece(4, 700), espece(5, 2), espece(6, 1), espece(7, 3), espece(8, 500, 2)]
    expect(echantillonner(feed).map((e) => e.cd_ref)).toEqual([2, 3, 4, 7, 5, 6])
  })

  it('vert quand la route dessine exactement le précis de la couche et compte le reste', async () => {
    const ctx = contexte([espece(10, 5)], () => reponse(3, 2), () => [3, 2])
    const m = await D1.mesurer(ctx)
    expect(comparer(m.A, m.B, [], '2026-10-10').etat).toBe('VERT')
  })

  it('rouge quand un grain non précis est dessiné (la fuite que la paire existe pour voir)', async () => {
    const ctx = contexte([espece(10, 5)], () => reponse(4, 1), () => [3, 2])
    const m = await D1.mesurer(ctx)
    const v = comparer(m.A, m.B, [], '2026-10-10')
    expect(v.etat).toBe('ROUGE')
    if (v.etat === 'ROUGE') expect(v.premier?.cle).toBe('Taxon 10 (10) · dessinés')
  })

  it('le côté B lit la couche, jamais la source ni l’accesseur', async () => {
    const vus: string[] = []
    const ctx = contexte([espece(10, 5)], () => reponse(0, 0), () => [0, 0])
    const sql = ctx.sql.bind(ctx)
    ctx.sql = async (texte, params) => {
      vus.push(texte)
      return sql(texte, params)
    }
    await D1.mesurer(ctx)
    expect(vus[0]).toContain('FROM diffusion.obs_diffusion o')
    expect(vus[0]).not.toContain('gn_synthese')
  })
})
