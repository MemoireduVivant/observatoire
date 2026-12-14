// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC1 de backlog-acces-instance-privee-1 : table de vérité du noyau de la barrière.
 * INV-011 (énoncé canonique: docs/invariants/README.md) — ancre-test.
 */
import { describe, it, expect } from 'vitest'
import {
  badgeServiceValide,
  cacheControlPrive,
  deciderAcces,
  lireCookieAcces,
  rendrePrive,
  reponseRefusAcces,
  signerCookieAcces,
  varyAvecAcces,
  verifierCookieAcces,
  type ContexteBarriere,
  type EtatBarriere,
} from '@/lib/siteAccessCore'

const SECRET = 'secret-de-test-assez-long-pour-hmac'
const INSTANCE = 'db.exemple:5432/geonature/web'
const BADGE = 'b'.repeat(48)
const MAINTENANT = Date.UTC(2026, 9, 6, 12, 0, 0)

const ctx: ContexteBarriere = { secret: SECRET, instance: INSTANCE, serviceToken: BADGE, maintenant: MAINTENANT }
const ACTIVEE: EtatBarriere = { kind: 'activee', version: 3 }

async function cookie(p: Partial<{ version: number; instance: string; secret: string; maintenant: number; dureeS: number }> = {}) {
  return signerCookieAcces({
    secret: p.secret ?? SECRET,
    instance: p.instance ?? INSTANCE,
    version: p.version ?? 3,
    maintenant: p.maintenant ?? MAINTENANT,
    dureeS: p.dureeS,
  })
}

function decider(etat: EtatBarriere, cookieVal: string | null, authorization: string | null = null, contexte = ctx) {
  return deciderAcces({ classe: 'gated', surface: 'api', etat, credentials: { cookie: cookieVal, authorization }, contexte })
}

const ENTETES_CACHE_PARTAGE = ['CDN-Cache-Control', 'Cloudflare-CDN-Cache-Control', 'Netlify-CDN-Cache-Control']

describe('AC1 — table de vérité (classe gated, surface api)', () => {
  it('désactivée, aucun credential : autorisé, en-têtes inchangés', async () => {
    expect(await decider({ kind: 'desactivee' }, null)).toEqual({ kind: 'autorise', cachePrive: false })
  })

  it('activée, aucun credential : 401 site_access_required', async () => {
    expect(await decider(ACTIVEE, null)).toEqual({ kind: 'refuse', code: 'site_access_required' })
  })

  it('activée, cookie invalide : 401', async () => {
    expect(await decider(ACTIVEE, 'nimporte-quoi')).toEqual({ kind: 'refuse', code: 'site_access_required' })
    // Ancien format (64 hex nus, `obs:access:v{version}`) : invalidé une fois, accepté (D9).
    expect(await decider(ACTIVEE, 'a'.repeat(64))).toEqual({ kind: 'refuse', code: 'site_access_required' })
    // Signature altérée d'un cookie par ailleurs bien formé.
    const bon = await cookie()
    const altere = bon.slice(0, -2) + (bon.endsWith('AA') ? 'BB' : 'AA')
    expect(await decider(ACTIVEE, altere)).toEqual({ kind: 'refuse', code: 'site_access_required' })
  })

  it("activée, cookie d'une ancienne version : 401 site_access_stale", async () => {
    expect(await decider(ACTIVEE, await cookie({ version: 2 }))).toEqual({ kind: 'refuse', code: 'site_access_stale' })
  })

  it("activée, cookie d'une autre instance : 401", async () => {
    expect(await decider(ACTIVEE, await cookie({ instance: 'autre:5432/geonature/web' }))).toEqual({
      kind: 'refuse',
      code: 'site_access_required',
    })
  })

  it('activée, cookie signé avec un autre secret : 401', async () => {
    expect(await decider(ACTIVEE, await cookie({ secret: 'un-autre-secret' }))).toEqual({
      kind: 'refuse',
      code: 'site_access_required',
    })
  })

  it('activée, cookie expiré : 401', async () => {
    const vieux = await cookie({ maintenant: MAINTENANT - 31 * 86400_000 })
    expect(await decider(ACTIVEE, vieux)).toEqual({ kind: 'refuse', code: 'site_access_required' })
  })

  it("activée, cookie forgé d'une version future sans signature : invalide, pas stale", async () => {
    const forge = `v2.2.${Math.floor(MAINTENANT / 1000) + 3600}.${'A'.repeat(43)}`
    expect(await decider(ACTIVEE, forge)).toEqual({ kind: 'refuse', code: 'site_access_required' })
  })

  it('activée, cookie valide : autorisé, cache privé', async () => {
    expect(await decider(ACTIVEE, await cookie())).toEqual({ kind: 'autorise', cachePrive: true })
  })

  it('activée, badge de service valide : autorisé, cache privé', async () => {
    expect(await decider(ACTIVEE, null, `Bearer ${BADGE}`)).toEqual({ kind: 'autorise', cachePrive: true })
  })

  it('le badge survit à un changement de mot de passe (indépendant de version)', async () => {
    expect(await decider({ kind: 'activee', version: 99 }, null, `Bearer ${BADGE}`)).toEqual({
      kind: 'autorise',
      cachePrive: true,
    })
  })

  it('activée, badge invalide ou variable absente : 401', async () => {
    expect(await decider(ACTIVEE, null, `Bearer ${'c'.repeat(48)}`)).toEqual({ kind: 'refuse', code: 'site_access_required' })
    expect(await decider(ACTIVEE, null, BADGE)).toEqual({ kind: 'refuse', code: 'site_access_required' })
    expect(await decider(ACTIVEE, null, `Bearer ${BADGE}`, { ...ctx, serviceToken: undefined })).toEqual({
      kind: 'refuse',
      code: 'site_access_required',
    })
    expect(await decider(ACTIVEE, null, 'Bearer ', { ...ctx, serviceToken: '' })).toEqual({
      kind: 'refuse',
      code: 'site_access_required',
    })
  })

  it('activée, état illisible : 401 quel que soit le credential (D4)', async () => {
    const etat: EtatBarriere = { kind: 'illisible' }
    expect(await decider(etat, null)).toEqual({ kind: 'refuse', code: 'site_access_required' })
    expect(await decider(etat, await cookie())).toEqual({ kind: 'refuse', code: 'site_access_required' })
    expect(await decider(etat, null, `Bearer ${BADGE}`)).toEqual({ kind: 'refuse', code: 'site_access_required' })
  })

  it('AUTH_SECRET absent : aucun cookie valide, aucun secret de repli', async () => {
    const sansSecret = { ...ctx, secret: undefined }
    expect(await decider(ACTIVEE, await cookie({ secret: 'fallback-dev-secret' }), null, sansSecret)).toEqual({
      kind: 'refuse',
      code: 'site_access_required',
    })
  })
})

describe('surfaces et classes', () => {
  it('base jamais lue : les données ferment en 503 (pas un défaut de credential), les pages passent', async () => {
    const inconnu: EtatBarriere = { kind: 'inconnu' }
    expect(await decider(inconnu, null)).toEqual({ kind: 'refuse', code: 'site_access_unavailable' })
    expect(await decider(inconnu, await cookie(), `Bearer ${BADGE}`)).toEqual({ kind: 'refuse', code: 'site_access_unavailable' })
    const r = reponseRefusAcces('site_access_unavailable')
    expect(r.status).toBe(503)
    // Pas de `no-store` sur le 503 (non cacheable par heuristique) : voir `reponseRefusAcces`.
    expect(r.headers.get('Cache-Control')).toBeNull()
    // Les en-têtes lus par les seuls caches partagés, eux, y sont : le navigateur les ignore.
    for (const nom of ENTETES_CACHE_PARTAGE) expect(r.headers.get(nom), nom).toBe('no-store')
    expect(reponseRefusAcces('site_access_required').headers.get('Cache-Control')).toBe('no-store')
    expect(
      await deciderAcces({
        classe: 'gated',
        surface: 'page',
        etat: inconnu,
        credentials: { cookie: null, authorization: null },
        contexte: ctx,
      }),
    ).toEqual({ kind: 'autorise', cachePrive: false })
  })

  it('classe service : le badge seul ouvre, jamais le cookie', async () => {
    const base = { classe: 'service' as const, surface: 'api' as const, etat: ACTIVEE, contexte: ctx }
    expect(await deciderAcces({ ...base, credentials: { cookie: await cookie(), authorization: null } })).toEqual({
      kind: 'refuse',
      code: 'site_access_required',
    })
    expect(await deciderAcces({ ...base, credentials: { cookie: null, authorization: `Bearer ${BADGE}` } })).toEqual({
      kind: 'autorise',
      cachePrive: true,
    })
  })

  it('classe public : toujours autorisée, en-têtes inchangés', async () => {
    expect(
      await deciderAcces({
        classe: 'public',
        surface: 'api',
        etat: ACTIVEE,
        credentials: { cookie: null, authorization: null },
        contexte: ctx,
      }),
    ).toEqual({ kind: 'autorise', cachePrive: false })
  })
})

describe('cookie et badge', () => {
  it('le cookie porte version et expiration, la signature les couvre', async () => {
    const c = await cookie({ dureeS: 60 })
    expect(c).toMatch(/^v2\.3\.\d+\.[A-Za-z0-9_-]{43}$/)
    expect(await verifierCookieAcces(c, { secret: SECRET, instance: INSTANCE, version: 3, maintenant: MAINTENANT })).toBe('valide')
    // Prolonger l'expiration à la main casse la signature.
    const [f, v, e, s] = c.split('.')
    const prolonge = [f, v, String(Number(e) + 86400), s].join('.')
    expect(await verifierCookieAcces(prolonge, { secret: SECRET, instance: INSTANCE, version: 3, maintenant: MAINTENANT })).toBe('invalide')
    expect(
      await verifierCookieAcces(c, { secret: SECRET, instance: INSTANCE, version: 3, maintenant: MAINTENANT + 61_000 }),
    ).toBe('perime')
  })

  it('badge : forme Bearer exigée, longueur minimale', async () => {
    expect(await badgeServiceValide(`Bearer ${BADGE}`, BADGE)).toBe(true)
    expect(await badgeServiceValide(`bearer ${BADGE}`, BADGE)).toBe(false)
    expect(await badgeServiceValide('Bearer court', 'court')).toBe(false)
    expect(await badgeServiceValide(null, BADGE)).toBe(false)
  })

  it('lireCookieAcces extrait obs_access parmi d’autres cookies', () => {
    expect(lireCookieAcces('a=1; obs_access=v2.1.2.xyz; b=2')).toBe('v2.1.2.xyz')
    expect(lireCookieAcces('obs_accessX=1')).toBeNull()
    expect(lireCookieAcces(null)).toBeNull()
  })
})

describe('D5 / D6 — réponses', () => {
  it('refus : 401 JSON, no-store, Vary Cookie Authorization', async () => {
    const r = reponseRefusAcces('site_access_stale')
    expect(r.status).toBe(401)
    expect(await r.json()).toEqual({ error: 'site_access_stale' })
    expect(r.headers.get('Cache-Control')).toBe('no-store')
    expect(r.headers.get('Vary')).toBe('Cookie, Authorization')
    for (const nom of ENTETES_CACHE_PARTAGE) expect(r.headers.get(nom), nom).toBe('no-store')
  })

  it('cache privé : public → private, max-age et swr conservés, s-maxage retiré', () => {
    expect(cacheControlPrive('public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800')).toBe(
      'private, max-age=3600, stale-while-revalidate=604800',
    )
    expect(cacheControlPrive('no-store')).toBe('no-store')
    expect(cacheControlPrive(null)).toBe('private')
    expect(cacheControlPrive('max-age=60')).toBe('private, max-age=60')
    expect(cacheControlPrive('private, max-age=60')).toBe('private, max-age=60')
  })

  it('Vary fusionné sans doublon, en-têtes des caches partagés posés à no-store', () => {
    expect(varyAvecAcces('Accept-Encoding, cookie')).toBe('Accept-Encoding, cookie, Authorization')
    const h = new Headers({
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
      'CDN-Cache-Control': 'max-age=86400',
      'Netlify-CDN-Cache-Control': 'max-age=86400',
      Vary: 'Accept-Encoding',
    })
    rendrePrive(h)
    expect(h.get('Cache-Control')).toBe('private, max-age=86400')
    // Posés, pas retirés : un cache réglé pour passer outre `Cache-Control` lit encore ceux-ci.
    for (const nom of ENTETES_CACHE_PARTAGE) expect(h.get(nom), nom).toBe('no-store')
    expect(h.get('Vary')).toBe('Accept-Encoding, Cookie, Authorization')
  })

  it('réponse sans aucun en-tête de cache : les trois en-têtes des caches partagés y sont quand même', () => {
    const h = new Headers()
    rendrePrive(h)
    expect(h.get('Cache-Control')).toBe('private')
    for (const nom of ENTETES_CACHE_PARTAGE) expect(h.get(nom), nom).toBe('no-store')
  })
})
