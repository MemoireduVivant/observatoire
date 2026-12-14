// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC10 — route /api/especes/[cd_ref]/observations (Story 8-6).
 *
 * Vérifie validation cd_ref, clamp limit, double jointure synonymes (docs/sql-geonature.md),
 * anonymisation par défaut des observateurs (AC2), et la garde serveur `nb_obs`
 * (défense en profondeur, deferred 8-6 W1 / backlog-garde-nbobs-observations).
 *
 * ⚠️ Ordre des requêtes depuis la garde : la route exécute d'ABORD le comptage
 * `nb_obs` (calls[0]) puis, seulement si `nb_obs < seuil`, la requête
 * d'observations brutes (calls[1]). Les helpers ci-dessous montent les deux.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

// Story backlog-perimetre-regnes-admin — périmètre LIBRE (= instance sans ligne
// `admin_config['perimetre_regnes']`, le cas nominal). Mocké ICI plutôt que laissé
// au vrai résolveur parce que celui-ci lit `admin_config` VIA `pool.query` : sans ce
// mock il consommerait le premier `mockResolvedValueOnce` du fichier et décalerait
// l'ordre des appels que ces tests vérifient explicitement. Le câblage réel est
// couvert par `src/lib/__tests__/perimetreRegnesCablage.test.ts` (garde statique).
vi.mock('@/lib/perimetreRegnes', () => ({
  getPerimetreRegnes: async () => ({ regnes: [] }),
  getPerimetreRegnesStored: async () => null,
  estPerimetreRestreint: () => false,
  estRegneInclus: () => true,
  sqlFiltreRegne: () => ({ clause: '', params: [] }),
  sqlPerimetreRegne: () => ({ joins: '', clause: '', params: [] }),
  invalidatePerimetreRegnesCache: () => {},
  PERIMETRE_REGNES_DEFAUT: { regnes: [] },
}))


import pool from '@/lib/db'
import { GET as getObservations } from '../[cd_ref]/observations/route'
import { DONNEES_LIMITEES_THRESHOLD } from '@/lib/ficheThresholds'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => { mockQuery.mockReset() })

const obsRow = (id: number, date: string) => ({
  id_synthese: id,
  an: parseInt(date.slice(0, 4), 10),
  mois: parseInt(date.slice(5, 7), 10),
  jour: parseInt(date.slice(8, 10), 10),
  date_iso: date,
})

/** Mocke le comptage `nb_obs` (calls[0]). */
function mockNbObs(n: number) {
  mockQuery.mockResolvedValueOnce({ rows: [{ n }] } as never)
}

/**
 * Cas "données limitées" (servi) : `nb_obs < seuil` → la requête observations
 * (calls[1]) est exécutée et retourne `rows`.
 */
function mockServed(rows: ReturnType<typeof obsRow>[], nbObs = 3) {
  mockNbObs(nbObs)
  mockQuery.mockResolvedValueOnce({ rows } as never)
}

function callRoute(cdRef: string, limit?: string) {
  const url = limit
    ? `http://localhost/api/especes/${cdRef}/observations?limit=${limit}`
    : `http://localhost/api/especes/${cdRef}/observations`
  return getObservations(new Request(url), {
    params: Promise.resolve({ cd_ref: cdRef }),
  })
}

describe('GET /api/especes/[cd_ref]/observations — validation', () => {
  it('retourne 400 quand cd_ref est non numérique', async () => {
    const res = await callRoute('abc')
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 quand cd_ref dépasse la borne haute', async () => {
    const res = await callRoute('10000000')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('GET /api/especes/[cd_ref]/observations — garde nb_obs (défense en profondeur)', () => {
  it(`nb_obs < seuil (${DONNEES_LIMITEES_THRESHOLD}) → sert les observations`, async () => {
    mockServed([obsRow(1, '2024-05-12')], DONNEES_LIMITEES_THRESHOLD - 1)
    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.observations).toHaveLength(1)
    // 2 requêtes : comptage nb_obs PUIS observations brutes.
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it(`nb_obs >= seuil (${DONNEES_LIMITEES_THRESHOLD}) → réponse vide cadrée, sans requête brute`, async () => {
    mockNbObs(DONNEES_LIMITEES_THRESHOLD)
    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.observations).toEqual([])
    // Court-circuit : SEULE la requête de comptage est exécutée.
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  // Story `backlog-sensibilite-5a` (B5) : la garde compte sur la COUCHE ce que la liste listerait,
  // jusqu'au seuil seulement ; plus de `SUM(nb_obs)` sur une VM qui franchit les zones.
  it('garde : compte sur la couche, au périmètre de la liste, borné au seuil', async () => {
    mockNbObs(DONNEES_LIMITEES_THRESHOLD)
    await callRoute('60630')
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('SELECT count(*)::int AS n FROM (')
    expect(sql).toContain('FROM diffusion.obs_diffusion o')
    expect(sql).not.toMatch(/observatoire_|gn_synthese/)
    expect(sql).toContain('tref.cd_ref = $1')
    expect(params).toEqual([60630, DONNEES_LIMITEES_THRESHOLD])
  })

  it.each(['42P01', '42501'])('couche absente (%s) : 503 nommé, no-store, aucune lecture de la source (B7)', async (code) => {
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('relation does not exist'), { code }))
    const res = await callRoute('60630')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'diffusion_indisponible' })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('nb_obs absent (0 ligne) → traité comme 0 < seuil → sert', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never) // comptage vide
    mockQuery.mockResolvedValueOnce({ rows: [] } as never) // observations
    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })
})

describe('GET /api/especes/[cd_ref]/observations — limit', () => {
  it('limit par défaut = 5 quand omis', async () => {
    mockServed([])
    await callRoute('60630')
    const [, params] = mockQuery.mock.calls[1]
    expect(params).toEqual([60630, 5])
  })

  it('limit explicite 3 transmis tel quel', async () => {
    mockServed([])
    await callRoute('60630', '3')
    const [, params] = mockQuery.mock.calls[1]
    expect(params).toEqual([60630, 3])
  })

  it('limit clamp haut à 20 quand > 20', async () => {
    mockServed([])
    await callRoute('60630', '100')
    const [, params] = mockQuery.mock.calls[1]
    expect(params).toEqual([60630, 20])
  })

  it('limit clamp bas à 1 quand <= 0', async () => {
    mockServed([])
    await callRoute('60630', '0')
    const [, params] = mockQuery.mock.calls[1]
    expect(params).toEqual([60630, 1])
  })

  it('limit non numérique → défaut 5', async () => {
    mockServed([])
    await callRoute('60630', 'abc')
    const [, params] = mockQuery.mock.calls[1]
    expect(params).toEqual([60630, 5])
  })
})

describe('GET /api/especes/[cd_ref]/observations — SQL double jointure synonymes', () => {
  it('contient la double jointure taxref → tref.cd_nom = t.cd_ref (docs/sql-geonature.md)', async () => {
    mockServed([])
    await callRoute('60630')
    const [sql] = mockQuery.mock.calls[1]
    expect(sql).toContain('taxonomie.taxref t')
    expect(sql).toContain('taxonomie.taxref tref')
    expect(sql).toContain('tref.cd_nom = t.cd_ref')
    expect(sql).toContain('tref.cd_ref = $1')
  })

  it('lit la couche sur date_min non null + ORDER BY date_min DESC, sans champ qui localise', async () => {
    mockServed([])
    await callRoute('60630')
    const [sql] = mockQuery.mock.calls[1]
    expect(sql).toContain('FROM diffusion.obs_diffusion o')
    expect(sql).not.toContain('gn_synthese')
    expect(sql).toContain('o.date_min IS NOT NULL')
    expect(sql).toContain('ORDER BY o.date_min DESC')
    expect(sql).not.toMatch(/geom|unique_id_sinp|lieu_dit|commentaire/)
  })
})

describe('GET /api/especes/[cd_ref]/observations — payload + anonymisation', () => {
  it('retourne { observations: [...] } avec date ISO + observateur "Anonyme"', async () => {
    mockServed([obsRow(1, '2024-05-12'), obsRow(2, '2020-06-03')])
    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.observations).toHaveLength(2)
    expect(body.observations[0]).toMatchObject({
      rang: 1,
      date: '2024-05-12',
      an: 2024,
      mois: 5,
      jour: 12,
      observateur: 'Anonyme',
    })
  })

  it('ne rend jamais l’identifiant d’une observation : un rang dans l’ordre servi à la place', async () => {
    // L'identifiant d'une observation diluée, croisé avec un point précis servi ailleurs sous le
    // même identifiant, la relocaliserait. La liste n'en a besoin que comme clé d'affichage.
    mockServed([obsRow(9001, '2024-05-12'), obsRow(9002, '2020-06-03')])
    const res = await callRoute('60630')
    const texte = await res.text()
    expect(texte).not.toContain('9001')
    expect(texte).not.toContain('9002')
    expect(texte).not.toContain('id_synthese')
    const body = JSON.parse(texte) as { observations: Record<string, unknown>[] }
    expect(body.observations.map((o) => o.rang)).toEqual([1, 2])
    expect(body.observations.every((o) => !('id' in o))).toBe(true)
  })

  it('la requête ne sélectionne plus l’identifiant, mais garde son ordre stable', async () => {
    mockServed([obsRow(9001, '2024-05-12')])
    await callRoute('60630')
    const [sql] = mockQuery.mock.calls[1]
    expect(sql).not.toMatch(/AS id_synthese/)
    expect(String(sql).split('FROM')[0]).not.toContain('id_synthese')
    expect(sql).toContain('ORDER BY o.date_min DESC, o.id_synthese DESC')
  })

  it("anonymise systématiquement l'observateur (AC2 RGPD)", async () => {
    mockServed([obsRow(1, '2024-05-12'), obsRow(2, '2024-05-13'), obsRow(3, '2024-05-14')])
    const res = await callRoute('60630')
    const body = await res.json()
    body.observations.forEach((obs: { observateur: string }) => {
      expect(obs.observateur).toBe('Anonyme')
    })
  })
})

describe('GET /api/especes/[cd_ref]/observations — erreurs', () => {
  it('retourne 500 générique sans fuiter le détail SQL', async () => {
    mockQuery.mockRejectedValue(new Error('DB exploded: secret-host:5432'))
    const res = await callRoute('60630')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
