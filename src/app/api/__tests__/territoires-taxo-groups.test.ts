// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — /api/territoires/taxo-groups (GET)
 *
 * Couvre :
 *  - level=group2/ordre/famille/espece sur type=com (sans typeVal)
 *  - type=znieff (générique, sans typeVal) — VM observatoire_znieff
 *  - type=pnr (VM partagée avec typeVal discriminant) — paramètre $1=PNR
 *  - parent manquant → []
 *  - type inconnu → 400
 *  - erreur DB → 500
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
import { GET } from '../territoires/taxo-groups/route'
import { attendreSeuleLaCarteDesTypes } from '@/test/carteDesTypes'

const mockQuery = vi.mocked(pool.query)

const makeReq = (params: Record<string, string> = {}) => {
  const url = new URL('http://localhost/api/territoires/taxo-groups')
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v))
  return new Request(url.toString())
}

beforeEach(() => mockQuery.mockReset())

describe('GET /api/territoires/taxo-groups', () => {
  describe('type=com (sans typeVal)', () => {
    it('level=group2 — retourne la liste des groupes', async () => {
      mockQuery.mockResolvedValue({
        rows: [{ value: 'Oiseaux' }, { value: 'Mammifères' }],
      } as any)

      const res = await GET(makeReq({ type: 'com', level: 'group2' }))
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data).toEqual(['Oiseaux', 'Mammifères'])

      const [sql, params] = mockQuery.mock.calls[0]
      expect(sql).toContain('web.observatoire_commune')
      expect(sql).toContain('group2_inpn')
      expect(params).toEqual([])
    })

    it('level=ordre&group2=X — params=[group2]', async () => {
      mockQuery.mockResolvedValue({ rows: [{ value: 'Passériformes' }] } as any)

      await GET(makeReq({ type: 'com', level: 'ordre', group2: 'Oiseaux' }))

      const [, params] = mockQuery.mock.calls[0]
      expect(params).toEqual(['Oiseaux'])
    })

    it('level=famille&ordre=Y — params=[group2, ordre]', async () => {
      mockQuery.mockResolvedValue({ rows: [{ value: 'Turdidae' }] } as any)

      await GET(makeReq({ type: 'com', level: 'famille', group2: 'Oiseaux', ordre: 'Passériformes' }))

      const [, params] = mockQuery.mock.calls[0]
      expect(params).toEqual(['Oiseaux', 'Passériformes'])
    })

    it('level=espece&famille=Z — params=[group2, ordre, famille]', async () => {
      mockQuery.mockResolvedValue({
        rows: [{ cd_ref: 4587, nom_valide: 'Turdus merula' }],
      } as any)

      await GET(makeReq({ type: 'com', level: 'espece', group2: 'Oiseaux', ordre: 'Passériformes', famille: 'Turdidae' }))

      const [, params] = mockQuery.mock.calls[0]
      expect(params).toEqual(['Oiseaux', 'Passériformes', 'Turdidae'])
    })
  })

  describe('type=znieff (VM dédiée, sans typeVal)', () => {
    it('level=group2 — utilise observatoire_znieff', async () => {
      mockQuery.mockResolvedValue({ rows: [] } as any)

      await GET(makeReq({ type: 'znieff', level: 'group2' }))

      const [sql, params] = mockQuery.mock.calls[0]
      expect(sql).toContain('web.observatoire_znieff')
      expect(params).toEqual([])
    })
  })

  describe('type=pnr (VM partagée avec typeVal)', () => {
    it('level=group2 — typeVal en $1, filtre type_zone', async () => {
      mockQuery.mockResolvedValue({ rows: [] } as any)

      await GET(makeReq({ type: 'pnr', level: 'group2' }))

      const [sql, params] = mockQuery.mock.calls[0]
      expect(sql).toContain('web.observatoire_protection')
      expect(sql).toContain('type_zone')
      expect(params).toEqual(['PNR'])
    })

    it('level=ordre&group2=X sur pnr — params=[PNR, group2]', async () => {
      mockQuery.mockResolvedValue({ rows: [] } as any)

      await GET(makeReq({ type: 'pnr', level: 'ordre', group2: 'Amphibiens' }))

      const [, params] = mockQuery.mock.calls[0]
      expect(params).toEqual(['PNR', 'Amphibiens'])
    })
  })

  describe('cas limites', () => {
    it('level=ordre sans group2 → []', async () => {
      const res = await GET(makeReq({ type: 'com', level: 'ordre' }))
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data).toEqual([])
      expect(mockQuery).not.toHaveBeenCalled()
    })

    it('level=famille sans ordre → []', async () => {
      const res = await GET(makeReq({ type: 'com', level: 'famille', group2: 'Oiseaux' }))
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data).toEqual([])
      expect(mockQuery).not.toHaveBeenCalled()
    })

    it('type inconnu → 400', async () => {
      const res = await GET(makeReq({ type: 'inexistant', level: 'group2' }))
      expect(res.status).toBe(400)
      attendreSeuleLaCarteDesTypes(mockQuery, 'inexistant')
    })

    it('erreur DB → 500', async () => {
      mockQuery.mockRejectedValueOnce(new Error('DB down'))
      const res = await GET(makeReq({ type: 'com', level: 'group2' }))
      expect(res.status).toBe(500)
    })
  })
})
