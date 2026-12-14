// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — /api/territoires/choropleth (GET)
 *
 * Couvre :
 *  - type=com  (codeCol=insee, pas de typeVal)
 *  - type=znieff (codeCol=code_zone, pas de typeVal)
 *  - type=pnr  (codeCol=code_zone, typeVal=PNR, $1 discriminant)
 *  - type inconnu → 400
 *  - filtres taxonomiques : sans, group2 seul, cascade complète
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
import { GET } from '../territoires/choropleth/route'
import { attendreSeuleLaCarteDesTypes } from '@/test/carteDesTypes'

const mockQuery = vi.mocked(pool.query)

const makeReq = (params: Record<string, string> = {}) => {
  const url = new URL('http://localhost/api/territoires/choropleth')
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v))
  return new Request(url.toString())
}

beforeEach(() => mockQuery.mockReset())

describe('GET /api/territoires/choropleth', () => {
  describe('type=com (commune, sans typeVal)', () => {
    it('sans filtres — retourne toutes les communes', async () => {
      mockQuery.mockResolvedValue({
        rows: [
          { code: '80001', nb_obs: 120, nb_esp: 30 },
          { code: '80002', nb_obs: 45,  nb_esp: 12 },
        ],
      } as any)

      const res = await GET(makeReq({ type: 'com' }))
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data).toHaveLength(2)
      expect(data[0]).toEqual({ code: '80001', nb_obs: 120, nb_esp: 30 })

      const [sql, params] = mockQuery.mock.calls[0]
      expect(sql).toContain('web.observatoire_commune')
      expect(sql).toContain('insee')
      expect(sql).toContain('SUM(nb_obs)::int')
      // [20-2] repli sous-espèce → espèce parente via la colonne cd_ref_sp de la VM
      expect(sql).toContain('COUNT(DISTINCT cd_ref_sp)::int')
      expect(params).toEqual([null, null, null, null])
    })

    it('group2 seul — $1 non-null, $2/$3/$4 null', async () => {
      mockQuery.mockResolvedValue({ rows: [] } as any)

      await GET(makeReq({ type: 'com', group2: 'Oiseaux' }))

      const [, params] = mockQuery.mock.calls[0]
      expect(params).toEqual(['Oiseaux', null, null, null])
    })

    it('cascade complète group2+ordre+famille+cd_ref', async () => {
      mockQuery.mockResolvedValue({ rows: [] } as any)

      await GET(makeReq({ type: 'com', group2: 'Oiseaux', ordre: 'Passériformes', famille: 'Turdidae', cd_ref: '4587' }))

      const [, params] = mockQuery.mock.calls[0]
      expect(params).toEqual(['Oiseaux', 'Passériformes', 'Turdidae', 4587])
    })
  })

  describe('type=znieff (générique, sans typeVal)', () => {
    it('sans filtres — utilise web.observatoire_znieff et code_zone', async () => {
      mockQuery.mockResolvedValue({ rows: [{ code: 'Z80001', nb_obs: 200, nb_esp: 50 }] } as any)

      const res = await GET(makeReq({ type: 'znieff' }))
      expect(res.status).toBe(200)

      const [sql, params] = mockQuery.mock.calls[0]
      expect(sql).toContain('web.observatoire_znieff')
      expect(sql).toContain('code_zone')
      expect(params).toEqual([null, null, null, null])
    })

    it('group2 filtré sur znieff', async () => {
      mockQuery.mockResolvedValue({ rows: [] } as any)

      await GET(makeReq({ type: 'znieff', group2: 'Mammifères' }))

      const [sql, params] = mockQuery.mock.calls[0]
      expect(sql).toContain('group2_inpn')
      expect(params).toEqual(['Mammifères', null, null, null])
    })
  })

  describe('type=pnr (VM partagée avec typeVal discriminant)', () => {
    it('sans filtres — $1=PNR discriminant, $2/$3/$4/$5 null', async () => {
      mockQuery.mockResolvedValue({ rows: [] } as any)

      await GET(makeReq({ type: 'pnr' }))

      const [sql, params] = mockQuery.mock.calls[0]
      expect(sql).toContain('web.observatoire_protection')
      expect(sql).toContain('type_zone')
      // $1 = typeVal, $2-$5 = filtres taxo
      expect(params).toEqual(['PNR', null, null, null, null])
    })

    it('group2 sur pnr — $1=PNR, $2=group2, $3/$4/$5 null', async () => {
      mockQuery.mockResolvedValue({ rows: [] } as any)

      await GET(makeReq({ type: 'pnr', group2: 'Amphibiens' }))

      const [, params] = mockQuery.mock.calls[0]
      expect(params).toEqual(['PNR', 'Amphibiens', null, null, null])
    })
  })

  describe('cas limites', () => {
    it('type inconnu → 400', async () => {
      const res = await GET(makeReq({ type: 'inexistant' }))
      expect(res.status).toBe(400)
      attendreSeuleLaCarteDesTypes(mockQuery, 'inexistant')
    })

    it('ordre ignoré si group2 absent', async () => {
      mockQuery.mockResolvedValue({ rows: [] } as any)

      await GET(makeReq({ type: 'com', ordre: 'Passériformes' }))

      const [, params] = mockQuery.mock.calls[0]
      expect(params[0]).toBeNull() // group2
      expect(params[1]).toBeNull() // ordre (ignoré car group2 absent)
    })

    it('erreur DB → 500', async () => {
      mockQuery.mockRejectedValueOnce(new Error('DB down'))

      const res = await GET(makeReq({ type: 'com' }))
      expect(res.status).toBe(500)
    })

    it('cd_ref invalide (non numérique) → 400 (pas de query DB)', async () => {
      const res = await GET(makeReq({ type: 'com', group2: 'Oiseaux', ordre: 'Passériformes', famille: 'Turdidae', cd_ref: 'abc' }))
      expect(res.status).toBe(400)
      expect(mockQuery).not.toHaveBeenCalled()
    })

    it('cd_ref vide → ignoré (pas d\'erreur)', async () => {
      mockQuery.mockResolvedValue({ rows: [] } as any)

      await GET(makeReq({ type: 'com', group2: 'Oiseaux', ordre: 'Passériformes', famille: 'Turdidae', cd_ref: '' }))

      const [, params] = mockQuery.mock.calls[0]
      expect(params[3]).toBeNull()
    })
  })

  // ─── Filtre 1-dimension (story backlog-choropleth-a, AC5/AC6) ────────────────
  describe('filtre 1D ?rang=&valeur= (AC5)', () => {
    // Test PARAMÉTRIQUE des deux branches SQL (D6) : espèce = cd_ref_sp entier ; supra = lb_nom texte.
    const CASES: { rang: string; valeur: string; col: string; expected: string | number }[] = [
      { rang: 'espece', valeur: '60585', col: 'cd_ref_sp', expected: 60585 },
      { rang: 'famille', valeur: 'Canidae', col: 'famille', expected: 'Canidae' },
      { rang: 'ordre', valeur: 'Carnivora', col: 'ordre', expected: 'Carnivora' },
      { rang: 'classe', valeur: 'Mammalia', col: 'classe', expected: 'Mammalia' },
      { rang: 'groupe', valeur: 'Oiseaux', col: 'group2_inpn', expected: 'Oiseaux' },
    ]

    it.each(CASES)('rang=$rang → WHERE $col = $1 (com, valeur positionnelle)', async ({ rang, valeur, col, expected }) => {
      mockQuery.mockResolvedValue({ rows: [] } as any)
      await GET(makeReq({ type: 'com', rang, valeur }))
      const [sql, params] = mockQuery.mock.calls[0]
      expect(sql).toContain(`WHERE ${col} = $1`)
      // Pas d'interpolation de la valeur : la valeur voyage en paramètre positionnel.
      expect(sql).not.toContain(String(valeur))
      expect(params).toEqual([expected])
    })

    it('court-circuite l’ancien quadruplet : ?rang= présent ignore ?group2=', async () => {
      mockQuery.mockResolvedValue({ rows: [] } as any)
      await GET(makeReq({ type: 'com', rang: 'famille', valeur: 'Canidae', group2: 'Oiseaux' }))
      const [sql, params] = mockQuery.mock.calls[0]
      expect(sql).toContain('WHERE famille = $1')
      expect(sql).not.toContain('group2_inpn')
      expect(params).toEqual(['Canidae'])
    })

    it('pnr : discriminant $1 puis filtre 1D $2', async () => {
      mockQuery.mockResolvedValue({ rows: [] } as any)
      await GET(makeReq({ type: 'pnr', rang: 'famille', valeur: 'Canidae' }))
      const [sql, params] = mockQuery.mock.calls[0]
      expect(sql).toContain('type_zone = $1')
      expect(sql).toContain('famille = $2')
      expect(params).toEqual(['PNR', 'Canidae'])
    })

    it('rang inconnu (genre) → 400, aucune query', async () => {
      const res = await GET(makeReq({ type: 'com', rang: 'genre', valeur: 'Vulpes' }))
      expect(res.status).toBe(400)
      expect(mockQuery).not.toHaveBeenCalled()
    })

    it('rang=espece avec valeur non numérique → 400, aucune query', async () => {
      const res = await GET(makeReq({ type: 'com', rang: 'espece', valeur: 'abc' }))
      expect(res.status).toBe(400)
      expect(mockQuery).not.toHaveBeenCalled()
    })

    it('rang=espece avec valeur 0 (la fausse espèce du groupe NULL) → 400, aucune query (backlog-noms-fr-0)', async () => {
      const res = await GET(makeReq({ type: 'com', rang: 'espece', valeur: '0' }))
      expect(res.status).toBe(400)
      expect(mockQuery).not.toHaveBeenCalled()
    })

    it('?rang= vide → ignoré, chemin quadruplet legacy conservé (AC6)', async () => {
      mockQuery.mockResolvedValue({ rows: [] } as any)
      await GET(makeReq({ type: 'com', rang: '' }))
      const [sql, params] = mockQuery.mock.calls[0]
      // Chemin legacy byte-identique : les 4 clauses conditionnelles, params quadruplet.
      expect(sql).toContain('group2_inpn = $1')
      expect(params).toEqual([null, null, null, null])
    })
  })
})
