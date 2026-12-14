// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests régression — routes /api/territoires/{bbox,funnel}
 *
 * Story 7-18 AC2 (source 7-10 D10). Inventaire corrigé au kickoff :
 * seules bbox et funnel n'ont AUCUN test (les autres sont couvertes par
 * territoires.test.ts OU par un test dédié dans territoires/<route>/__tests__/).
 *
 * Focus filet : paramètres manquants, type invalide, erreur DB (500),
 * non-fuite d'info schéma.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// ⚠️ **`importOriginal` OBLIGATOIRE, et ce fichier vient de payer son absence** (B11,
// 2026-09-15). Le mock NU (`() => ({ default: { query: vi.fn() } })`) casse dès que la route
// vient à importer un export de plus de `@/lib/db` — ici `motifCoupure`, consulté à travers
// `@/lib/reponseCoupure` pour NOMMER une coupure d'infrastructure au lieu de rendre un 500 muet
// — avec le message `No "motifCoupure" export is defined on the "@/lib/db" mock`, qui n'a aucun
// rapport avec ce que ce fichier vérifie. C'est le défaut consigné en `A7-suite-3` de
// `deferred-work.md`, dont le remède y est prescrit : il a rougi sur SIX fichiers d'un coup.
// ⛔ Et le mock doit exposer le **VRAI** `motifCoupure` : un faux rendrait le classement
// tautologique, c'est-à-dire vert quelle que soit la classification réelle.
vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  return { ...reel, default: { query: vi.fn() } }
})

import pool from '@/lib/db'
import { GET as getBbox   } from '../territoires/bbox/route'
import { GET as getFunnel } from '../territoires/funnel/route'

const mockQuery = vi.mocked(pool.query)
const req = (path: string) => new Request(`http://localhost/api/territoires${path}`)

beforeEach(() => { mockQuery.mockReset() })

// ─── /api/territoires/bbox ──────────────────────────────────────────────────

describe('GET /api/territoires/bbox', () => {
  it('retourne 400 si le paramètre code est absent', async () => {
    const res = await getBbox(req('/bbox?type=znieff'))
    expect(res.status).toBe(400)
  })

  it('retourne 400 pour un type invalide', async () => {
    const res = await getBbox(req('/bbox?type=invalid&code=X'))
    expect(res.status).toBe(400)
  })

  it('retourne 200 avec les bornes min/max', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ minlng: 2.1, minlat: 49.5, maxlng: 3.0, maxlat: 50.2 }],
    })
    const res = await getBbox(req('/bbox?type=znieff&code=FR220080001'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({ minLng: 2.1, minLat: 49.5, maxLng: 3.0, maxLat: 50.2 })
  })

  it('D4-11 (backlog-contours-4) : un point intérieur en plus des bornes, sans rien retirer', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ minlng: 2.1, minlat: 49.5, maxlng: 3.0, maxlat: 50.2, px: 2.5, py: '49.9' }],
    })
    const res = await getBbox(req('/bbox?type=com&code=80001'))
    expect(await res.json()).toEqual({ minLng: 2.1, minLat: 49.5, maxLng: 3.0, maxLat: 50.2, point: [2.5, 49.9] })
    const [sql] = mockQuery.mock.calls[0] as [string]
    expect(sql).toContain('ST_Transform(ST_PointOnSurface(ST_Union(g.geom)), 4326) AS p')
    expect(sql).toContain('ST_Extent(ST_Transform(g.geom, 4326)) AS e')
    expect(sql).toContain('ref_geo.l_areas a')
    expect(sql).not.toContain('zonage_zone')
  })

  it('retourne 404 si aucune ligne DB', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    const res = await getBbox(req('/bbox?type=znieff&code=INCONNU'))
    expect(res.status).toBe(404)
  })

  it('passe [areaTypeCode, code] à pool.query', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ minlng: 0, minlat: 0, maxlng: 1, maxlat: 1 }],
    })
    await getBbox(req('/bbox?type=znieff&code=FR220080001'))
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), ['ZNIEFF1', 'FR220080001'])
  })

  it('retourne 500 sans fuite de schéma si pool.query lève une erreur', async () => {
    mockQuery.mockRejectedValue(new Error('relation "ref_geo.l_areas" does not exist'))
    const res = await getBbox(req('/bbox?type=znieff&code=X'))
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(JSON.stringify(body)).not.toContain('l_areas')
    expect(JSON.stringify(body)).not.toContain('ref_geo')
  })
})

// ─── /api/territoires/funnel ────────────────────────────────────────────────

describe('GET /api/territoires/funnel', () => {
  it('retourne 400 si le paramètre code est absent', async () => {
    const res = await getFunnel(req('/funnel?type=znieff'))
    expect(res.status).toBe(400)
  })

  it('retourne 400 pour un type invalide', async () => {
    const res = await getFunnel(req('/funnel?type=invalid&code=X'))
    expect(res.status).toBe(400)
  })

  it('retourne 200 avec les 4 scalaires de fraîcheur', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ total_historique: 100, depuis_10_ans: 80, depuis_5_ans: 50, cette_annee: 10 }],
    })
    const res = await getFunnel(req('/funnel?type=znieff&code=FR220080001'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.total_historique).toBe(100)
    expect(body.cette_annee).toBe(10)
  })

  it('retourne 200 avec tous les scalaires à 0 si la VM est vide', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    const res = await getFunnel(req('/funnel?type=znieff&code=INCONNU'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({
      total_historique: 0, depuis_10_ans: 0, depuis_5_ans: 0, cette_annee: 0,
    })
  })

  it('passe [code, currentYear] pour une VM sans discriminant', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getFunnel(req('/funnel?type=epci&code=200066587'))
    const [, params] = mockQuery.mock.calls[0]
    expect(params![0]).toBe('200066587')
    expect(typeof params![1]).toBe('number')
  })

  it('passe [code, typeVal, currentYear] pour pnr (discriminant type_zone)', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getFunnel(req('/funnel?type=pnr&code=CODE_PNR'))
    const [, params] = mockQuery.mock.calls[0]
    expect(params![0]).toBe('CODE_PNR')
    expect(params![1]).toBe('PNR')
    expect(typeof params![2]).toBe('number')
  })

  it('retourne 500 sans fuite de schéma si pool.query lève une erreur', async () => {
    mockQuery.mockRejectedValue(new Error('relation "web.observatoire_znieff" does not exist'))
    const res = await getFunnel(req('/funnel?type=znieff&code=X'))
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(JSON.stringify(body)).not.toContain('observatoire_znieff')
    expect(JSON.stringify(body)).not.toContain('web.')
  })
})
