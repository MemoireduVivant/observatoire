// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-territoires-6` (AC3 c, AC5, AC6) : les zones que l'accueil montre.
 *
 * Deux routes lisent `?accueil=1` : la tuile de contours et la liste (les trois routes GeoJSON qui
 * le lisaient aussi sont retirées par la story `backlog-contours-7-retrait`, leurs cas portés sur la
 * tuile, D7-6). Sans le paramètre, ou sans emprise publiée, elles émettent le SQL d'avant la story
 * (même texte, mêmes paramètres, même régime de cache). Avec une emprise, elles cachent ce que le
 * réglage cache, et deux réglages ne partagent jamais une entrée de cache.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

const apercu = { valeur: null as unknown, enPreview: false }
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: vi.fn(async () => apercu.enPreview),
  getSeuilEmprisePrevisualise: vi.fn(async () => apercu.valeur),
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
import { SQL_DERNIERE_BASCULE_SERVIE, SQL_ETAT_CONTOURS, composerVersion, viderCacheVersionTuiles } from '@/lib/tuilesContours'
import { GET as getTuileZxy } from '../territoires/tuiles/[z]/[x]/[y]/route'
import { GET as getStats } from '../territoires/stats/route'
import { GET as getSynthese } from '../territoires/synthese/route'

const mockQuery = vi.mocked(pool.query)

const STOCKE = { seuil_pct: 10, toujours: [{ type: 'com', code: '80001' }], jamais: [{ type: 'com', code: '80002' }] }
const SE = empreinteSeuilEmprise(resolveSeuilEmprise(STOCKE))
const V = composerVersion(81234, '40')
const TUILE = Buffer.from([0x1a, 0x05, 0x0a, 0x03, 0x7a, 0x6f, 0x6e])

/** La route de la tuile `8/129/88`, appelée comme les autres routes (une requête, une réponse). */
const getTuile = (r: Request) => getTuileZxy(r, { params: Promise.resolve({ z: '8', x: '129', y: '88' }) })
const URL_TUILE = (type: string) => `http://localhost/api/territoires/tuiles/8/129/88/?type=${type}&v=${V}`

/** Le pool : l'état de l'emprise, la valeur de la clé, et des lignes vides pour le reste. */
function base(etat: { parts: boolean; publiee: boolean }, valeur: unknown = STOCKE) {
  mockQuery.mockImplementation((async (sql: string) => {
    if (sql === SQL_ETAT_EMPRISE) return { rows: [etat] }
    if (sql === SQL_ETAT_CONTOURS) return { rows: [{ oid: 81234, journal: true }] }
    if (sql === SQL_DERNIERE_BASCULE_SERVIE) return { rows: [{ id: '40' }] }
    if (/ST_AsMVT/.test(sql)) return { rows: [{ tuile: TUILE }] }
    if (/admin_config/.test(sql)) return { rows: valeur === null ? [] : [{ value: valeur }] }
    return { rows: [] }
  }) as never)
}

/**
 * Les requêtes de la route, hors lecture de l'état, de la clé, de la version des tuiles et des
 * homonymes (les faits du libellé, story backlog-communes-homonymes-departement).
 */
const LECTURES_D_ETAT = new Set<unknown>([SQL_ETAT_EMPRISE, SQL_ETAT_CONTOURS, SQL_DERNIERE_BASCULE_SERVIE])
const requetesRoute = () =>
  mockQuery.mock.calls
    .filter(([sql]) => !LECTURES_D_ETAT.has(sql) && !/admin_config/.test(String(sql)) && !/^SELECT code, dep_nom, dep_ambigu FROM/.test(String(sql)))
    .map(([sql, params]) => ({ sql: String(sql), params }))

const ROUTES: Array<[string, (r: Request) => Promise<Response>, string]> = [
  ['tuile des communes', getTuile as never, URL_TUILE('com')],
  ['tuile d’un autre type', getTuile as never, URL_TUILE('znieff')],
  ['liste', getStats as never, 'http://localhost/api/territoires/stats?type=com'],
]

beforeEach(() => {
  apercu.valeur = null
  apercu.enPreview = false
  mockQuery.mockReset()
  viderCachesSeuilEmprise()
  viderCacheVersionTuiles()
})

async function appeler(route: (r: Request) => Promise<Response>, url: string) {
  mockQuery.mockClear()
  viderCachesSeuilEmprise()
  const res = await route(new Request(url))
  return { res, requetes: requetesRoute(), entetes: Object.fromEntries(res.headers.entries()) }
}

describe('AC3 c : sans ?accueil=1, ou sans emprise publiée, rien ne change', () => {
  it.each(ROUTES)('%s', async (_nom, route, url) => {
    base({ parts: true, publiee: true })
    const avant = await appeler(route, url)
    expect(avant.res.status).toBe(200)
    expect(avant.requetes).toHaveLength(1)
    expect(avant.requetes[0].sql).not.toMatch(/zonage_zone|part_emprise/)
    // Sans le paramètre, ni l'état de l'emprise ni la clé ne sont lus.
    expect(mockQuery.mock.calls.some(([sql]) => sql === SQL_ETAT_EMPRISE)).toBe(false)

    // `?accueil=1` sur une base sans emprise publiée : même SQL, mêmes paramètres, même cache.
    base({ parts: true, publiee: false })
    const sansEmprise = await appeler(route, `${url}&accueil=1&se=${SE}`)
    expect(sansEmprise.requetes).toEqual(avant.requetes)
    expect(sansEmprise.entetes['cache-control']).toBe(avant.entetes['cache-control'])

    // Emprise publiée mais couche construite avant la story (pas de colonne) : idem.
    base({ parts: false, publiee: true })
    const sansParts = await appeler(route, `${url}&accueil=1&se=${SE}`)
    expect(sansParts.requetes).toEqual(avant.requetes)
  })
})

describe('AC5 : avec ?accueil=1 et une emprise publiée, le réglage cache des zones', () => {
  it.each(ROUTES)('%s', async (_nom, route, url) => {
    base({ parts: true, publiee: true })
    const { res, requetes } = await appeler(route, `${url}&accueil=1&se=${SE}`)
    expect(res.status).toBe(200)
    expect(requetes).toHaveLength(1)
    const { sql, params } = requetes[0]
    expect(sql).toMatch(/FROM diffusion\.zonage_zone ze WHERE ze\.code_source = \$\d+ AND ze\.code = (c\.area_code|s\.code)/)
    expect(sql).toMatch(/ze\.part_emprise \* 100 >= \$\d+::int/)
    const attendus = url.includes('znieff') ? [[], [], 'ZNIEFF1', 10] : [['80002'], ['80001'], 'COM', 10]
    expect((params as unknown[]).slice(-4)).toEqual(attendus)
  })

  it('la liste qualifie le code de la zone (un code nu désignerait la zone publiée)', async () => {
    base({ parts: true, publiee: true })
    const { requetes } = await appeler(getStats as never, `http://localhost/api/territoires/stats?type=com&accueil=1&se=${SE}`)
    // `$2` est le code `ref_geo` du type (jointure des faits du libellé) : l'emprise commence à `$3`.
    expect(requetes[0].sql).toMatch(/FROM web\.territoire_stats_summary s LEFT JOIN web\.zones_referentiel zr .* WHERE s\.area_type = \$1 AND NOT \(s\.code = ANY\(\$3::text\[\]\)\)/)
    expect(requetes[0].sql).not.toMatch(/ze\.code = code\b/)
  })

  it('une zone cachée garde sa page : la synthèse ne lit ni l’emprise ni le réglage', async () => {
    base({ parts: true, publiee: true })
    await appeler(getSynthese as never, `http://localhost/api/territoires/synthese?type=com&code=80002&accueil=1&se=${SE}`)
    expect(mockQuery.mock.calls.some(([sql]) => sql === SQL_ETAT_EMPRISE || /zonage_zone/.test(String(sql)))).toBe(false)
  })
})

describe('AC6 : deux réglages ne partagent jamais une entrée de cache (D6-7)', () => {
  it('les paramètres de l’accueil sont dans la clé du CDN', () => {
    expect(CACHE_TUILES['netlify-vary']).toMatch(/\baccueil\b.*\bse\b/)
    expect(CACHE_AGGREGATES['netlify-vary']).toMatch(/\baccueil\b.*\bse\b/)
  })

  it.each([
    ['contours', getTuile as never, URL_TUILE('com'), CACHE_TUILES],
    ['liste', getStats as never, 'http://localhost/api/territoires/stats?type=com', CACHE_AGGREGATES],
  ] as const)('%s : empreinte égale ⇒ cache partagé ; en retard ⇒ hors du cache ; aperçu ⇒ hors du cache', async (_n, route, url, constante) => {
    base({ parts: true, publiee: true })
    const egale = await appeler(route, `${url}&accueil=1&se=${SE}`)
    expect(egale.entetes['cache-control']).toBe(constante['Cache-Control'])

    const enRetard = await appeler(route, `${url}&accueil=1&se=autre`)
    expect(enRetard.entetes['cache-control']).toBe(CACHE_PREVIEW_PRIVE['Cache-Control'])
    // Le filtre appliqué est celui de la base, jamais celui que l'URL prétend.
    expect((enRetard.requetes[0].params as unknown[]).slice(-1)).toEqual([10])

    apercu.valeur = { seuil_pct: 60, toujours: [], jamais: [] }
    apercu.enPreview = true
    const sousApercu = await appeler(route, `${url}&accueil=1&se=${empreinteSeuilEmprise(resolveSeuilEmprise(apercu.valeur))}`)
    expect(sousApercu.entetes['cache-control']).toBe(CACHE_PREVIEW_PRIVE['Cache-Control'])
    expect((sousApercu.requetes[0].params as unknown[]).slice(-1)).toEqual([60])
  })
})
