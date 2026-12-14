// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests route — DÉGRADATION GRACIEUSE du comptage d'observations distinctes
 * (story `backlog-comptage-obs-distinctes-1-fiches`, D4 / AC14).
 *
 * ⛔ CE QUE CES TESTS PROTÈGENT : **un 0 affiché est un mensonge PIRE que le gonflement**.
 * Les deux VM de comptage distinct sont OPTIONNELLES (absentes sur toute instance `mdv`, et
 * absentes de `HEALTH_EXPECTED_VMS` par INV-005). Les deux modes d'échec sont distincts et
 * n'ont PAS la même cause :
 *   1. VM ABSENTE (`42P01`) — instance non seedée ⇒ la requête entière lève ;
 *   2. VM PRÉSENTE MAIS VIDE pour ce taxon (refresh en retard) ⇒ `SUM` sans ligne rend
 *      `NULL`, la requête RÉUSSIT, et c'est le cas le plus traître : rien ne lève, rien ne
 *      log, et un `COALESCE(…, 0)` mal placé afficherait « 0 observation » sur une fiche qui
 *      en a des dizaines de milliers.
 *
 * Dans les deux cas, le contrat est le COMPORTEMENT D'AVANT LA STORY : la somme de zone,
 * jamais un 500, jamais un 0.
 *
 * Mock `pool.query` (`vi.mock('@/lib/db')`) — les builders SQL tournent POUR DE VRAI, donc
 * l'aiguillage se fait sur le SQL réellement émis.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
}))

vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  const query = vi.fn()
  const queryWithTimeout = vi.fn((sql: unknown, params: unknown) => query(sql, params))
  return { ...reel, default: { query }, queryWithTimeout }
})
vi.mock('@/lib/adminConfig', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfig')>()),
  getDonneesVolumineusesThreshold: async () => 60000,
}))
vi.mock('@/lib/especeServerData', () => ({ getTaxonLbNom: vi.fn(async () => 'Aves') }))

import pool from '@/lib/db'
import { GET as GET_ESPECE } from '../especes/[cd_ref]/stats/route'
import { GET as GET_TAXON } from '../taxons/[rang]/[cd_ref]/stats/route'

const mockQuery = vi.mocked(pool.query)

/** Valeur historique (somme de RATTACHEMENTS) — ce qui doit ressortir en dégradé. */
const SOMME_ZONE = 105053

/** Une erreur PostgreSQL « relation inexistante », telle que la rend `pg`. */
const relationAbsente = () => Object.assign(new Error('relation does not exist'), { code: '42P01' })

const estRequeteComptageDistinct = (sql: string) =>
  sql.includes('observatoire_espece_temporel') || sql.includes('observatoire_taxon_temporel_distinct')

beforeEach(() => {
  mockQuery.mockReset()
})

describe('AC14 — fiche espèce : la VM de comptage manque', () => {
  it('VM ABSENTE (42P01) ⇒ somme de zone, 200, jamais 0', async () => {
    mockQuery.mockImplementation(async (sql: unknown) => {
      const texte = String(sql)
      if (estRequeteComptageDistinct(texte)) throw relationAbsente()
      // Requête historique sur la VM de zone.
      if (texte.includes('nb_communes')) {
        return { rows: [{ nb_obs: SOMME_ZONE, nb_communes: 3688, an_min: 1975, an_max: 2026 }] } as never
      }
      return { rows: [] } as never
    })

    const res = await GET_ESPECE(new Request('http://x/api/especes/4564/stats'), {
      params: Promise.resolve({ cd_ref: '4564' }),
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.kpi.nb_obs).toBe(SOMME_ZONE)
    expect(body.kpi.nb_obs).not.toBe(0)
    // `nb_communes` était DÉJÀ juste : il ne bouge pas, même en dégradé (AC8).
    expect(body.kpi.nb_communes).toBe(3688)
  })

  it('VM PRÉSENTE mais espèce absente (SUM ⇒ NULL) ⇒ somme de zone, jamais 0', async () => {
    // ⛔ Le cas traître : la requête RÉUSSIT. Rien ne lève, rien ne log.
    mockQuery.mockImplementation(async (sql: unknown) => {
      const texte = String(sql)
      if (estRequeteComptageDistinct(texte) && texte.includes('nb_communes')) {
        return {
          rows: [{ nb_obs_distinct: null, nb_obs_zone: SOMME_ZONE, nb_communes: 3688, an_min: 1975, an_max: 2026 }],
        } as never
      }
      return { rows: [] } as never
    })

    const res = await GET_ESPECE(new Request('http://x/api/especes/4564/stats'), {
      params: Promise.resolve({ cd_ref: '4564' }),
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.kpi.nb_obs).toBe(SOMME_ZONE)
    expect(body.kpi.nb_obs).not.toBe(0)
  })

  it('VM présente et peuplée ⇒ c’est la mesure DISTINCTE qui est servie', async () => {
    // Le pendant positif : sans lui, les deux tests ci-dessus resteraient verts sur un
    // câblage qui n'aurait JAMAIS lu la VM.
    mockQuery.mockImplementation(async (sql: unknown) => {
      const texte = String(sql)
      if (estRequeteComptageDistinct(texte) && texte.includes('nb_communes')) {
        return {
          rows: [{ nb_obs_distinct: 88375, nb_obs_zone: SOMME_ZONE, nb_communes: 3688, an_min: 1975, an_max: 2026 }],
        } as never
      }
      return { rows: [] } as never
    })

    const res = await GET_ESPECE(new Request('http://x/api/especes/4564/stats'), {
      params: Promise.resolve({ cd_ref: '4564' }),
    })
    const body = await res.json()
    expect(body.kpi.nb_obs).toBe(88375)
  })
})

describe('AC14 — fiche taxon : la VM de comptage manque', () => {
  it('VM ABSENTE (42P01) ⇒ repli live, 200, jamais 0', async () => {
    mockQuery.mockImplementation(async (sql: unknown) => {
      const texte = String(sql)
      if (estRequeteComptageDistinct(texte)) throw relationAbsente()
      if (texte.includes('nb_especes') && texte.includes('nb_zones')) {
        return {
          rows: [{ nb_obs: SOMME_ZONE, nb_especes: 50, nb_zones: 12, an_min: 1990, an_max: 2024 }],
        } as never
      }
      return { rows: [] } as never
    })

    const res = await GET_TAXON(new Request('http://x/api/taxons/classe/212/stats'), {
      params: Promise.resolve({ rang: 'classe', cd_ref: '212' }),
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.kpi.nb_obs).toBe(SOMME_ZONE)
    expect(body.kpi.nb_obs).not.toBe(0)
    // `nb_especes` est régi par INV-004 et était déjà juste : il ne bouge pas (AC12).
    expect(body.kpi.nb_especes).toBe(50)
  })

  it('VM PRÉSENTE mais taxon absent (SUM ⇒ NULL) ⇒ valeur de zone, jamais 0', async () => {
    mockQuery.mockImplementation(async (sql: unknown) => {
      const texte = String(sql)
      if (estRequeteComptageDistinct(texte) && texte.includes('nb_zones')) {
        return {
          rows: [
            {
              nb_obs_distinct: null,
              nb_obs_zone: SOMME_ZONE,
              nb_especes: 50,
              nb_zones: 12,
              an_min: 1990,
              an_max: 2024,
            },
          ],
        } as never
      }
      return { rows: [] } as never
    })

    const res = await GET_TAXON(new Request('http://x/api/taxons/classe/212/stats'), {
      params: Promise.resolve({ rang: 'classe', cd_ref: '212' }),
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.kpi.nb_obs).toBe(SOMME_ZONE)
    expect(body.kpi.nb_obs).not.toBe(0)
  })
})

// ⛔ INVERSÉ CONSCIEMMENT par la story `backlog-comptage-obs-distinctes-3-fiches-filtrees` (AC23).
// Le test d'origine affirmait « une URL filtrée n'interroge aucune des deux VM », au motif qu'elles
// droppent les axes que le re-fetch porte. C'était vrai de `observatoire_taxon_temporel_distinct`
// (grain rang), FAUX de `observatoire_espece_temporel` (grain cd_ref × an × mois) : jointe au
// catalogue, elle porte le mois, l'année, le cd_ref, le groupe et le sous-taxon. Seule la ZONE lui
// manque — et une somme bornée à une zone est exacte. D'où la règle nouvelle, en deux moitiés.
describe('Le chemin FILTRÉ lit les observations distinctes SANS lieu, la zone AVEC lieu (AC23, D4)', () => {
  it('sans lieu : la somme filtrée interroge la VM distincte jointe au catalogue', async () => {
    mockQuery.mockImplementation(async () => ({ rows: [] }) as never)
    await GET_ESPECE(new Request('http://x/api/especes/4564/stats?mois=3'), {
      params: Promise.resolve({ cd_ref: '4564' }),
    })
    const sqlEmis = mockQuery.mock.calls.map((c) => String(c[0]))
    const distinct = sqlEmis.filter((s) => s.includes('observatoire_espece_temporel'))
    expect(distinct.length).toBeGreaterThan(0)
    for (const sql of distinct) expect(sql).toMatch(/observatoire_especes_catalogue/)
    // ⚠️ Anti-tautologie : `…_temporel` est aussi un préfixe de `…_temporel_distinct`. La VM de rang
    // (qui drope le mois et le cd_ref) ne doit JAMAIS être lue sous un filtre.
    expect(sqlEmis.filter((s) => s.includes('observatoire_taxon_temporel_distinct'))).toEqual([])
  })

  it('avec lieu : aucune VM de comptage distinct, la somme reste bornée à la zone', async () => {
    mockQuery.mockImplementation(async () => ({ rows: [] }) as never)
    await GET_ESPECE(new Request('http://x/api/especes/4564/stats?mois=3&lieu=80021&type_lieu=com'), {
      params: Promise.resolve({ cd_ref: '4564' }),
    })
    const sqlEmis = mockQuery.mock.calls.map((c) => String(c[0]))
    expect(sqlEmis.length).toBeGreaterThan(0)
    expect(sqlEmis.filter(estRequeteComptageDistinct)).toEqual([])
  })
})
