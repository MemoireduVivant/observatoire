// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-contours-3-route-tuiles` : les deux routes des tuiles de contours.
 *
 * `/api/territoires/tuiles/{z}/{x}/{y}/` (une tuile MVT) et `/api/territoires/tuiles/table/` (la table
 * des zones). AC1 (en-têtes, compression, tuile vide), AC2 (forme de la table, homonymes), AC4 (la
 * version décide du cache), AC5 (VM absente : 404 nommé), AC6 (refus avant toute requête), et les
 * filtres de l'accueil (D3-4), que portaient aussi les routes GeoJSON retirées par la story
 * `backlog-contours-7-retrait`. Le SQL lui-même est
 * prouvé par `src/lib/__tests__/tuilesContours.test.ts` ; le décodage des tuiles réelles, par les
 * mesures sur herpéto (dossier de mesures de la story).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import type { EtatBarriere } from '@/lib/siteAccessCore'

const etat = vi.hoisted(() => ({ courant: { kind: 'desactivee' } as EtatBarriere, preview: false }))
vi.mock('@/lib/siteAccessEtat', () => ({
  lireEtatSiteAccess: async () => etat.courant,
  invalidateSiteAccessCache: () => {},
}))
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: vi.fn(async () => etat.preview),
  getSeuilEmprisePrevisualise: vi.fn(async () => null),
  getPerimetrePrevisualise: async () => null,
}))
vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  const query = vi.fn()
  return { ...reel, default: { query }, queryWithTimeout: vi.fn((sql: unknown, params: unknown) => query(sql, params)) }
})

import pool from '@/lib/db'
import { CACHE_PREVIEW_PRIVE, CACHE_TABLE_CONTOURS, CACHE_TUILES } from '@/lib/cacheHeaders'
import { SQL_ETAT_EMPRISE, viderCachesSeuilEmprise } from '@/lib/seuilEmprise'
import { empreinteSeuilEmprise, resolveSeuilEmprise } from '@/lib/seuilEmpriseCore'
import { SQL_ETAT_ZONES_VIDES, viderCachesZonesAffichees } from '@/lib/zonesAfficheesServeur'
import { SQL_DERNIERE_BASCULE_SERVIE, SQL_ETAT_CONTOURS, composerVersion, viderCacheVersionTuiles } from '@/lib/tuilesContours'
import { declarationDe } from '@/lib/siteAccess'
import { GET as getTuile } from '../territoires/tuiles/[z]/[x]/[y]/route'
import { GET as getTable } from '../territoires/tuiles/table/route'

const mockQuery = vi.mocked(pool.query)
const V = composerVersion(81234, '40')
const MVT = Buffer.from([0x1a, 0x05, 0x0a, 0x03, 0x7a, 0x6f, 0x6e, 0x65, 0x73].concat(Array(400).fill(0x20)))
const SEUIL = { seuil_pct: 30, toujours: [], jamais: [] }

interface Base {
  oid?: number | null
  tuile?: Buffer | null
  lignesTable?: unknown[]
  homonymes?: unknown[]
  erreurVm?: string
  emprise?: { parts: boolean; publiee: boolean }
  mode?: 'observees' | 'referentiel' | null
  vides?: { contours: boolean; contours_tous_types?: boolean; parts_hors_liens: boolean }
}

function base({
  oid = 81234,
  tuile = MVT,
  lignesTable = [],
  homonymes = [],
  erreurVm,
  emprise = { parts: false, publiee: false },
  mode = null,
  vides = { contours: true, parts_hors_liens: true },
}: Base = {}) {
  mockQuery.mockImplementation((async (sql: string, params?: unknown[]) => {
    if (sql === SQL_ETAT_CONTOURS) return { rows: [{ oid, journal: true }] }
    if (sql === SQL_DERNIERE_BASCULE_SERVIE) return { rows: [{ id: '40' }] }
    if (sql === SQL_ETAT_EMPRISE) return { rows: [emprise] }
    if (sql === SQL_ETAT_ZONES_VIDES) return { rows: [vides] }
    if (/admin_config/.test(sql)) {
      const valeur = params?.[0] === 'zones_affichees' ? (mode ? { mode } : null) : SEUIL
      return { rows: valeur === null ? [] : [{ value: valeur }] }
    }
    if (/^SELECT code, dep_nom, dep_ambigu FROM/.test(sql)) return { rows: homonymes }
    if (/contours_paliers/.test(sql)) {
      if (erreurVm) throw Object.assign(new Error('relation absente'), { code: erreurVm })
      return /ST_AsMVT/.test(sql) ? { rows: [{ tuile }] } : { rows: lignesTable }
    }
    return { rows: [] }
  }) as never)
}

const requeteTuile = () => mockQuery.mock.calls.find(([sql]) => /ST_AsMVT/.test(String(sql)))
const ctx = (z: string, x: string, y: string) => ({ params: Promise.resolve({ z, x, y }) })

function tuile(query = `?type=com&v=${V}`, zxy: [string, string, string] = ['8', '129', '88'], entetes: Record<string, string> = {}) {
  return getTuile(new Request(`http://localhost/api/territoires/tuiles/${zxy.join('/')}/${query}`, { headers: entetes }), ctx(...zxy))
}
function table(query = `?type=com&v=${V}`) {
  return getTable(new Request(`http://localhost/api/territoires/tuiles/table/${query}`))
}

beforeEach(() => {
  mockQuery.mockReset()
  viderCacheVersionTuiles()
  viderCachesSeuilEmprise()
  viderCachesZonesAffichees()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  etat.courant = { kind: 'desactivee' }
  etat.preview = false
  vi.unstubAllEnvs()
})

describe('AC1 : la tuile', () => {
  it('MVT brut sans Accept-Encoding, type et Vary posés, à la version courante sous CACHE_TUILES', async () => {
    base()
    const r = await tuile()
    expect(r.status).toBe(200)
    expect(r.headers.get('Content-Type')).toBe('application/vnd.mapbox-vector-tile')
    expect(r.headers.get('Vary')).toBe('Accept-Encoding')
    expect(r.headers.get('Content-Encoding')).toBeNull()
    expect(r.headers.get('Cache-Control')).toBe(CACHE_TUILES['Cache-Control'])
    expect(r.headers.get('netlify-vary')).toBe('query=type|v|accueil|se|zv')
    expect(Buffer.from(await r.arrayBuffer())).toEqual(MVT)
  })

  it('jamais compressée par la route, même si le client accepte gzip : la compression est celle du proxy', async () => {
    // Next ≥ 15.5.16 retire `Content-Encoding` de toute réponse de route (`send-response.js`,
    // FORBIDDEN_HEADERS) : un corps gzippé par la route partait sans son en-tête, le proxy
    // (Traefik gzip de Coolify) le recompressait, et la carte recevait du gzip illisible
    // (incident du 2026-11-26, backlog-publication-1-securite).
    base()
    const r = await tuile(undefined, undefined, { 'accept-encoding': 'gzip, deflate, br' })
    expect(r.headers.get('Content-Encoding')).toBeNull()
    expect(r.headers.get('Vary')).toBe('Accept-Encoding')
    expect(Buffer.from(await r.arrayBuffer())).toEqual(MVT)
  })

  it.each([null, Buffer.alloc(0)])('ST_AsMVT vide (%j) : 200, corps vide, jamais encodé', async (vide) => {
    base({ tuile: vide })
    const r = await tuile(undefined, undefined, { 'accept-encoding': 'gzip' })
    expect(r.status).toBe(200)
    expect(r.headers.get('Content-Encoding')).toBeNull()
    expect((await r.arrayBuffer()).byteLength).toBe(0)
  })

  it('z, x, y passent en paramètres, la VM est lue par le palier z', async () => {
    base()
    await tuile(undefined, ['11', '1037', '704'])
    const [sql, params] = requeteTuile()!
    expect((params as unknown[]).slice(0, 4)).toEqual(['COM', 11, 1037, 704])
    expect(String(sql)).not.toMatch(/\b1037\b|\b704\b/)
  })

  it('sans ?accueil=1 : les zones qui portent des données publiques, rien d’autre', async () => {
    base()
    await tuile()
    const sql = String(requeteTuile()![0])
    expect(sql).toMatch(/AND EXISTS \(SELECT 1 FROM \S+observatoire_commune z WHERE z\.insee = c\.area_code\)/)
    expect(sql).not.toMatch(/zonage_zone|touche_commune|AND TRUE/)
    expect(mockQuery.mock.calls.some(([s]) => s === SQL_ETAT_EMPRISE)).toBe(false)
  })
})

describe('D3-4 : les filtres de l’accueil', () => {
  const SE = empreinteSeuilEmprise(resolveSeuilEmprise(SEUIL))

  it('?accueil=1 avec une emprise publiée : le filtre d’emprise, dans le cache partagé', async () => {
    base({ emprise: { parts: true, publiee: true } })
    const r = await tuile(`?type=com&v=${V}&accueil=1&se=${SE}`)
    const sql = String(requeteTuile()![0])
    expect(sql).toContain('AND NOT (c.area_code = ANY($5::text[]))')
    expect(sql).toContain('zonage_zone ze')
    expect(r.headers.get('Cache-Control')).toBe(CACHE_TUILES['Cache-Control'])
  })

  it('empreinte se en retard : l’état courant, hors du cache partagé', async () => {
    base({ emprise: { parts: true, publiee: true } })
    const r = await tuile(`?type=com&v=${V}&accueil=1&se=zzzz`)
    expect(r.status).toBe(200)
    expect(r.headers.get('Cache-Control')).toBe(CACHE_PREVIEW_PRIVE['Cache-Control'])
  })

  it('zones vides (referentiel) : toutes les zones du type ; zv absent de l’URL : hors cache partagé', async () => {
    base({ mode: 'referentiel' })
    const avecZv = await tuile(`?type=com&v=${V}&accueil=1&zv=1`)
    expect(String(requeteTuile()![0])).toMatch(/AND TRUE\s/)
    expect(avecZv.headers.get('Cache-Control')).toBe(CACHE_TUILES['Cache-Control'])
    mockQuery.mockClear()
    const sansZv = await tuile(`?type=com&v=${V}&accueil=1`)
    expect(sansZv.headers.get('Cache-Control')).toBe(CACHE_PREVIEW_PRIVE['Cache-Control'])
  })

  it('aperçu du bac à sable : hors du cache partagé', async () => {
    base()
    etat.preview = true
    const r = await tuile()
    expect(r.headers.get('Cache-Control')).toBe(CACHE_PREVIEW_PRIVE['Cache-Control'])
  })
})

describe('AC2 : la table', () => {
  const LIGNES = [
    { id: 1, code: '01001', nom: "L'Abergement-Clémenciat", sans_obs: false, palier_min: 3, palier_max: 12 },
    { id: 2, code: '59001', nom: 'Abancourt', sans_obs: false, palier_min: 3, palier_max: 12 },
    { id: 3, code: '60001', nom: 'Abancourt', sans_obs: true, palier_min: 3, palier_max: 12 },
  ]

  it('forme de D3-3, homonymes désambiguïsés, sans_obs seulement quand vrai', async () => {
    base({
      lignesTable: LIGNES,
      homonymes: [
        { code: '59001', dep_nom: 'Nord', dep_ambigu: false },
        { code: '60001', dep_nom: 'Oise', dep_ambigu: false },
      ],
    })
    const r = await table()
    expect(r.status).toBe(200)
    expect(r.headers.get('Cache-Control')).toBe(CACHE_TUILES['Cache-Control'])
    const corps = await r.json()
    expect(corps).toEqual({
      v: V,
      type: 'com',
      paliers: { min: 3, max: 12 },
      emprise: null,
      zones: [
        { id: 1, code: '01001', nom: "L'Abergement-Clémenciat" },
        { id: 2, code: '59001', nom: 'Abancourt (Nord)' },
        { id: 3, code: '60001', nom: 'Abancourt (Oise)', sans_obs: true },
      ],
    })
  })

  it('zones_referentiel absente (homonymes illisibles) : la table servie, noms nus (repris de la route GeoJSON retirée, D7-6)', async () => {
    base({ lignesTable: LIGNES })
    const reel = mockQuery.getMockImplementation()!
    mockQuery.mockImplementation((async (sql: string, params?: unknown[]) => {
      if (/^SELECT code, dep_nom, dep_ambigu FROM/.test(sql)) throw Object.assign(new Error('absente'), { code: '42P01' })
      return reel(sql as never, params as never)
    }) as never)
    const r = await table()
    expect(r.status).toBe(200)
    expect((await r.json()).zones.map((z: { nom: string }) => z.nom)).toEqual(["L'Abergement-Clémenciat", 'Abancourt', 'Abancourt'])
  })

  it('D4-12 (story 4) : la boîte des zones observées, en degrés, lue sur la première ligne', async () => {
    base({ lignesTable: LIGNES.map((l) => ({ ...l, e_ouest: '-5.1', e_sud: 41.3, e_est: 9.6, e_nord: 51.1 })) })
    const corps = await (await table()).json()
    expect(corps.emprise).toEqual([-5.1, 41.3, 9.6, 51.1])
  })

  it('D4-12 : aucune zone observée, une boîte incomplète : emprise null, jamais une boîte de NaN', async () => {
    base({ lignesTable: LIGNES.map((l) => ({ ...l, e_ouest: null, e_sud: null, e_est: null, e_nord: null })) })
    expect((await (await table()).json()).emprise).toBeNull()
    base({ lignesTable: LIGNES.map((l) => ({ ...l, e_ouest: 1, e_sud: 2, e_est: null, e_nord: 4 })) })
    expect((await (await table()).json()).emprise).toBeNull()
  })

  it('JSON en clair même si le client accepte gzip : la compression est celle du proxy (incident du 2026-11-26)', async () => {
    base({ lignesTable: LIGNES })
    const r = await getTable(new Request(`http://localhost/api/territoires/tuiles/table/?type=com&v=${V}`, { headers: { 'accept-encoding': 'gzip, br' } }))
    expect(r.status).toBe(200)
    expect(r.headers.get('Content-Encoding')).toBeNull()
    expect(r.headers.get('Content-Type')).toBe('application/json')
    expect(r.headers.get('Vary')).toBe('Accept-Encoding')
    expect(r.headers.get('Cache-Control')).toBe(CACHE_TUILES['Cache-Control'])
    const corps = JSON.parse(Buffer.from(await r.arrayBuffer()).toString('utf8'))
    expect(corps.zones).toHaveLength(3)
    expect(corps.v).toBe(V)
  })

  it('un type connu que la VM ne sert pas : 404 contours-absents', async () => {
    base({ lignesTable: [] })
    const r = await table('?type=epci&v=' + V)
    expect(r.status).toBe(404)
    expect(await r.json()).toEqual({ error: 'Contours en tuiles indisponibles', reason: 'contours-absents' })
  })
})

describe('D5-2 (story backlog-contours-5) : la table à un code', () => {
  const LIGNES = [
    { id: 1, code: '01001', nom: "L'Abergement-Clémenciat", sans_obs: false, palier_min: 3, palier_max: 12 },
    { id: 3, code: '60001', nom: 'Abancourt', sans_obs: true, palier_min: 3, palier_max: 12 },
  ]
  const HOMONYMES = [{ code: '60001', dep_nom: 'Oise', dep_ambigu: false }]
  const requeteTable = () => mockQuery.mock.calls.find(([sql]) => /contours_paliers/.test(String(sql)) && !/ST_AsMVT/.test(String(sql)))
  const requeteHomonymes = () => mockQuery.mock.calls.find(([sql]) => /^SELECT code, dep_nom, dep_ambigu FROM/.test(String(sql)))

  it('une seule entrée, identique à celle de la table complète (id, nom désambiguïsé, sans_obs)', async () => {
    base({ lignesTable: LIGNES, homonymes: HOMONYMES })
    const complete = await (await table()).json()
    base({ lignesTable: [LIGNES[1]], homonymes: HOMONYMES })
    const r = await table(`?type=com&code=60001&v=${V}`)
    expect(r.status).toBe(200)
    const corps = await r.json()
    const { emprise: _emprise, ...enTete } = complete
    expect(corps).toEqual({ ...enTete, zones: [complete.zones[1]] })
    expect(corps).not.toHaveProperty('emprise')
    expect(corps.zones).toEqual([{ id: 3, code: '60001', nom: 'Abancourt (Oise)', sans_obs: true }])
  })

  it('le code part en paramètre positionnel, les homonymes sont lus pour lui seul', async () => {
    base({ lignesTable: [LIGNES[0]] })
    await table(`?type=com&code=01001&v=${V}`)
    expect(requeteTable()?.[1]).toEqual(['COM', '01001'])
    expect(requeteHomonymes()?.[1]).toEqual(['COM', ['01001']])
  })

  it('un code que la VM ne porte pas : zones vides, 200, les paliers lus', async () => {
    base({ lignesTable: [{ id: null, code: null, nom: null, sans_obs: true, palier_min: 3, palier_max: 12 }] })
    const r = await table(`?type=com&code=99999&v=${V}`)
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ v: V, type: 'com', paliers: { min: 3, max: 12 }, zones: [] })
  })

  it('un type que la VM ne sert pas : 404 contours-absents, avec ou sans code', async () => {
    base({ lignesTable: [] })
    const r = await table(`?type=epci&code=200070993&v=${V}`)
    expect(r.status).toBe(404)
    expect((await r.json()).reason).toBe('contours-absents')
  })

  it('sans code : la table complète, les homonymes du type entier, la requête d’avant', async () => {
    base({ lignesTable: LIGNES })
    await table()
    expect(requeteTable()?.[1]).toEqual(['COM'])
    expect(requeteHomonymes()?.[1]).toEqual(['COM'])
  })

  it('?code= vide : 400, aucune requête sur la VM', async () => {
    base({ lignesTable: LIGNES })
    const r = await table('?type=com&code=')
    expect(r.status).toBe(400)
    expect(requeteTable()).toBeUndefined()
  })

  it('une coupure sous ?code= : le 503 nommé du triage, comme la table complète', async () => {
    base({ lignesTable: [LIGNES[0]] })
    const coupure = Object.assign(new Error('timeout exceeded when trying to connect'), { code: undefined })
    mockQuery.mockImplementation((async (sql: string) => {
      if (sql === SQL_ETAT_CONTOURS) return { rows: [{ oid: 81234, journal: true }] }
      if (sql === SQL_DERNIERE_BASCULE_SERVIE) return { rows: [{ id: '40' }] }
      if (/contours_paliers/.test(sql)) throw coupure
      return { rows: [] }
    }) as never)
    const r = await table(`?type=com&code=01001&v=${V}`)
    expect(r.status).toBe(503)
    expect(r.headers.get('Cache-Control')).toBe('no-store')
  })

  it('CACHE_TABLE_CONTOURS : le Cache-Control des tuiles, et code dans netlify-vary', async () => {
    expect(CACHE_TABLE_CONTOURS['Cache-Control']).toBe(CACHE_TUILES['Cache-Control'])
    expect(CACHE_TABLE_CONTOURS['netlify-vary']).toBe(`${CACHE_TUILES['netlify-vary']}|code`)
    expect(CACHE_TUILES['netlify-vary']).toBe('query=type|v|accueil|se|zv')
    base({ lignesTable: [LIGNES[0]] })
    const r = await table(`?type=com&code=01001&v=${V}`)
    expect(r.headers.get('netlify-vary')).toBe(CACHE_TABLE_CONTOURS['netlify-vary'])
    const sansV = await table('?type=com&code=01001')
    expect(sansV.headers.get('Cache-Control')).toBe(CACHE_PREVIEW_PRIVE['Cache-Control'])
  })
})

describe('AC4 : la version décide du cache', () => {
  it.each([
    ['tuile', () => tuile('?type=com')],
    ['table', () => table('?type=com')],
  ])('%s : v absent ⇒ l’état courant, private no-store', async (_n, appel) => {
    base({ lignesTable: [{ id: 1, code: 'a', nom: 'A', sans_obs: false, palier_min: 3, palier_max: 12 }] })
    const r = await appel()
    expect(r.status).toBe(200)
    expect(r.headers.get('Cache-Control')).toBe(CACHE_PREVIEW_PRIVE['Cache-Control'])
  })

  it.each([
    ['tuile', () => tuile('?type=com&v=0-1-r2')],
    ['table', () => table('?type=com&v=0-1-r2')],
  ])('%s : v périmé ⇒ relu sans cache, l’état courant, private no-store', async (_n, appel) => {
    base({ lignesTable: [{ id: 1, code: 'a', nom: 'A', sans_obs: false, palier_min: 3, palier_max: 12 }] })
    const r = await appel()
    expect(r.status).toBe(200)
    expect(r.headers.get('Cache-Control')).toBe(CACHE_PREVIEW_PRIVE['Cache-Control'])
    expect(mockQuery.mock.calls.filter(([s]) => s === SQL_ETAT_CONTOURS).length).toBe(2)
  })

  it('la table porte la version courante, même servie à une URL périmée', async () => {
    base({ lignesTable: [{ id: 1, code: 'a', nom: 'A', sans_obs: false, palier_min: 3, palier_max: 12 }] })
    expect((await (await table('?type=com&v=0-1-r2')).json()).v).toBe(V)
  })
})

describe('AC5 : VM absente, 404 nommé, jamais un 500', () => {
  it.each([
    ['tuile', () => tuile()],
    ['table', () => table()],
  ])('%s : to_regclass nul ⇒ 404 contours-absents, no-store, aucune lecture de la VM', async (_n, appel) => {
    base({ oid: null })
    const r = await appel()
    expect(r.status).toBe(404)
    expect(r.headers.get('Cache-Control')).toBe('no-store')
    expect(await r.json()).toEqual({ error: 'Contours en tuiles indisponibles', reason: 'contours-absents' })
    expect(mockQuery.mock.calls.some(([s]) => /FROM \S*contours_paliers/.test(String(s)))).toBe(false)
  })

  it.each([
    ['tuile', '42P01', () => tuile()],
    ['table', '42P01', () => table()],
    ['tuile', '42703', () => tuile()],
    ['table', '42703', () => table()],
  ])('%s : %s à la lecture (VM disparue depuis la version) ⇒ 404 contours-absents', async (_n, code, appel) => {
    base({ erreurVm: code })
    const r = await appel()
    expect(r.status).toBe(404)
    expect((await r.json()).reason).toBe('contours-absents')
    expect(r.headers.get('Cache-Control')).toBe('no-store')
  })
})

describe('AC6 : les refus', () => {
  it.each([
    ['-1', '0', '0'],
    ['5', '1.5', '0'],
    ['5', '32', '0'],
    ['5', '0', '32'],
    ['abc', '0', '0'],
    ['5', '0', '1;DROP'],
  ])('z=%s x=%s y=%s ⇒ 400 avant toute requête', async (z, x, y) => {
    base()
    const r = await tuile(undefined, [z, x, y])
    expect(r.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it.each([
    ['tuile', () => tuile('?type=pasuntype')],
    ['table', () => table('?type=pasuntype')],
  ])('%s : type inconnu ⇒ 400, la VM jamais lue', async (_n, appel) => {
    base()
    const r = await appel()
    expect(r.status).toBe(400)
    expect(mockQuery.mock.calls.some(([s]) => /contours_paliers/.test(String(s)))).toBe(false)
  })

  it.each([
    ['tuile', () => tuile()],
    ['table', () => table()],
  ])('%s : instance privée sans credential ⇒ 401, aucune requête', async (_n, appel) => {
    vi.stubEnv('AUTH_SECRET', 'secret-de-test-pour-la-barriere')
    etat.courant = { kind: 'activee', version: 1 }
    base()
    const r = await appel()
    expect(r.status).toBe(401)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('les deux routes déclarent gated / agregee', () => {
    expect(declarationDe(getTuile)).toEqual({ classe: 'gated', granularite: 'agregee' })
    expect(declarationDe(getTable)).toEqual({ classe: 'gated', granularite: 'agregee' })
  })
})
