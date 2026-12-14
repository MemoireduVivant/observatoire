// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-zones-vides-2-communes` (AC1, AC2, AC3) : les communes sans observation de
 * l'accueil.
 *
 * Avec `?accueil=1` et `zones_affichees = referentiel`, la tuile de contours et la liste servent
 * toutes les communes du référentiel ; la table des tuiles marque celles sans observation
 * (`sans_obs`, `territoires-tuiles.test.ts`). Sans réglage, sans `?accueil=1`, pour un autre type ou
 * faute des objets précalculés, le SQL d'avant la story, octet pour octet. Les trois routes GeoJSON
 * qui servaient ces contours sont retirées (story `backlog-contours-7-retrait`) : leurs cas sont
 * portés sur la tuile (D7-6), sauf ceux du format GeoJSON (propriétés des features).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: vi.fn(async () => false),
  getSeuilEmprisePrevisualise: vi.fn(async () => null),
  getPerimetrePrevisualise: async () => null,
}))

vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  const query = vi.fn()
  return { ...reel, default: { query }, queryWithTimeout: vi.fn((sql: unknown, params: unknown) => query(sql, params)) }
})

import pool from '@/lib/db'
import { CACHE_AGGREGATES, CACHE_PREVIEW_PRIVE, CACHE_TUILES } from '@/lib/cacheHeaders'
import { SQL_ETAT_EMPRISE, viderCachesSeuilEmprise } from '@/lib/seuilEmprise'
import { empreinteSeuilEmprise, resolveSeuilEmprise } from '@/lib/seuilEmpriseCore'
import { SQL_ETAT_ZONES_VIDES, viderCachesZonesAffichees } from '@/lib/zonesAfficheesServeur'
import { SQL_DERNIERE_BASCULE_SERVIE, SQL_ETAT_CONTOURS, composerVersion, viderCacheVersionTuiles } from '@/lib/tuilesContours'
import { GET as getTuileZxy } from '../territoires/tuiles/[z]/[x]/[y]/route'
import { GET as getStats } from '../territoires/stats/route'

const V = composerVersion(81234, '40')
const TUILE = Buffer.from([0x1a, 0x05, 0x0a, 0x03, 0x7a, 0x6f, 0x6e])
/** La route de la tuile `8/129/88`, appelée comme les autres routes (une requête, une réponse). */
const getTuile = (r: Request) => getTuileZxy(r, { params: Promise.resolve({ z: '8', x: '129', y: '88' }) })
const URL_TUILE = (type: string) => `http://localhost/api/territoires/tuiles/8/129/88/?type=${type}&v=${V}`

const mockQuery = vi.mocked(pool.query)

interface Base {
  mode?: 'observees' | 'referentiel' | null
  emprise?: { parts: boolean; publiee: boolean }
  vides?: { contours: boolean; contours_tous_types?: boolean; parts_hors_liens: boolean }
  seuil?: unknown
  lignes?: unknown[]
  /** Fait échouer la lecture de `zones_referentiel` par ce code SQL. */
  erreurReferentiel?: string
}

function base({
  mode = 'referentiel',
  emprise = { parts: false, publiee: false },
  vides = { contours: true, parts_hors_liens: false },
  seuil = null,
  lignes = [],
  erreurReferentiel,
}: Base = {}) {
  mockQuery.mockImplementation((async (sql: string, params?: unknown[]) => {
    if (sql === SQL_ETAT_EMPRISE) return { rows: [emprise] }
    if (sql === SQL_ETAT_ZONES_VIDES) return { rows: [vides] }
    if (sql === SQL_ETAT_CONTOURS) return { rows: [{ oid: 81234, journal: true }] }
    if (sql === SQL_DERNIERE_BASCULE_SERVIE) return { rows: [{ id: '40' }] }
    if (/ST_AsMVT/.test(sql)) return { rows: [{ tuile: TUILE }] }
    if (/admin_config/.test(sql)) {
      const valeur = params?.[0] === 'zones_affichees' ? (mode ? { mode } : null) : seuil
      return { rows: valeur === null ? [] : [{ value: valeur }] }
    }
    // Les homonymes du type (`lireHomonymes`) : aucun, le nom reste nu.
    if (/^SELECT code, dep_nom, dep_ambigu FROM/.test(sql)) return { rows: [] }
    if (erreurReferentiel &&/zones_referentiel zr\s+WHERE zr\.area_type|UNION ALL/.test(sql)) {
      throw Object.assign(new Error('absente'), { code: erreurReferentiel })
    }
    return { rows: lignes }
  }) as never)
}

/** Les requêtes de la route, hors lectures d'état (dont la version des tuiles), de clés et d'homonymes. */
const LECTURES_D_ETAT = new Set<unknown>([SQL_ETAT_EMPRISE, SQL_ETAT_ZONES_VIDES, SQL_ETAT_CONTOURS, SQL_DERNIERE_BASCULE_SERVIE])
const requetesRoute = () =>
  mockQuery.mock.calls
    .filter(([sql]) => !LECTURES_D_ETAT.has(sql) && !/admin_config/.test(String(sql))
      && !/^SELECT code, dep_nom, dep_ambigu FROM/.test(String(sql)))
    .map(([sql, params]) => ({ sql: String(sql), params }))

async function appeler(route: (r: Request) => Promise<Response>, url: string) {
  mockQuery.mockClear()
  viderCachesSeuilEmprise()
  viderCachesZonesAffichees()
  viderCacheVersionTuiles()
  const res = await route(new Request(url))
  return { res, requetes: requetesRoute(), entetes: Object.fromEntries(res.headers.entries()) }
}

const ROUTES: Array<[string, (r: Request) => Promise<Response>, string]> = [
  ['tuile de contours', getTuile as never, URL_TUILE('com')],
  ['liste', getStats as never, 'http://localhost/api/territoires/stats?type=com'],
]

beforeEach(() => {
  mockQuery.mockReset()
  viderCachesSeuilEmprise()
  viderCachesZonesAffichees()
})

describe('AC2 : en mode observees, SQL identique octet pour octet', () => {
  it.each(ROUTES)('%s', async (_nom, route, url) => {
    base({ mode: null })
    const avant = await appeler(route, url)
    const apres = await appeler(route, `${url}&accueil=1&zv=1`)
    expect(apres.res.status).toBe(200)
    expect(apres.requetes).toEqual(avant.requetes)
    expect(apres.requetes[0].sql).not.toMatch(/zones_referentiel zr\s+WHERE|sans_obs|zonage_part_hors_liens|UNION ALL/)
  })

  it.each(ROUTES)('%s : sans ?accueil=1, ni la clé ni l’état ne sont lus, même en referentiel', async (_nom, route, url) => {
    base({ mode: 'referentiel' })
    await appeler(route, url)
    expect(mockQuery.mock.calls.some(([sql]) => sql === SQL_ETAT_ZONES_VIDES)).toBe(false)
    expect(mockQuery.mock.calls.some(([, p]) => (p as unknown[] | undefined)?.[0] === 'zones_affichees')).toBe(false)
    expect(requetesRoute()[0].sql).not.toMatch(/sans_obs|UNION ALL/)
  })

  it('un autre type, table rejouée par la story 2 seule (contours des communes) : rien ne change', async () => {
    base({ mode: 'referentiel' })
    const avant = await appeler(getStats as never, 'http://localhost/api/territoires/stats?type=znieff')
    const apres = await appeler(getStats as never, 'http://localhost/api/territoires/stats?type=znieff&accueil=1&zv=1')
    expect(apres.requetes).toEqual(avant.requetes)
  })

  it('l’URL dit zv=1 mais le réglage dit observees : réponse hors du cache partagé', async () => {
    base({ mode: 'observees' })
    const { entetes } = await appeler(getStats as never, 'http://localhost/api/territoires/stats?type=com&accueil=1&zv=1')
    expect(entetes['cache-control']).toBe(CACHE_PREVIEW_PRIVE['Cache-Control'])
  })
})

describe('AC1 : sans les objets précalculés, le statu quo', () => {
  it.each(ROUTES)('%s : zones_referentiel sans ses contours (script non rejoué)', async (_nom, route, url) => {
    base({ mode: null })
    const avant = await appeler(route, url)
    base({ mode: 'referentiel', vides: { contours: false, parts_hors_liens: true } })
    const apres = await appeler(route, `${url}&accueil=1&zv=1`)
    expect(apres.res.status).toBe(200)
    expect(apres.requetes).toEqual(avant.requetes)
  })

  it.each(ROUTES)('%s : emprise publiée, couche construite sans la part des zones hors liens', async (_nom, route, url) => {
    const se = empreinteSeuilEmprise(resolveSeuilEmprise(null))
    base({ mode: null, emprise: { parts: true, publiee: true } })
    const avant = await appeler(route, `${url}&accueil=1&se=${se}`)
    base({ mode: 'referentiel', emprise: { parts: true, publiee: true }, vides: { contours: true, parts_hors_liens: false } })
    const apres = await appeler(route, `${url}&accueil=1&se=${se}&zv=1`)
    expect(apres.requetes).toEqual(avant.requetes)
    expect(apres.requetes[0].sql).not.toMatch(/zonage_part_hors_liens/)
  })

  it('emprise publiée sans ses parts : le statu quo (rien ne bornerait les zones vides)', async () => {
    base({ mode: 'referentiel', emprise: { parts: false, publiee: true }, vides: { contours: true, parts_hors_liens: true } })
    const { requetes } = await appeler(getStats as never, 'http://localhost/api/territoires/stats?type=com&accueil=1&zv=1')
    expect(requetes[0].sql).not.toMatch(/UNION ALL/)
  })

  it('la liste : zones_referentiel disparue entre l’état et la lecture ⇒ la liste d’avant, hors cache partagé', async () => {
    base({ mode: 'referentiel', erreurReferentiel: '42703' })
    const { res, requetes, entetes } = await appeler(getStats as never, 'http://localhost/api/territoires/stats?type=com&accueil=1&zv=1')
    expect(res.status).toBe(200)
    expect(requetes.at(-1)!.sql).not.toMatch(/UNION ALL/)
    expect(entetes['cache-control']).toBe(CACHE_PREVIEW_PRIVE['Cache-Control'])
  })

  it('la tuile des communes ne lit pas zones_referentiel : sa disparition ne la touche pas', async () => {
    base({ mode: 'referentiel', erreurReferentiel: '42P01' })
    const { res, requetes } = await appeler(getTuile as never, `${URL_TUILE('com')}&accueil=1&zv=1`)
    expect(res.status).toBe(200)
    expect(requetes.at(-1)!.sql).not.toMatch(/zones_referentiel/)
  })
})

describe('AC2 : en mode referentiel, toutes les communes', () => {
  it('la tuile : toutes les communes, la présence quitte le WHERE, dans le cache partagé', async () => {
    base()
    const { res, requetes, entetes } = await appeler(getTuile as never, `${URL_TUILE('com')}&accueil=1&zv=1`)
    expect(res.status).toBe(200)
    expect(requetes).toHaveLength(1)
    expect(requetes[0].sql).toMatch(/AND TRUE\s/)
    expect(requetes[0].sql).not.toMatch(/EXISTS \(SELECT 1 FROM web\.observatoire_commune/)
    expect(requetes[0].params).toEqual(['COM', 8, 129, 88])
    // L'URL porte zv=1 et le réglage le confirme : la réponse va au cache partagé.
    expect(entetes['cache-control']).toBe(CACHE_TUILES['Cache-Control'])
  })

  it('l’URL sans zv=1 alors que le réglage dit referentiel : hors du cache partagé', async () => {
    base()
    const { entetes } = await appeler(getTuile as never, `${URL_TUILE('com')}&accueil=1`)
    expect(entetes['cache-control']).toBe(CACHE_PREVIEW_PRIVE['Cache-Control'])
  })
})

describe('AC3 : la liste reçoit les communes vides à 0, et elle seule', () => {
  it('UNION ALL des communes absentes de la vue des stats, à nb_obs = 0 et nb_esp = 0, tri par nom puis code', async () => {
    base({
      lignes: [
        { code: '80001', nom: 'Abbeville', nb_obs: 1200, nb_esp: 350 },
        { code: '62879', nom: 'Warluzel', nb_obs: 0, nb_esp: 0, nom_ambigu: false },
      ],
    })
    const { res, requetes } = await appeler(getStats as never, 'http://localhost/api/territoires/stats?type=com&accueil=1&zv=1')
    expect(requetes).toHaveLength(1)
    const { sql, params } = requetes[0]
    expect(sql).toMatch(/UNION ALL SELECT zr\.code, zr\.nom, 0, 0, zr\.dep_nom, zr\.nom_ambigu, zr\.dep_ambigu FROM web\.zones_referentiel zr WHERE zr\.area_type = \$2/)
    expect(sql).toMatch(/AND NOT EXISTS \(SELECT 1 FROM web\.territoire_stats_summary sv WHERE sv\.area_type = \$1 AND sv\.code = zr\.code\)/)
    expect(sql).toMatch(/ORDER BY 2, 1$/)
    expect(params).toEqual(['com', 'COM'])
    expect(await res.json()).toEqual([
      { code: '80001', nom: 'Abbeville', nb_obs: 1200, nb_esp: 350 },
      { code: '62879', nom: 'Warluzel', nb_obs: 0, nb_esp: 0 },
    ])
  })

  it('les autres lecteurs (sans ?accueil=1) ne reçoivent aucune ligne ajoutée', async () => {
    base()
    const { requetes } = await appeler(getStats as never, 'http://localhost/api/territoires/stats?type=com')
    expect(requetes[0].sql).not.toMatch(/UNION ALL|, 0, 0,/)
  })

  it('avec une emprise : le filtre des zones vides, aux mêmes $N dans les deux branches', async () => {
    const seuil = { seuil_pct: 1, toujours: [], jamais: [] }
    const se = empreinteSeuilEmprise(resolveSeuilEmprise(seuil))
    base({ emprise: { parts: true, publiee: true }, vides: { contours: true, parts_hors_liens: true }, seuil })
    const { requetes } = await appeler(getStats as never, `http://localhost/api/territoires/stats?type=com&accueil=1&se=${se}&zv=1`)
    const { sql, params } = requetes[0]
    // Branche observée : la règle d'avant (sans ligne, montrée) ; branche vide : la part hors liens.
    expect(sql.match(/diffusion\.zonage_part_hors_liens zh WHERE zh\.code_source = \$5/g)).toHaveLength(1)
    expect(sql).toMatch(/ze\.code = s\.code/)
    expect(sql).toMatch(/zh\.code = zr\.code/)
    expect(params).toEqual(['com', 'COM', [], [], 'COM', 1])
  })
})

// ── Story `backlog-zones-vides-3-autres-types` ─────────────────────────────────────────────────

/** Les six autres types historiques : code `ref_geo`, VM et discriminant. */
const AUTRES_TYPES: Array<{ type: string; code: string; vmZone: string; discriminant?: string }> = [
  { type: 'znieff', code: 'ZNIEFF1', vmZone: 'observatoire_znieff' },
  { type: 'ens', code: 'ENS', vmZone: 'observatoire_ens' },
  { type: 'pnr', code: 'PNR', vmZone: 'observatoire_protection', discriminant: 'PNR' },
  { type: 'rnn', code: 'RNN', vmZone: 'observatoire_protection', discriminant: 'RNN' },
  { type: 'epci', code: 'EPCI', vmZone: 'observatoire_epci' },
  { type: 'mailles', code: 'M10', vmZone: 'observatoire_mailles' },
]

const PRETS = { contours: true, contours_tous_types: true, parts_hors_liens: false }

const routesDuType = (type: string): Array<[string, (r: Request) => Promise<Response>, string]> => [
  ['tuile de contours', getTuile as never, URL_TUILE(type)],
  ['liste', getStats as never, `http://localhost/api/territoires/stats?type=${type}`],
]

describe('AC1 : les autres types, en mode observees, SQL identique octet pour octet', () => {
  it.each(AUTRES_TYPES.flatMap(({ type }) => routesDuType(type).map(([nom, route, url]) => [`${type}, ${nom}`, route, url] as const)))(
    '%s',
    async (_nom, route, url) => {
      base({ mode: null, vides: PRETS })
      const avant = await appeler(route, url)
      const apres = await appeler(route, `${url}&accueil=1&zv=1`)
      expect(apres.res.status).toBe(200)
      expect(apres.requetes).toEqual(avant.requetes)
      expect(apres.requetes[0].sql).not.toMatch(/sans_obs|UNION ALL|touche_commune/)
    },
  )
})

describe('AC1 : préparation par type', () => {
  it('table rejouée par la story 2 seule : les communes servent leurs zones vides, une ZNIEFF non', async () => {
    base({ vides: { contours: true, contours_tous_types: false, parts_hors_liens: false } })
    const com = await appeler(getStats as never, 'http://localhost/api/territoires/stats?type=com&accueil=1&zv=1')
    expect(com.requetes[0].sql).toMatch(/UNION ALL/)
    const znieff = await appeler(getStats as never, 'http://localhost/api/territoires/stats?type=znieff&accueil=1&zv=1')
    expect(znieff.requetes[0].sql).not.toMatch(/UNION ALL/)
    // L'URL dit zv=1, la route sert le statu quo : hors du cache partagé.
    expect(znieff.entetes['cache-control']).toBe(CACHE_PREVIEW_PRIVE['Cache-Control'])
  })
})

describe('AC1 : en mode referentiel, une fixture par type', () => {
  it.each(AUTRES_TYPES)('$type : la liste ajoute les zones du référentiel absentes de la vue, par le code ref_geo', async ({ type, code }) => {
    base({ vides: PRETS, lignes: [{ code: 'Z1', nom: 'Zone vide', nb_obs: 0, nb_esp: 0, nom_ambigu: false }] })
    const { res, requetes } = await appeler(getStats as never, `http://localhost/api/territoires/stats?type=${type}&accueil=1&zv=1`)
    expect(requetes).toHaveLength(1)
    const { sql, params } = requetes[0]
    expect(sql).toMatch(/UNION ALL SELECT zr\.code, zr\.nom, 0, 0, .* FROM web\.zones_referentiel zr WHERE zr\.area_type = \$2/)
    expect(sql).toMatch(/NOT EXISTS \(SELECT 1 FROM web\.territoire_stats_summary sv WHERE sv\.area_type = \$1 AND sv\.code = zr\.code\)/)
    expect(params).toEqual([type, code])
    expect(await res.json()).toEqual([{ code: 'Z1', nom: 'Zone vide', nb_obs: 0, nb_esp: 0 }])
  })

  it.each(AUTRES_TYPES)('$type : la tuile sert toutes les zones du type, dans le cache partagé', async ({ type, code }) => {
    base({ vides: PRETS })
    const { res, requetes, entetes } = await appeler(getTuile as never, `${URL_TUILE(type)}&accueil=1&zv=1`)
    expect(res.status).toBe(200)
    expect(requetes).toHaveLength(1)
    expect(requetes[0].sql).toMatch(/AND TRUE[\s]/)
    // La présence ne reste que dans la règle des mailles ; ailleurs, ni elle ni son discriminant.
    expect(requetes[0].params).toEqual([code, 8, 129, 88])
    expect(entetes['cache-control']).toBe(CACHE_TUILES['Cache-Control'])
  })

  it('PNR et RNN, une même VM : chacun lit les zones de son type ref_geo', async () => {
    base({ vides: PRETS })
    const pnr = await appeler(getTuile as never, `${URL_TUILE('pnr')}&accueil=1&zv=1`)
    const rnn = await appeler(getTuile as never, `${URL_TUILE('rnn')}&accueil=1&zv=1`)
    expect(pnr.requetes[0].params?.[0]).toBe('PNR')
    expect(rnn.requetes[0].params?.[0]).toBe('RNN')
  })
})

describe('AC2, AC3 : une maille vide n’est servie que si elle touche une commune', () => {
  it('la tuile : la maille observée reste, la vide demande touche_commune, par le code ref_geo du type', async () => {
    base({ vides: PRETS })
    const { requetes } = await appeler(getTuile as never, `${URL_TUILE('mailles')}&accueil=1&zv=1`)
    expect(requetes[0].sql).toMatch(
      /AND TRUE AND \(EXISTS \(SELECT 1 FROM web\.observatoire_mailles z WHERE z\.code_zone = c\.area_code\) OR EXISTS \(SELECT 1 FROM web\.zones_referentiel zm WHERE zm\.area_type = \$1 AND zm\.code = c\.area_code AND zm\.touche_commune\)\)/,
    )
    expect(requetes[0].params?.[0]).toBe('M10')
  })

  it('la liste : la branche des vides demande touche_commune', async () => {
    base({ vides: PRETS })
    const { requetes } = await appeler(getStats as never, 'http://localhost/api/territoires/stats?type=mailles&accueil=1&zv=1')
    expect(requetes[0].sql).toMatch(/sv\.code = zr\.code\) AND zr\.touche_commune IS TRUE ORDER BY 2, 1$/)
  })

  it.each(AUTRES_TYPES.filter(({ type }) => type !== 'mailles'))('$type : aucune condition de commune', async ({ type }) => {
    base({ vides: PRETS })
    for (const [, route, url] of routesDuType(type)) {
      const { requetes } = await appeler(route, `${url}&accueil=1&zv=1`)
      expect(requetes[0].sql).not.toMatch(/touche_commune/)
    }
  })
})
