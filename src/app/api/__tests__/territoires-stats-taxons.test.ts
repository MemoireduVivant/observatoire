// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-zones-taxons-sans-espece` : la liste `/api/territoires/stats` sert `nb_taxons` sur
 * une zone observée à 0 espèce, et seulement sur elle.
 *
 * Ce que ce fichier tient : la requête complémentaire ne part QUE s'il existe une telle zone (une
 * liste ordinaire garde son unique requête, octet pour octet) ; les codes et `typeVal` arrivent en
 * `$N`, jamais dans le texte SQL ; un échec du complément rend la liste en 200, sans `nb_taxons`.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  return { ...reel, default: { query: vi.fn() } }
})

import pool from '@/lib/db'
import { invaliderTypesGeneriques, sqlRegistreTypes } from '@/lib/territoireConfigServeur'
import { GET as getStats } from '../territoires/stats/route'
import { CACHE_AGGREGATES, CACHE_PREVIEW_PRIVE } from '@/lib/cacheHeaders'

const mockQuery = vi.mocked(pool.query)

const ID_TYPE = 'qx_essai'
const COMPLEMENT = /COUNT\(DISTINCT cd_ref\)/

interface Base {
  lignes: unknown[]
  /** Lignes de la requête complémentaire, ou une erreur qu'elle lève. */
  taxons?: unknown[] | Error
}

function base({ lignes, taxons = [] }: Base) {
  mockQuery.mockImplementation((async (sql: string) => {
    if (sql === sqlRegistreTypes()) {
      return {
        rows: [{
          id_type: ID_TYPE, code_source: 'QXESSAI', libelle: 'Essais', libelle_singulier: 'Essai',
          famille: 'administratif', construit: true, a_des_observations: true, zones_servies: 3,
        }],
      }
    }
    if (COMPLEMENT.test(sql)) {
      if (taxons instanceof Error) throw taxons
      return { rows: taxons }
    }
    if (/territoire_stats_summary/.test(sql)) return { rows: lignes }
    return { rows: [] }
  }) as never)
}

const complements = () =>
  (mockQuery.mock.calls as unknown as Array<[string, unknown[]?]>)
    .filter(([sql]) => COMPLEMENT.test(sql))
    .map(([sql, params]) => ({ sql, params: params ?? [] }))

const appeler = (type: string) => getStats(new Request(`http://localhost/api/territoires/stats?type=${type}`))

const VAULX_MILIEU = { code: '62841', nom: 'Vaulx-Milieu', nb_obs: 55, nb_esp: 8, nom_ambigu: false }
const VAULX_VRAUCOURT = { code: '62839', nom: 'Vaulx-Vraucourt', nb_obs: 1, nb_esp: 0, nom_ambigu: false }

beforeEach(() => {
  mockQuery.mockReset()
  invaliderTypesGeneriques()
})

afterEach(() => vi.restoreAllMocks())

describe('backlog-zones-taxons-sans-espece : nb_taxons de la liste', () => {
  it('liste ordinaire : aucune requête complémentaire, réponse inchangée', async () => {
    base({ lignes: [VAULX_MILIEU] })
    const res = await appeler('com')
    expect(res.status).toBe(200)
    expect(complements()).toEqual([])
    expect(await res.json()).toEqual([{ code: '62841', nom: 'Vaulx-Milieu', nb_obs: 55, nb_esp: 8 }])
  })

  it('zone vide du référentiel (`nb_obs = 0`) : pas de complément, « 0 esp. » inchangé', async () => {
    base({ lignes: [{ code: '62879', nom: 'Warluzel', nb_obs: 0, nb_esp: 0, nom_ambigu: false }] })
    const res = await appeler('com')
    expect(complements()).toEqual([])
    expect(await res.json()).toEqual([{ code: '62879', nom: 'Warluzel', nb_obs: 0, nb_esp: 0 }])
  })

  it('zone au genre seul : une requête, codes en tableau, `nb_taxons` sur elle seule', async () => {
    base({ lignes: [VAULX_MILIEU, VAULX_VRAUCOURT], taxons: [{ code: '62839', nb_taxons: 1 }] })
    const res = await appeler('com')
    expect(res.status).toBe(200)
    const [c, ...reste] = complements()
    expect(reste).toEqual([])
    expect(c.sql).toContain('web.observatoire_commune')
    expect(c.sql).toMatch(/insee = ANY\(\$1::text\[\]\)/)
    expect(c.sql).not.toContain('62839')
    expect(c.sql).not.toMatch(/type_zone/)
    expect(c.params).toEqual([['62839']])
    expect(await res.json()).toEqual([
      { code: '62841', nom: 'Vaulx-Milieu', nb_obs: 55, nb_esp: 8 },
      { code: '62839', nom: 'Vaulx-Vraucourt', nb_obs: 1, nb_esp: 0, nb_taxons: 1 },
    ])
  })

  it('comptes en chaîne (pilote `pg`) : la zone est reconnue, `nb_taxons` rendu en nombre', async () => {
    base({
      lignes: [{ code: 'Z1', nom: 'Zone', nb_obs: '4', nb_esp: '0', nom_ambigu: false }],
      taxons: [{ code: 'Z1', nb_taxons: '3' }],
    })
    const zones = await (await appeler('znieff')).json()
    expect(complements()[0].sql).toMatch(/code_zone = ANY\(\$1::text\[\]\)/)
    expect(zones[0].nb_taxons).toBe(3)
  })

  it.each([
    ['pnr', 'PNR'],
    ['rnn', 'RNN'],
  ])('%s : filtré par `type_zone`, valeur en second paramètre', async (type, typeVal) => {
    base({ lignes: [{ code: 'P1', nom: 'Parc', nb_obs: 2, nb_esp: 0, nom_ambigu: false }], taxons: [{ code: 'P1', nb_taxons: 2 }] })
    await appeler(type)
    const [c] = complements()
    expect(c.sql).toContain('web.observatoire_protection')
    expect(c.sql).toMatch(/type_zone = \$2/)
    expect(c.sql).not.toContain(`'${typeVal}'`)
    expect(c.params).toEqual([['P1'], typeVal])
  })

  it('type générique : `id_type` en paramètre, jamais dans le texte SQL', async () => {
    base({ lignes: [{ code: 'G1', nom: 'Zonage', nb_obs: 3, nb_esp: 0, nom_ambigu: false }], taxons: [{ code: 'G1', nb_taxons: 1 }] })
    await appeler(ID_TYPE)
    const [c] = complements()
    expect(c.sql).toContain('web.observatoire_zonage')
    expect(c.sql).not.toContain(ID_TYPE)
    expect(c.params).toEqual([['G1'], ID_TYPE])
  })

  it('complément en échec : 200, liste servie sans `nb_taxons`, erreur journalisée', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    base({ lignes: [VAULX_MILIEU, VAULX_VRAUCOURT], taxons: new Error('coupure') })
    const res = await appeler('com')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([
      { code: '62841', nom: 'Vaulx-Milieu', nb_obs: 55, nb_esp: 8 },
      { code: '62839', nom: 'Vaulx-Vraucourt', nb_obs: 1, nb_esp: 0 },
    ])
    expect(journal).toHaveBeenCalled()
    // La liste incomplète ne part pas dans le cache partagé (24 h sous `CACHE_AGGREGATES`).
    expect(res.headers.get('Cache-Control')).toBe(CACHE_PREVIEW_PRIVE['Cache-Control'])
  })

  it('complément réussi : la liste garde le cache partagé', async () => {
    base({ lignes: [VAULX_VRAUCOURT], taxons: [{ code: '62839', nb_taxons: 1 }] })
    const res = await appeler('com')
    expect(res.headers.get('Cache-Control')).toBe(CACHE_AGGREGATES['Cache-Control'])
  })
})
