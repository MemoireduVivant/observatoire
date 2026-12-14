// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC2 de backlog-acces-instance-privee-1 : sur `/api/especes/[cd_ref]/points` (granularité
 * `fine`, la route de la preuve terrain du 2026-10-06), le verdict tombe AVANT la donnée.
 * Complète D6 (cache privé derrière la barrière) et D7 (statu quo barrière désactivée).
 * INV-011 (énoncé canonique: docs/invariants/README.md) — ancre-test.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import type { EtatBarriere } from '@/lib/siteAccessCore'

const etat = vi.hoisted(() => ({ courant: { kind: 'desactivee' } as EtatBarriere }))
vi.mock('@/lib/siteAccessEtat', () => ({
  lireEtatSiteAccess: async () => etat.courant,
  invalidateSiteAccessCache: () => {},
}))

vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))
// `importOriginal` : `territoires/points` lit aussi `queryWithTimeout` et les constantes de `db`
// (story `backlog-sensibilite-5a`) ; ses lectures passent par le même `query` doublé.
const doublureDb = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('@/lib/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/db')>()),
  default: doublureDb,
  queryWithTimeout: (sql: string, params: unknown[]) => doublureDb.query(sql, params),
}))
vi.mock('@/lib/perimetreRegnes', () => ({
  getPerimetreRegnes: async () => ({ regnes: [] }),
  sqlFiltreRegne: () => ({ clause: '', params: [] }),
  sqlPerimetreRegne: () => ({ joins: '', clause: '', params: [] }),
}))

import pool from '@/lib/db'
import { GET } from '../especes/[cd_ref]/points/route'
import { declarationDe, identiteInstance } from '@/lib/siteAccess'
import { signerCookieAcces } from '@/lib/siteAccessCore'

const mockQuery = vi.mocked(pool.query)
const BADGE = 'z'.repeat(40)
const ctx = { params: Promise.resolve({ cd_ref: '60295' }) }
const lignes = { rows: [{ id_synthese: 1, lon: 2.5, lat: 49.8, an: 2020, mois: 5, jour: '2020-05-17' }] }

function requete(entetes: Record<string, string> = {}) {
  return new Request('http://localhost/api/especes/60295/points/', { headers: entetes })
}

beforeEach(() => {
  mockQuery.mockReset()
  vi.stubEnv('AUTH_SECRET', 'secret-de-test-pour-la-barriere')
  vi.stubEnv('SITE_ACCESS_SERVICE_TOKEN', BADGE)
})
afterEach(() => {
  vi.unstubAllEnvs()
  etat.courant = { kind: 'desactivee' }
})

const ENTETES_CACHE_PARTAGE = ['CDN-Cache-Control', 'Cloudflare-CDN-Cache-Control', 'Netlify-CDN-Cache-Control']

describe('AC2 — verdict avant la donnée', () => {
  it('barrière activée, sans credential : 401 et AUCUNE requête jouée', async () => {
    etat.courant = { kind: 'activee', version: 1 }
    mockQuery.mockResolvedValue(lignes as never)
    const r = await GET(requete(), ctx)
    expect(r.status).toBe(401)
    expect(await r.json()).toEqual({ error: 'site_access_required' })
    expect(r.headers.get('Cache-Control')).toBe('no-store')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('état illisible : 401 et aucune requête (D4)', async () => {
    etat.courant = { kind: 'illisible' }
    const r = await GET(requete({ authorization: `Bearer ${BADGE}` }), ctx)
    expect(r.status).toBe(401)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('cookie valide : 200, cache privé, ni public ni s-maxage (D6)', async () => {
    etat.courant = { kind: 'activee', version: 1 }
    mockQuery.mockResolvedValue(lignes as never)
    const cookie = await signerCookieAcces({
      secret: 'secret-de-test-pour-la-barriere',
      instance: identiteInstance(),
      version: 1,
      maintenant: Date.now(),
    })
    const r = await GET(requete({ cookie: `obs_access=${cookie}` }), ctx)
    expect(r.status).toBe(200)
    const cc = r.headers.get('Cache-Control') ?? ''
    expect(cc).toMatch(/^private/)
    expect(cc).not.toMatch(/public|s-maxage/)
    expect(r.headers.get('Vary')).toMatch(/Cookie/)
    expect(r.headers.get('Vary')).toMatch(/Authorization/)
    for (const nom of ENTETES_CACHE_PARTAGE) expect(r.headers.get(nom), nom).toBe('no-store')
    expect(mockQuery).toHaveBeenCalled()
  })

  it('badge de service : 200, cache privé', async () => {
    etat.courant = { kind: 'activee', version: 7 }
    mockQuery.mockResolvedValue(lignes as never)
    const r = await GET(requete({ authorization: `Bearer ${BADGE}` }), ctx)
    expect(r.status).toBe(200)
    expect(r.headers.get('Cache-Control')).not.toMatch(/public|s-maxage/)
  })

  it('cookie d’une ancienne version : 401 site_access_stale, aucune requête', async () => {
    etat.courant = { kind: 'activee', version: 2 }
    const cookie = await signerCookieAcces({
      secret: 'secret-de-test-pour-la-barriere',
      instance: identiteInstance(),
      version: 1,
      maintenant: Date.now(),
    })
    const r = await GET(requete({ cookie: `obs_access=${cookie}` }), ctx)
    expect(r.status).toBe(401)
    expect(await r.json()).toEqual({ error: 'site_access_stale' })
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('D7 / AC9 — barrière désactivée : statu quo à l’octet près', () => {
  it('les en-têtes sont ceux du handler, sans Vary ajouté', async () => {
    mockQuery.mockResolvedValue(lignes as never)
    const r = await GET(requete(), ctx)
    expect(r.status).toBe(200)
    expect(Object.fromEntries(r.headers.entries())).toMatchInlineSnapshot(`
      {
        "cache-control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
        "content-type": "application/json",
        "netlify-vary": "query=mois|annee_min|annee_max|annees|lieu|type_lieu|liste_rouge|statut_regl|taxo|taxo_col|groupe|cd_refs|sse",
      }
    `)
  })
})

describe('D13 — la granularité se lit sur le handler', () => {
  it('points est déclarée fine', () => {
    expect(declarationDe(GET)).toEqual({ classe: 'gated', granularite: 'fine' })
  })
})

// ─── Story `backlog-sensibilite-5a` (AC7) : les quatre routes migrées vers la couche ─────────

describe('AC7 (5a) — les quatre lecteurs fins, derrière la barrière : cache privé, jamais partagé', async () => {
  const { GET: observations } = await import('../especes/[cd_ref]/observations/route')
  const { GET: pointsTaxon } = await import('../taxons/[rang]/[cd_ref]/points/route')
  const { GET: pointsTerritoire } = await import('../territoires/points/route')
  const routes: [string, (r: Request) => Promise<Response>, string][] = [
    ['especes/points', (r) => GET(r, ctx), 'http://localhost/api/especes/60295/points/'],
    ['especes/observations', (r) => observations(r, ctx), 'http://localhost/api/especes/60295/observations/'],
    ['taxons/points', (r) => pointsTaxon(r, { params: Promise.resolve({ rang: 'famille', cd_ref: '60295' }) }), 'http://localhost/api/taxons/famille/60295/points/'],
    ['territoires/points', (r) => pointsTerritoire(r), 'http://localhost/api/territoires/points?type=com&code=80021'],
  ]

  it.each(routes)('%s : badge accordé, Cache-Control private sans s-maxage, Vary Cookie et Authorization', async (_nom, appeler, url) => {
    etat.courant = { kind: 'activee', version: 3 }
    mockQuery.mockResolvedValue({ rows: [] } as never)
    const r = await appeler(new Request(url, { headers: { authorization: `Bearer ${BADGE}` } }))
    expect(r.status).toBe(200)
    const cc = r.headers.get('Cache-Control') ?? ''
    expect(cc).toMatch(/^private/)
    expect(cc).not.toMatch(/public|s-maxage/)
    expect(r.headers.get('Vary')).toMatch(/Cookie/)
    expect(r.headers.get('Vary')).toMatch(/Authorization/)
    for (const nom of ENTETES_CACHE_PARTAGE) expect(r.headers.get(nom), nom).toBe('no-store')
  })

  it.each(routes)('%s : barrière activée sans credential, 401 et aucune lecture', async (_nom, appeler, url) => {
    etat.courant = { kind: 'activee', version: 3 }
    const r = await appeler(new Request(url))
    expect(r.status).toBe(401)
    for (const nom of ENTETES_CACHE_PARTAGE) expect(r.headers.get(nom), nom).toBe('no-store')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it.each(routes)('%s : barrière désactivée, aucun Vary d’accès ajouté (D7)', async (_nom, appeler, url) => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    const r = await appeler(new Request(url))
    expect(r.status).toBe(200)
    expect(r.headers.get('Vary') ?? '').not.toMatch(/Authorization/)
    expect(r.headers.get('Cache-Control') ?? '').toMatch(/public/)
    for (const nom of ENTETES_CACHE_PARTAGE) expect(r.headers.get(nom), nom).toBeNull()
  })

  it.each(routes)('%s : déclarée fine (registre de la barrière, relu par la couche)', (_nom, appeler) => {
    void appeler
    const handlers = { 'especes/points': GET, 'especes/observations': observations, 'taxons/points': pointsTaxon, 'territoires/points': pointsTerritoire }
    expect(declarationDe(handlers[_nom as keyof typeof handlers])).toEqual({ classe: 'gated', granularite: 'fine' })
  })
})
