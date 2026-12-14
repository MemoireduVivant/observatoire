// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Un type de territoire générique servi par les routes (story `backlog-territoires-4-vm-generique`,
 * AC6, D4-6). Une route par famille de SQL : la VM zonale (`synthese`), les contours (la tuile,
 * depuis le retrait des routes GeoJSON par la story `backlog-contours-7-retrait`), l'agrégat par
 * zone (`stats`), la boîte de la zone dans le référentiel (`bbox`).
 *
 * L'`id_type` et le code source d'un type générique viennent de la base : ce sont des DONNÉES.
 * Ils doivent arriver en `$N`, jamais dans le texte SQL, même validés par la carte des types. Les
 * valeurs d'essai sont choisies pour ne pouvoir apparaître dans aucun SQL par hasard.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// La tuile passe par la barrière d'accès et lit l'aperçu : désactivée, sans aperçu.
vi.mock('@/lib/siteAccessEtat', () => ({
  lireEtatSiteAccess: async () => ({ kind: 'desactivee' }),
  invalidateSiteAccessCache: () => {},
}))
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: vi.fn(async () => false),
  getSeuilEmprisePrevisualise: vi.fn(async () => null),
  getPerimetrePrevisualise: async () => null,
}))

vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  const query = vi.fn()
  // La tuile lit la VM par `queryWithTimeout` : branché sur le même mock.
  return { ...reel, default: { query }, queryWithTimeout: vi.fn((sql: unknown, params: unknown) => query(sql, params)) }
})

import pool from '@/lib/db'
import { invaliderTypesGeneriques, sqlRegistreTypes } from '@/lib/territoireConfigServeur'
import { GET as getSynthese } from '../territoires/synthese/route'
import { GET as getTuileZxy } from '../territoires/tuiles/[z]/[x]/[y]/route'
import { SQL_DERNIERE_BASCULE_SERVIE, SQL_ETAT_CONTOURS, composerVersion, viderCacheVersionTuiles } from '@/lib/tuilesContours'
import { GET as getStats } from '../territoires/stats/route'
import { GET as getBbox } from '../territoires/bbox/route'

const mockQuery = vi.mocked(pool.query)

const ID_TYPE = 'qx_essai'
const CODE_SOURCE = 'QXESSAI'

/** La tuile `8/129/88`, appelée comme les autres routes (une requête, une réponse). */
const getTuile = (r: Request) => getTuileZxy(r, { params: Promise.resolve({ z: '8', x: '129', y: '88' }) })
const V = composerVersion(81234, '40')

const req = (route: string, params: Record<string, string>) => {
  const url = new URL(`http://localhost/api/territoires/${route}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  return new Request(url.toString())
}

/** Le registre des types rend le type d'essai ; toute autre requête rend une ligne neutre. */
function brancherBase(): void {
  mockQuery.mockImplementation((async (sql: string) => {
    if (sql === SQL_ETAT_CONTOURS) return { rows: [{ oid: 81234, journal: true }] }
    if (sql === SQL_DERNIERE_BASCULE_SERVIE) return { rows: [{ id: '40' }] }
    if (/ST_AsMVT/.test(sql)) return { rows: [{ tuile: Buffer.from([0x1a, 0x00]) }] }
    if (sql === sqlRegistreTypes()) {
      return {
        rows: [{
          id_type: ID_TYPE, code_source: CODE_SOURCE, libelle: 'Essais', libelle_singulier: 'Essai',
          famille: 'administratif', construit: true, a_des_observations: true, zones_servies: 3,
        }],
      }
    }
    return { rows: [] }
  }) as never)
}

/** Les requêtes de données : toutes sauf la lecture de la carte et de la version des tuiles. */
function requetesDeDonnees(): Array<{ sql: string; params: unknown[] }> {
  return (mockQuery.mock.calls as unknown as Array<[string, unknown[]?]>)
    .filter(([sql]) => sql !== sqlRegistreTypes() && sql !== SQL_ETAT_CONTOURS && sql !== SQL_DERNIERE_BASCULE_SERVIE)
    .map(([sql, params]) => ({ sql, params: params ?? [] }))
}

function attendreDonneesEnParametres(attendus: string[]): void {
  const requetes = requetesDeDonnees()
  expect(requetes.length, 'au moins une requête de données').toBeGreaterThan(0)
  for (const { sql } of requetes) {
    expect(sql).not.toContain(ID_TYPE)
    expect(sql).not.toContain(CODE_SOURCE)
  }
  const params = requetes.flatMap((r) => r.params)
  for (const a of attendus) expect(params, a).toContain(a)
}

beforeEach(() => {
  mockQuery.mockReset()
  invaliderTypesGeneriques()
  viderCacheVersionTuiles()
  brancherBase()
})

describe('un type générique, servi par la VM générique', () => {
  it('synthese : lit observatoire_zonage, id_type en paramètre', async () => {
    const res = await getSynthese(req('synthese', { type: ID_TYPE, code: 'Z1' }))
    expect(res.status).toBe(200)
    attendreDonneesEnParametres([ID_TYPE, 'Z1'])
    expect(requetesDeDonnees().some((r) => r.sql.includes('web.observatoire_zonage') && /type_zone = \$\d/.test(r.sql))).toBe(true)
  })

  it('tuile de contours : code source et id_type en paramètres', async () => {
    const res = await getTuile(req('tuiles/8/129/88/', { type: ID_TYPE, v: V }))
    expect(res.status).toBe(200)
    attendreDonneesEnParametres([CODE_SOURCE, ID_TYPE])
  })

  it('stats : id_type en paramètre', async () => {
    const res = await getStats(req('stats', { type: ID_TYPE }))
    expect(res.status).toBe(200)
    attendreDonneesEnParametres([ID_TYPE])
  })

  it('bbox : code source en paramètre', async () => {
    await getBbox(req('bbox', { type: ID_TYPE, code: 'Z1' }))
    attendreDonneesEnParametres([CODE_SOURCE, 'Z1'])
  })

  it('bbox (backlog-contours-4, D4-11) : les zones du zonage publié, jamais ref_geo', async () => {
    await getBbox(req('bbox', { type: ID_TYPE, code: 'Z1' }))
    const [requete] = requetesDeDonnees()
    expect(requete.sql).toContain('diffusion.zonage_zone zz WHERE zz.code_source = $1 AND zz.code = $2')
    expect(requete.sql).not.toContain('ref_geo.l_areas')
    expect(requete.params).toEqual([CODE_SOURCE, 'Z1'])
  })

  it('un type absent de la carte reste un 400, sans requête de données', async () => {
    for (const [route, get] of [['synthese', getSynthese], ['tuiles/8/129/88/', getTuile], ['stats', getStats], ['bbox', getBbox]] as const) {
      const res = await get(req(route, { type: 'autre_type', code: 'Z1' }))
      expect(res.status, route).toBe(400)
    }
    expect(requetesDeDonnees()).toEqual([])
  })
})
