// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Paires D2 et D3 (story `backlog-sensibilite-5b`, AC9) : faux contexte, sans base. Chaque paire
 * est verte quand la route et la couche (ou la VM) s'accordent, rouge sur l'écart qu'elle existe
 * pour voir, et son côté SQL lit la couche ou la VM, jamais la source.
 */
import { describe, it, expect } from 'vitest'
import D2 from '../paires/d2-totaux-multi-zones'
import D3 from '../paires/d3-calendrier-zone-vm'
import { comparer, type Contexte, type ReponseHttp } from '../types'
import { exigerLecture } from '../infra'

function contexte(get: (chemin: string) => ReponseHttp, sql: (texte: string, params?: readonly unknown[]) => Record<string, unknown>[], vus: string[] = []): Contexte {
  return {
    aujourdhui: '2026-10-10',
    schema: 'web',
    perimetre: { regnes: [] },
    compter: () => {},
    memo: async <T,>(_c: string, f: () => Promise<T>) => f(),
    get: async (chemin) => get(chemin),
    sql: async <T extends Record<string, unknown>>(texte: string, params?: readonly unknown[]) => {
      vus.push(texte)
      return sql(texte, params) as T[]
    },
  }
}

const ok = (corps: unknown): ReponseHttp => ({ statut: 200, corps }) as ReponseHttp

describe('D2 : les totaux multi-zones comptent-ils une observation une fois ?', () => {
  const sqlD2 = (distinctEpci: number) => (texte: string, params?: readonly unknown[]) => {
    if (/territoire_stats_summary/.test(texte)) return [{ code: 'E1' }, { code: 'E2' }]
    if (/zone_type_code = 'COM'/.test(texte)) return [{ n: '23' }]
    return [{ n: params?.[0] === 'E1' ? distinctEpci : 4 }]
  }
  const getD2 = (chemin: string) => {
    if (chemin.startsWith('/api/data/global-stats')) return ok({ totalObs: 23, totalEsp: 5 })
    const code = /code=(\w+)/.exec(chemin)?.[1]
    return ok(code === 'E1' ? [{ 'Nb Obs': 10 }, { 'Nb Obs': 5 }] : [{ 'Nb Obs': 4 }])
  }

  it('vert quand l’accueil et chaque EPCI égalent le compte distinct de la couche', async () => {
    const m = await D2.mesurer(contexte(getD2, sqlD2(15)))
    expect(comparer(m.A, m.B, [], '2026-10-10').etat).toBe('VERT')
  })

  it('rouge quand une page somme une observation diluée deux fois', async () => {
    const m = await D2.mesurer(contexte(getD2, sqlD2(13)))
    const v = comparer(m.A, m.B, [], '2026-10-10')
    expect(v.etat).toBe('ROUGE')
    if (v.etat === 'ROUGE') expect(v.premier?.cle).toBe('EPCI E1')
  })

  it('chaque requête de D2 passe le garde de lecture seule de la sonde', async () => {
    const vus: string[] = []
    await D2.mesurer(contexte(getD2, sqlD2(15), vus))
    expect(vus.length).toBeGreaterThan(0)
    for (const t of vus) expect(() => exigerLecture(t)).not.toThrow()
  })

  it('le côté B lit la couche en observations distinctes, jamais la source', async () => {
    const vus: string[] = []
    await D2.mesurer(contexte(getD2, sqlD2(15), vus))
    const couche = vus.filter((t) => /obs_zone_publique/.test(t))
    expect(couche.length).toBe(3)
    for (const t of couche) {
      expect(t).toContain('COUNT(DISTINCT z.id_synthese)')
      expect(t).toContain("z.sensi_grain <> 'departement'")
    }
    expect(vus.join('\n')).not.toMatch(/gn_synthese|cor_area_synthese/)
  })
})

describe('D3 : le calendrier d’une zone égale-t-il sa VM ?', () => {
  const sqlD3 = (mai: number) => (texte: string, params?: readonly unknown[]) => {
    if (/territoire_stats_summary/.test(texte)) return [{ code: '80021' }]
    expect(params?.[0]).toBe('80021')
    return [
      { an: 2024, mois: 4, n: '2' },
      { an: 2024, mois: 5, n: String(mai) },
    ]
  }
  const getD3 = () => ok({ days: [{ day: '2024-04-01', value: 1 }, { day: '2024-04-20', value: 1 }, { day: '2024-05-03', value: 3 }] })

  it('vert quand les jours de chaque mois somment la VM', async () => {
    const m = await D3.mesurer(contexte(getD3, sqlD3(3)))
    expect(comparer(m.A, m.B, [], '2026-10-10').etat).toBe('VERT')
  })

  it('rouge, au mois près, quand le calendrier compte autre chose que la VM', async () => {
    const m = await D3.mesurer(contexte(getD3, sqlD3(4)))
    const v = comparer(m.A, m.B, [], '2026-10-10')
    expect(v.etat).toBe('ROUGE')
    if (v.etat === 'ROUGE') expect(v.premier?.cle).toBe('80021 · 2024-05')
  })

  it('un calendrier dégradé n’est jamais lu comme un zéro', async () => {
    const m = await D3.mesurer(contexte(() => ok({ days: [], degrade: { raison: 'volume' } }), sqlD3(3)))
    const v = comparer(m.A, m.B, [], '2026-10-10')
    expect(v.etat).not.toBe('VERT')
  })

  it('le côté B lit la VM au périmètre de règnes, jamais la source', async () => {
    const vus: string[] = []
    await D3.mesurer(contexte(getD3, sqlD3(3), vus))
    expect(vus[1]).toContain('.observatoire_commune')
    expect(vus[1]).toContain('regne = ANY($2::text[])')
    expect(vus.join('\n')).not.toMatch(/gn_synthese/)
  })
  it('chaque requête de D3 passe le garde de lecture seule de la sonde', async () => {
    // Le contexte factice ne passe pas par `exigerLecture` : D3 commençait par une parenthèse et
    // n'a été refusée que sur la démo (2026-10-12).
    const vus: string[] = []
    await D3.mesurer(contexte(getD3, sqlD3(3), vus))
    expect(vus.length).toBeGreaterThan(0)
    for (const t of vus) expect(() => exigerLecture(t)).not.toThrow()
  })
})
