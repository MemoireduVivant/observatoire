// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — /api/choropleth/suggestions (GET), story backlog-choropleth-a.
 *
 * Couvre les 3 modes + le contrat multi-tenant :
 *  - DÉCOUVERTE (AC3) : q < 2 car ⇒ group2_inpn du TERRITOIRE (mirroir 1er select).
 *  - RECHERCHE (AC1/AC2) : espèces (fold cd_ref_sp, D4) + supra catégorisés/ordonnés.
 *  - DESCENTE (AC4) : ?parent=<rang>:<valeur> ⇒ enfants directs.
 *  - Fallback 42P01 ⇒ { categories: [] } (AC8, jamais 500).
 *  - Grain cd_ref_sp : la requête espèce FOLD par cd_ref_sp (une SSES + son espèce = 1 item).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { GET } from '../choropleth/suggestions/route'

const mockQuery = vi.mocked(pool.query)

const makeReq = (params: Record<string, string> = {}) => {
  const url = new URL('http://localhost/api/choropleth/suggestions')
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v))
  return new Request(url.toString())
}

/**
 * Aiguille les mocks selon le SQL (l'ordre Promise.all n'est pas garanti à lire).
 * ⚠️ `sql` coercé : vitest ré-invoque le mock SANS argument pendant ses cleanup hooks
 * (post-corps de test) — un `sql.includes` naïf planterait alors et ferait échouer le test.
 */
const routeMocks = (impl: { especes?: any[]; supra?: any[]; group2?: any[]; child?: any[] }) => {
  mockQuery.mockImplementation((sql: unknown) => {
    const s = typeof sql === 'string' ? sql : ''
    if (s.includes('GROUP BY cd_ref_sp')) return Promise.resolve({ rows: impl.especes ?? [] } as any)
    if (s.includes('UNION ALL')) return Promise.resolve({ rows: impl.supra ?? [] } as any)
    if (s.includes('DISTINCT group2_inpn')) return Promise.resolve({ rows: impl.group2 ?? [] } as any)
    return Promise.resolve({ rows: impl.child ?? [] } as any)
  })
}

/** Rejet borné aux vraies requêtes SQL (le cleanup-hook sans argument résout normalement). */
const rejectOnQuery = (err: unknown) => {
  mockQuery.mockImplementation((sql: unknown) =>
    typeof sql === 'string' ? Promise.reject(err) : Promise.resolve({ rows: [] } as any),
  )
}

beforeEach(() => mockQuery.mockReset())

describe('GET /api/choropleth/suggestions', () => {
  it('type inconnu → 400 (pas de query)', async () => {
    const res = await GET(makeReq({ type: 'inexistant', q: 'renard' }))
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  describe('DÉCOUVERTE (AC3) — q < 2 car', () => {
    it('q vide ⇒ group2_inpn du territoire (une seule catégorie « groupe »)', async () => {
      routeMocks({ group2: [{ value: 'Oiseaux' }, { value: 'Mammifères' }] })
      const res = await GET(makeReq({ type: 'com' }))
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.categories).toHaveLength(1)
      expect(data.categories[0].rang).toBe('groupe')
      expect(data.categories[0].items).toEqual([
        { id: 'Oiseaux', label: 'Oiseaux' },
        { id: 'Mammifères', label: 'Mammifères' },
      ])
      const [sql] = mockQuery.mock.calls[0]
      expect(sql).toContain('web.observatoire_commune')
      expect(sql).toContain('DISTINCT group2_inpn')
    })

    it('q = 1 car ⇒ toujours découverte (pas recherche)', async () => {
      routeMocks({ group2: [{ value: 'Oiseaux' }] })
      const res = await GET(makeReq({ type: 'com', q: 'a' }))
      const data = await res.json()
      expect(data.categories[0].rang).toBe('groupe')
    })

    it('pnr ⇒ discriminant type_zone en $1', async () => {
      routeMocks({ group2: [] })
      await GET(makeReq({ type: 'pnr' }))
      const [sql, params] = mockQuery.mock.calls[0]
      expect(sql).toContain('web.observatoire_protection')
      expect(sql).toContain('type_zone')
      expect(params).toEqual(['PNR'])
    })
  })

  describe('RECHERCHE (AC1/AC2) — q ≥ 2 car', () => {
    it('saisie démesurée : le motif passé à la base est borné', async () => {
      // Le motif est comparé à chaque ligne du catalogue, plusieurs fois : son coût suit sa longueur.
      routeMocks({ especes: [], supra: [] })
      await GET(makeReq({ type: 'com', q: 'a'.repeat(5_000) }))
      for (const [, params] of mockQuery.mock.calls) {
        const motif = (params as unknown[])[0]
        if (typeof motif === 'string') expect(motif.length).toBeLessThanOrEqual(102)
      }
      expect(mockQuery).toHaveBeenCalled()
    })

    it('jokers de la saisie : cherchés comme des caractères, jamais comme des jokers', async () => {
      routeMocks({ especes: [], supra: [] })
      await GET(makeReq({ type: 'com', q: 'ab%_c' }))
      const motifs = mockQuery.mock.calls.map((c) => (c[1] as unknown[])[0]).filter((m) => typeof m === 'string')
      expect(motifs.length).toBeGreaterThan(0)
      for (const motif of motifs) expect(motif).toBe('%ab\\%\\_c%')
    })

    it('catégorise espèces + supra, ordre déterministe (espece avant famille)', async () => {
      routeMocks({
        especes: [{ id: 60585, label: 'Vulpes vulpes', vern: 'Renard roux', parent: 'Canidae', nb_obs: 900 }],
        supra: [{ rang: 'famille', label: 'Canidae', parent: 'Carnivora', nb_obs: 900 }],
      })
      const res = await GET(makeReq({ type: 'com', q: 'canidae' }))
      const data = await res.json()
      expect(data.categories.map((c: any) => c.rang)).toEqual(['espece', 'famille'])
      expect(data.categories[0].items[0]).toEqual({
        id: 60585,
        label: 'Vulpes vulpes',
        vern: 'Renard roux',
        parent: 'Canidae',
      })
      // AC2 — l'item famille porte son parent (homonymie inter-rang lisible côté donnée).
      expect(data.categories[1].items[0]).toEqual({ id: 'Canidae', label: 'Canidae', parent: 'Carnivora' })
    })

    it('grain cd_ref_sp (D4) : la requête espèce FOLD par cd_ref_sp via représentant', async () => {
      routeMocks({ especes: [], supra: [] })
      await GET(makeReq({ type: 'com', q: 'vulpes' }))
      const espSql = mockQuery.mock.calls.map((c) => c[0] as string).find((s) => s.includes('GROUP BY cd_ref_sp'))!
      expect(espSql).toBeDefined()
      expect(espSql).toContain('cd_ref_sp::int AS id')
      // règle du représentant byte-identique à buildTaxonEspecesSql (cd_ref = cd_ref_sp d'abord)
      expect(espSql).toContain('ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC')
      // ILIKE sans accents sur les 3 colonnes de nom, valeur en paramètre positionnel
      expect(espSql).toContain('unaccent(nom_valide) ILIKE unaccent($1)')
      const [, params] = mockQuery.mock.calls.find((c) => (c[0] as string).includes('GROUP BY cd_ref_sp'))!
      // backlog-noms-fr-2 : $2 = cd_ref des surcharges éditoriales qui contiennent la saisie (D-N3).
      expect(params).toEqual(['%vulpes%', []])
      expect(espSql).toContain('cd_ref_sp = ANY($2::int[])')
    })

    it('recherche d’espèces insensible aux accents : unaccent sur les 3 colonnes de nom, saisie inchangée en $1 (backlog-noms-fr-4, suite 2)', async () => {
      routeMocks({ especes: [], supra: [] })
      await GET(makeReq({ type: 'com', q: 'pieride du ner' }))
      const [espSql, params] = mockQuery.mock.calls.find((c) => (c[0] as string).includes('GROUP BY cd_ref_sp'))! as [string, unknown[]]
      expect(espSql).toContain('unaccent(nom_valide) ILIKE unaccent($1)')
      expect(espSql).toContain('unaccent(nom_complet) ILIKE unaccent($1)')
      expect(espSql).toContain('unaccent(nom_vern) ILIKE unaccent($1)')
      expect(params).toEqual(['%pieride du ner%', []])
    })

    it('base sans unaccent (42883, base mdv) ⇒ rejoue la recherche sensible aux accents, jamais un 500', async () => {
      mockQuery.mockImplementation((sql: unknown) => {
        const s = typeof sql === 'string' ? sql : ''
        if (s.includes('unaccent(')) return Promise.reject(Object.assign(new Error('function unaccent(text) does not exist'), { code: '42883' }))
        if (s.includes('GROUP BY cd_ref_sp')) {
          return Promise.resolve({ rows: [{ id: 60585, label: 'Vulpes vulpes', vern: 'Renard roux', parent: 'Canidae', nb_obs: 12 }] } as any)
        }
        return Promise.resolve({ rows: [] } as any)
      })
      const res = await GET(makeReq({ type: 'com', q: 'renard' }))
      expect(res.status).toBe(200)
      const { categories } = await res.json()
      expect(categories.map((c: { rang: string }) => c.rang)).toEqual(['espece'])
      const rejouee = mockQuery.mock.calls.map((c) => c[0] as string).find((s) => s.includes('GROUP BY cd_ref_sp') && !s.includes('unaccent('))!
      expect(rejouee).toContain('nom_vern ILIKE $1')
      const [, params] = mockQuery.mock.calls.find((c) => c[0] === rejouee)!
      expect(params).toEqual(['%renard%', []])
    })

    it('une autre erreur de la recherche unaccent (57014) n’est PAS rejouée sans accents : elle remonte au handler, 500', async () => {
      mockQuery.mockImplementation((sql: unknown) => {
        const s = typeof sql === 'string' ? sql : ''
        if (s.includes('unaccent(')) return Promise.reject(Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' }))
        return Promise.resolve({ rows: [] } as any)
      })
      const res = await GET(makeReq({ type: 'com', q: 'renard' }))
      expect(res.status).toBe(500)
      const sansUnaccent = mockQuery.mock.calls.map((c) => c[0] as string).filter((s) => s.includes('GROUP BY cd_ref_sp') && !s.includes('unaccent('))
      expect(sansUnaccent).toEqual([])
    })

    it('supra cherché AUSSI par son nom français : un tableau de latins par rang, en paramètre positionnel (D2-3)', async () => {
      routeMocks({ especes: [], supra: [] })
      await GET(makeReq({ type: 'com', q: 'amphibiens' }))
      const [sql, params] = mockQuery.mock.calls.find((c) => (c[0] as string).includes('UNION ALL'))!
      // Un paramètre par rang (famille, ordre, classe, phylum, règne), après le ILIKE.
      for (const n of [2, 3, 4, 5, 6]) expect(sql).toContain(`= ANY($${n}::text[])`)
      expect(params![0]).toBe('%amphibiens%')
      expect((params as unknown[]).slice(1).every(Array.isArray)).toBe(true)
      expect((params as string[][])[3]).toEqual(['Amphibia']) // rang classe
      // Jamais un nom latin interpolé dans la chaîne SQL.
      expect(sql).not.toContain('Amphibia')
    })

    it('« oiseau » trouve Aves au rang classe', async () => {
      routeMocks({ especes: [], supra: [] })
      await GET(makeReq({ type: 'com', q: 'oiseau' }))
      const [, params] = mockQuery.mock.calls.find((c) => (c[0] as string).includes('UNION ALL'))!
      expect((params as string[][])[3]).toEqual(['Aves'])
    })

    it('groupe NULL exclu (backlog-noms-fr-0) : la liste d’espèces ne contient que des espèces', async () => {
      // `cd_ref_sp` NULL = « ce taxon n'est pas une espèce » : sans le filtre, les lignes
      // non-espèce du catalogue formaient une fausse espèce (la classe Amphibia, id 0).
      routeMocks({ especes: [], supra: [] })
      await GET(makeReq({ type: 'com', q: 'amphibi' }))
      const espSql = mockQuery.mock.calls.map((c) => c[0] as string).find((s) => s.includes('GROUP BY cd_ref_sp'))!
      expect(espSql).toContain('cd_ref_sp IS NOT NULL')
    })

    it('une ligne au cd_ref_sp NULL qui arriverait quand même n’est jamais servie avec id 0', async () => {
      routeMocks({
        especes: [
          { id: null, label: 'Amphibia', vern: 'Amphibiens, batraciens', parent: null, nb_obs: 900 },
          { id: 3443, label: 'Succinea putris', vern: 'Ambrette amphibie', parent: 'Succineidae', nb_obs: 12 },
        ],
        supra: [],
      })
      const res = await GET(makeReq({ type: 'com', q: 'amphibi' }))
      const data = await res.json()
      expect(data.categories[0].rang).toBe('espece')
      expect(data.categories[0].items.map((i: { id: number }) => i.id)).toEqual([3443])
    })

    it('catégorie vide non émise (aucune espèce ⇒ pas de catégorie espece)', async () => {
      routeMocks({ especes: [], supra: [{ rang: 'regne', label: 'Animalia', parent: null, nb_obs: 5 }] })
      const res = await GET(makeReq({ type: 'com', q: 'animalia' }))
      const data = await res.json()
      expect(data.categories.map((c: any) => c.rang)).toEqual(['regne'])
      expect(data.categories[0].items[0]).toEqual({ id: 'Animalia', label: 'Animalia', parent: null })
    })
  })

  describe('DESCENTE (AC4) — ?parent=<rang>:<valeur>', () => {
    it('parent=famille:Canidae ⇒ espèces enfants (WHERE famille = $1)', async () => {
      routeMocks({ child: [{ id: 60585, label: 'Vulpes vulpes', vern: 'Renard roux', parent: 'Canidae', nb_obs: 900 }] })
      const res = await GET(makeReq({ type: 'com', parent: 'famille:Canidae' }))
      const data = await res.json()
      expect(data.categories).toHaveLength(1)
      expect(data.categories[0].rang).toBe('espece')
      const espCall = mockQuery.mock.calls.find((c) => (c[0] as string).includes('GROUP BY cd_ref_sp'))!
      expect(espCall[0]).toContain('WHERE famille = $1')
      // backlog-noms-fr-0 : la descente exclut aussi le groupe NULL (non-espèces d'une famille).
      expect(espCall[0]).toContain('cd_ref_sp IS NOT NULL')
      expect(espCall[1]).toEqual(['Canidae'])
    })

    it('parent=classe:Aves ⇒ ordres enfants (child = ordre)', async () => {
      routeMocks({ child: [{ label: 'Passériformes', nb_obs: 1000 }] })
      const res = await GET(makeReq({ type: 'com', parent: 'classe:Aves' }))
      const data = await res.json()
      expect(data.categories[0].rang).toBe('ordre')
      expect(data.categories[0].items[0]).toEqual({ id: 'Passériformes', label: 'Passériformes', parent: 'Aves' })
      const [sql, params] = mockQuery.mock.calls[0]
      expect(sql).toContain('WHERE classe = $1')
      expect(sql).toContain('ordre') // childCol
      expect(params).toEqual(['Aves'])
    })

    it('parent=espece:60585 ⇒ feuille, aucune query, categories vides', async () => {
      routeMocks({})
      const res = await GET(makeReq({ type: 'com', parent: 'espece:60585' }))
      const data = await res.json()
      expect(data.categories).toEqual([])
      expect(mockQuery).not.toHaveBeenCalled()
    })

    it('parent rang inconnu ⇒ categories vides (pas 400 : exploration)', async () => {
      routeMocks({})
      const res = await GET(makeReq({ type: 'com', parent: 'genre:Vulpes' }))
      expect(res.status).toBe(200)
      expect((await res.json()).categories).toEqual([])
      expect(mockQuery).not.toHaveBeenCalled()
    })

    it('parent malformé (sans « : ») ⇒ categories vides', async () => {
      routeMocks({})
      const res = await GET(makeReq({ type: 'com', parent: 'famille' }))
      expect((await res.json()).categories).toEqual([])
      expect(mockQuery).not.toHaveBeenCalled()
    })
  })

  describe('multi-tenant (AC8)', () => {
    it('42P01 (catalogue absent) ⇒ { categories: [] }, jamais 500', async () => {
      rejectOnQuery(Object.assign(new Error('relation absente'), { code: '42P01' }))
      const res = await GET(makeReq({ type: 'com', q: 'renard' }))
      expect(res.status).toBe(200)
      expect((await res.json()).categories).toEqual([])
    })

    it('42703 (catalogue d’avant le lot comptage) ⇒ rejoue avec la somme de zone, jamais une liste vide', async () => {
      // Une VM d'ancien schéma n'a pas `nb_obs_distinct` : la recherche marchait avant le lot,
      // elle doit continuer de marcher entre le déploiement et la bascule (revue adverse, 2026-09-29).
      mockQuery.mockImplementation((sql: unknown) => {
        const s = typeof sql === 'string' ? sql : ''
        if (s.includes('nb_obs_distinct')) return Promise.reject(Object.assign(new Error('colonne absente'), { code: '42703' }))
        if (s.includes('GROUP BY cd_ref_sp')) {
          return Promise.resolve({ rows: [{ id: 60585, label: 'Vulpes vulpes', vern: 'Renard roux', parent: 'Canidae', nb_obs: 12 }] } as any)
        }
        return Promise.resolve({ rows: [] } as any)
      })
      const res = await GET(makeReq({ type: 'com', q: 'renard' }))
      expect(res.status).toBe(200)
      const { categories } = await res.json()
      expect(categories.map((c: { rang: string }) => c.rang)).toEqual(['espece'])
      const rejoues = mockQuery.mock.calls.map((c) => c[0] as string).filter((s) => typeof s === 'string' && !s.includes('nb_obs_distinct'))
      expect(rejoues.length).toBeGreaterThan(0)
      expect(rejoues.every((s) => s.includes('SUM(nb_obs)'))).toBe(true)
    })

    it('erreur DB générique ⇒ 500', async () => {
      rejectOnQuery(new Error('DB down'))
      const res = await GET(makeReq({ type: 'com', q: 'renard' }))
      expect(res.status).toBe(500)
    })
  })
})
