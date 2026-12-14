// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-carte-mailles-territoire` (B12b) — **la route `/api/territoires/mailles`,
 * par le comportement** (AC27, AC11, INV-005).
 *
 * ⚠️ **Elle est nommément exclue de `territoires-triage-coupures.test.ts`**, pour la même raison
 * que `points` et `calendar` : elle rend un **dégradé `200` nommé** et non un `503`. Une carte qui
 * disparaît sans un mot est le pire des trois états de dégradation (A5) ; c'est donc ici que son
 * triage est vérifié, réponse en main.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  const query = vi.fn()
  return { ...reel, default: { query }, query, queryWithTimeout: query }
})
vi.mock('@/lib/perimetreRegnes', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/perimetreRegnes')>()
  return { ...reel, getPerimetreRegnes: vi.fn(async () => ({ regnes: [] })) }
})

import pool from '@/lib/db'
import { GET } from '../territoires/mailles/route'
import { getPerimetreRegnes } from '@/lib/perimetreRegnes'
import { attendreSeuleLaCarteDesTypes } from '@/test/carteDesTypes'

const mockQuery = (pool as unknown as { query: ReturnType<typeof vi.fn> }).query

function appeler(query = '?type=epci&code=200070993', headers?: HeadersInit) {
  return GET(new Request(`http://localhost/api/territoires/mailles${query}`, { headers }))
}

const LIGNE = {
  code_zone: 'E050N317',
  nb_obs: '42',
  geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
}

/** Le compteur des non représentées (story `backlog-sensibilite-5b`) se reconnaît à sa colonne `n`. */
const estCompteur = (sql: unknown) => /\bAS n\b/.test(String(sql))

/** L'appel de la requête servie (la carte), distinct du compteur qui la précède. */
const appelServi = () => mockQuery.mock.calls.find((c) => /geom_simplified/.test(String(c[0])))!

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mockQuery.mockImplementation(async (sql: unknown) => (estCompteur(sql) ? { rows: [{ n: 3 }] } : { rows: [LIGNE] }))
})

describe('Le contrat de réponse', () => {
  it('rend une FeatureCollection avec code et nb_obs', async () => {
    const res = await appeler()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.type).toBe('FeatureCollection')
    expect(body.features).toHaveLength(1)
    expect(body.features[0].properties).toEqual({ code: 'E050N317', nb_obs: 42 })
  })

  it('⛔ ne publie AUCUN total d’observations (AC18)', async () => {
    // La somme des compteurs de mailles n'est pas un nombre d'observations : 41,9 % des
    // observations du lot SiRF ne sont pas ponctuelles, donc une observation appartient
    // légitimement à plusieurs mailles — 217 189 pour 202 235 distinctes sur la Baie de Somme.
    // La route ne doit donc offrir aucun total prêt à être affiché.
    const body = await (await appeler()).json()
    expect(body.meta?.total).toBeUndefined()
    expect(body.total).toBeUndefined()
  })

  it('écarte une ligne sans géométrie plutôt que de rendre une feature creuse', async () => {
    mockQuery.mockResolvedValue({ rows: [LIGNE, { ...LIGNE, code_zone: 'X', geometry: null }] })
    const body = await (await appeler()).json()
    expect(body.features).toHaveLength(1)
  })

  it('porte meta.nb_non_representees, mesuré par le compteur AVANT la carte (C2)', async () => {
    const body = await (await appeler()).json()
    expect(body.meta).toEqual({ nb_non_representees: 3 })
    expect(estCompteur(mockQuery.mock.calls[0][0])).toBe(true)
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('exige un `code`', async () => {
    expect((await appeler('?type=epci')).status).toBe(400)
  })

  it('refuse un type hors whitelist, sans l’approcher du SQL', async () => {
    const res = await appeler('?type=inconnu&code=X')
    expect(res.status).toBe(400)
    attendreSeuleLaCarteDesTypes(mockQuery, 'inconnu')
  })
})

describe('AC27 — le cache, et le piège qui aurait servi la carte d’un parc pour un autre', () => {
  it('porte `type` ET `code` dans son `netlify-vary`', async () => {
    // ⛔ Sous le régime de la FICHE (`CACHE_AGGREGATES_GEO`), qui ne nomme ni `type` ni `code`,
    // toutes les zones auraient collapsé sur une seule entrée CDN pendant 24 h.
    const vary = (await appeler()).headers.get('netlify-vary') ?? ''
    expect(vary).toContain('type')
    expect(vary).toContain('code')
  })

  it('porte AUSSI tous les axes de filtre qu’elle lit', async () => {
    // ⛔ L'erreur symétrique : `CACHE_AGGREGATES` porte `type|code` mais aucun axe de filtre, donc
    // `?mois=5` et l'URL nue auraient collapsé.
    const vary = (await appeler()).headers.get('netlify-vary') ?? ''
    for (const axe of ['mois', 'annee_min', 'annee_max', 'annees', 'cd_refs', 'dates']) {
      expect(vary, `axe manquant : ${axe}`).toContain(axe)
    }
  })

  it('l’ETag porte une sentinelle de FORME en première part', async () => {
    // ⛔ Leçon payée par B10 : sans elle, ajouter une propriété aux `features` ne fait varier
    // AUCUNE part hachée. Un client — ou une entrée CDN — détenant l'ancien corps revalide,
    // reçoit un 304, et reserve indéfiniment un payload amputé. Le symptôme se tait pour toujours.
    const etag = (await appeler()).headers.get('ETag')
    expect(etag).toMatch(/^W\//)
    // Deux formes différentes doivent donner deux ETags différents, à données égales.
    const avecFiltre = (await appeler('?type=epci&code=200070993&mois=5')).headers.get('ETag')
    expect(avecFiltre).not.toBe(etag)
  })

  it('l’ETag varie avec le PÉRIMÈTRE DE RÈGNES, à données identiques', async () => {
    // ⚠️ Le périmètre change ce que la carte COMPTE sans toucher aux filtres, et il peut laisser
    // `features.length` et la somme rigoureusement identiques (il exclut 15 observations sur
    // 5,28 millions sur l'instance mesurée). Une entrée de tenant qui déplace un résultat doit
    // entrer dans la clé de cache qui le sert.
    const nu = (await appeler()).headers.get('ETag')
    vi.mocked(getPerimetreRegnes).mockResolvedValue({ regnes: ['Animalia'] })
    const restreint = (await appeler()).headers.get('ETag')
    expect(restreint).not.toBe(nu)
  })

  it('l’ETag varie avec nb_non_representees, à cartes identiques (meta entre dans la forme)', async () => {
    const avant = (await appeler()).headers.get('ETag')
    mockQuery.mockImplementation(async (sql: unknown) => (estCompteur(sql) ? { rows: [{ n: 4 }] } : { rows: [LIGNE] }))
    const apres = (await appeler()).headers.get('ETag')
    expect(apres).not.toBe(avant)
  })

  it('un `If-None-Match` correspondant rend 304 sans corps', async () => {
    const etag = (await appeler()).headers.get('ETag')!
    const res = await appeler('?type=epci&code=200070993', { 'if-none-match': etag })
    expect(res.status).toBe(304)
  })
})

describe('INV-005 — le fallback gracieux, et il vient AVANT le triage des coupures', () => {
  it.each(['42P01', '42703'])('%s ⇒ 200 vide, jamais un 500 ni un 503', async (code) => {
    // ⛔ Sur une instance `mdv` où `geom_simplified` n'est pas provisionnée, la carte doit se
    // taire proprement. ⚠️ Et le classer en `503` remplacerait un repli qui FONCTIONNE par une
    // panne d'infrastructure inventée — c'est la classe d'erreur la plus proche de celles qu'on
    // trie, et c'est pour cela que le test la précède dans le `catch`.
    mockQuery.mockRejectedValue(Object.assign(new Error('relation does not exist'), { code }))
    const res = await appeler()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.features).toEqual([])
    expect(body.meta?.degrade).toBeUndefined()
  })
})

describe('C4 (story backlog-sensibilite-5b) : couche absente, 503 nommé, jamais un repli', () => {
  it.each([
    ['42P01', 'relation "diffusion.obs_zone_publique" does not exist'],
    ['42501', 'permission denied for view obs_zone_publique'],
  ])('%s sur la couche ⇒ 503 diffusion_indisponible, no-store', async (code, message) => {
    mockQuery.mockRejectedValue(Object.assign(new Error(message), { code }))
    const res = await appeler()
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(await res.json()).toEqual({ error: 'diffusion_indisponible' })
  })

  it('42P01 sur geom_simplified (hors couche) ⇒ repli INV-005 inchangé', async () => {
    mockQuery.mockImplementation(async (sql: unknown) => {
      if (estCompteur(sql)) return { rows: [{ n: 0 }] }
      throw Object.assign(new Error('relation "web.geom_simplified" does not exist'), { code: '42P01' })
    })
    const res = await appeler()
    expect(res.status).toBe(200)
    expect((await res.json()).features).toEqual([])
  })
})

describe('AC27 — les coupures rendent un DÉGRADÉ NOMMÉ, jamais une carte muette', () => {
  it('la carte coupée après le compteur : le dégradé porte nb_non_representees', async () => {
    mockQuery.mockImplementation(async (sql: unknown) => {
      if (estCompteur(sql)) return { rows: [{ n: 5 }] }
      throw Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' })
    })
    const body = await (await appeler()).json()
    expect(body.meta.degrade).toBeTruthy()
    expect(body.meta.nb_non_representees).toBe(5)
  })

  it('le compteur lui-même coupé : nb_non_representees ABSENT, jamais un 0 inventé', async () => {
    mockQuery.mockRejectedValue(Object.assign(new Error('canceling statement'), { code: '57014' }))
    const body = await (await appeler()).json()
    expect(body.meta.degrade).toBeTruthy()
    expect('nb_non_representees' in body.meta).toBe(false)
  })

  it('la ceinture (57014) rend une FeatureCollection vide mais NOMMÉE', async () => {
    mockQuery.mockRejectedValue(
      Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' }),
    )
    const res = await appeler()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.features).toEqual([])
    // ⛔ Le marqueur est ce qui permet à l'encart d'A5 d'expliquer la carte vide. Sans lui, le
    // visiteur verrait un fond de carte nu et n'aurait aucune raison de penser qu'il manque
    // quelque chose.
    expect(body.meta.degrade).toBeTruthy()
    expect(res.headers.get('X-Mailles-Degrade')).toBe('coupure')
  })

  it.each([
    ['timeout exceeded when trying to connect', 'famine du pool'],
    ['Query read timeout', 'renoncement du client'],
    ['Connection terminated unexpectedly', 'connexion perdue'],
  ])('« %s » (%s) ⇒ dégradé nommé', async (message) => {
    mockQuery.mockRejectedValue(new Error(message))
    const res = await appeler()
    expect(res.status).toBe(200)
    expect((await res.json()).meta.degrade).toBeTruthy()
  })

  it('le dégradé n’est JAMAIS mis en cache partagé', async () => {
    // ⛔ 24 h de cache sur un incident transitoire figerait un territoire en panne pour une
    // journée, sur un CDN partagé — et le symptôme suivant n'aurait plus de cause visible.
    mockQuery.mockRejectedValue(
      Object.assign(new Error('canceling statement'), { code: '57014' }),
    )
    const res = await appeler()
    expect(res.headers.get('Cache-Control')).toContain('no-store')
  })

  it('une erreur qui n’est PAS une coupure reste un 500', async () => {
    // ⚠️ Le triage ne doit pas tout avaler : un vrai bug SQL doit rester bruyant.
    mockQuery.mockRejectedValue(Object.assign(new Error('syntax error'), { code: '42601' }))
    const res = await appeler()
    expect(res.status).toBe(500)
  })
})

describe('Le SQL exécuté', () => {
  it('passe par `vm()` et ne hardcode jamais le schéma (INV-003)', async () => {
    await appeler()
    const sql = appelServi()[0] as string
    expect(sql).toMatch(/geom_simplified/)
    expect(sql).toContain('diffusion.obs_zone_publique')
    expect(sql).not.toMatch(/gn_synthese|cor_area_synthese/)
    // Le schéma est résolu par `vm()` ; sur une instance `mdv` ce serait `mdv.`, jamais `web.`.
    expect(sql).not.toMatch(/\bweb\.observatoire_/)
  })

  it('le code de zone part en positionnel, jamais interpolé', async () => {
    await appeler("?type=epci&code=';DROP TABLE x;--")
    const [sql, params] = appelServi()
    expect(sql).not.toContain('DROP TABLE')
    expect(params).toContain("';DROP TABLE x;--")
  })

  it('applique le périmètre de règnes quand le tenant en a posé un (AC11)', async () => {
    vi.mocked(getPerimetreRegnes).mockResolvedValue({ regnes: ['Animalia'] })
    await appeler()
    expect(appelServi()[0] as string).toMatch(/tref\.regne = ANY/)
    expect(mockQuery.mock.calls[0][0] as string).toMatch(/tref\.regne = ANY/)
  })

  it('l’axe `dates` est validé, et une valeur forgée n’atteint pas le SQL', async () => {
    await appeler('?type=epci&code=X&dates=2020-05,;DROP,2021-06')
    const [sql, params] = appelServi()
    expect(sql).not.toContain('DROP')
    expect(params).toContainEqual([202005, 202106])
  })
})
