// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests d'intégration — routes /api/data/global-stats, /api/communes/*
 *
 * Stratégie : mock de pool.query, appel direct des handlers GET,
 * vérification du statut HTTP et de la transformation des données.
 * Note : /api/commune/[code_insee]/points a été supprimé — les points sont
 * désormais servis par /api/territoires/points?type=com (testé dans territoires.test.ts).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { GET as getGlobalStats    } from '../data/global-stats/route'
import { GET as getCommunesStats  } from '../communes/stats/route'
import { attendreSeuleLaCarteDesTypes } from '@/test/carteDesTypes'

const mockQuery = vi.mocked(pool.query)
const req = (path: string, params = '') =>
  new Request(`http://localhost${path}${params}`)

beforeEach(() => { mockQuery.mockReset() })

// ─── Fixtures DB ────────────────────────────────────────────────────────────

const communeRow  = { insee: '80001', nom: 'Abbeville', nb_obs: 1200, nb_esp: 350 }
const pointRow    = {
  id_synthese: 42, lon: 1.83, lat: 50.1, an_obs: 2022, mois_obs: 4,
  cd_ref: '12345', groupe: 'Oiseaux', group2: 'Passereaux',
  ordre: 'Passeriformes', famille: 'Turdidae',
  nom_scientifique: 'Turdus merula', nom_vulgaire: 'Merle noir',
}

// ─── /api/data/global-stats ─────────────────────────────────────────────────

describe('GET /api/data/global-stats', () => {
  // Instance sans emprise déclarée (story backlog-territoires-3, D3-6) : la route lit d'abord
  // `home_emprise`, absente ici, puis joue le chemin ci-dessous, inchangé.
  beforeEach(() => {
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('relation "web.home_emprise" does not exist'), { code: '42P01' }))
  })

  it('retourne 200 avec totalObs et totalEsp en nombres entiers', async () => {
    // backlog-perf-home-precompute-aggregates — VM web.home_global_stats
    // (1 ligne par area_type), colonnes total_obs / total_esp.
    mockQuery.mockResolvedValue({ rows: [{ total_obs: '125000', total_esp: '1850' }] })
    const res = await getGlobalStats(req('/api/data/global-stats'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.totalObs).toBe(125000)
    expect(body.totalEsp).toBe(1850)
    expect(typeof body.totalObs).toBe('number')
    expect(typeof body.totalEsp).toBe('number')
  })

  it('retourne 0/0 si la VM ne renvoie aucune ligne (type valide mais data vide)', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    const res = await getGlobalStats(req('/api/data/global-stats', '?type=ens'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.totalObs).toBe(0)
    expect(body.totalEsp).toBe(0)
  })

  it('retourne 0/0 si la VM renvoie une ligne avec colonnes NULL (source vide)', async () => {
    // Edge case (post code-review 2026-05-07) : la VM `home_global_stats` produit
    // toujours 7 rows via UNION ALL (literals 'com', 'znieff', ...), donc la row existe
    // même si la VM source est vide (fresh deploy, type sans observation, mdv partiel).
    // Côté SQL, COALESCE(SUM(nb_obs), 0) protège déjà — ce test verrouille le
    // fallback `?? '0'` côté route au cas où une instance mdv-backend adapterait
    // le script sans le COALESCE.
    mockQuery.mockResolvedValue({ rows: [{ total_obs: null, total_esp: null }] })
    const res = await getGlobalStats(req('/api/data/global-stats', '?type=rnn'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.totalObs).toBe(0)
    expect(body.totalEsp).toBe(0)
    expect(typeof body.totalObs).toBe('number')
    expect(typeof body.totalEsp).toBe('number')
    // Verrou anti-régression : le payload ne doit JAMAIS contenir NaN / null pour ces 2 clés.
    expect(Number.isNaN(body.totalObs)).toBe(false)
    expect(Number.isNaN(body.totalEsp)).toBe(false)
  })

  it('lit depuis web.home_global_stats avec WHERE area_type = $1', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getGlobalStats(req('/api/data/global-stats', '?type=znieff'))
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('home_global_stats'),
      ['znieff']
    )
  })

  it('retourne 400 pour un type inconnu (whitelist getTerritoireConfig)', async () => {
    const res = await getGlobalStats(req('/api/data/global-stats', '?type=invalid'))
    expect(res.status).toBe(400)
    attendreSeuleLaCarteDesTypes(mockQuery, 'invalid')
  })

  it('retourne 500 si pool.query lève une erreur', async () => {
    mockQuery.mockRejectedValue(new Error('DB down'))
    const res = await getGlobalStats(req('/api/data/global-stats'))
    expect(res.status).toBe(500)
  })
})

// ─── /api/communes/stats ────────────────────────────────────────────────────

describe('GET /api/communes/stats', () => {
  it('retourne 200 avec la liste des communes et leurs stats', async () => {
    mockQuery.mockResolvedValue({ rows: [communeRow] })
    const res = await getCommunesStats()
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data[0].insee).toBe('80001')
    expect(data[0].nom).toBe('Abbeville')
    expect(data[0].nb_obs).toBe(1200)
    expect(data[0].nb_esp).toBe(350)
  })

  it('retourne un tableau vide si aucune commune', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    const res = await getCommunesStats()
    const data = await res.json()
    expect(data).toEqual([])
  })

  it('retourne 500 si pool.query lève une erreur', async () => {
    mockQuery.mockRejectedValue(new Error('DB down'))
    const res = await getCommunesStats()
    expect(res.status).toBe(500)
  })

  // ─── VM-first + fallback gracieux (story backlog-perf-accueil-stats-vm) ─────

  it('lit d\'abord la VM home_commune_stats (chemin VM-first)', async () => {
    mockQuery.mockResolvedValue({ rows: [communeRow] })
    await getCommunesStats()
    // 1er appel = VM pré-agrégée (grain insee, < 100 ms), pas d'agrégat live.
    expect(mockQuery).toHaveBeenNthCalledWith(1, expect.stringContaining('home_commune_stats'), [])
  })

  it('retombe sur la requête live si la VM est absente (42P01, instance mdv non seedée)', async () => {
    const err = Object.assign(new Error('relation does not exist'), { code: '42P01' })
    mockQuery
      .mockRejectedValueOnce(err)                     // VM absente
      .mockResolvedValueOnce({ rows: [communeRow] })  // fallback live
    const res = await getCommunesStats()
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data[0].insee).toBe('80001')
    expect(data[0].nb_esp).toBe(350)
    // 2e appel = agrégat live sur observatoire_commune
    expect(mockQuery).toHaveBeenNthCalledWith(2, expect.stringContaining('observatoire_commune'), [])
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('retombe sur la requête live si la VM renvoie 0 ligne (refresh en retard / vide)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [] })            // VM présente mais vide
      .mockResolvedValueOnce({ rows: [communeRow] })  // fallback live
    const res = await getCommunesStats()
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data[0].nom).toBe('Abbeville')
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })
})
