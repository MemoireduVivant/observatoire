// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-fiche-espece-perimetre-sous-especes` : routes de la fiche espèce sous `sse=1`
 * (AC11, AC19, AC20, AC21).
 *
 * Le mock répond SUR LE SQL ÉMIS : la résolution du groupe (catalogue, `cd_ref_sp = $1`) rend deux
 * sous-espèces, tout le reste des lignes vides ou minimales. On vérifie le PRÉDICAT de périmètre et
 * le `$1` de chaque requête de données, pas les chiffres (la base les donne, cf. AC26).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() }, POOL_MAX: 5 }))

// Périmètre de règnes RÉGLABLE par test (AC21) : libre par défaut, restreint dans un cas.
let regnes: string[] = []
vi.mock('@/lib/perimetreRegnes', () => ({
  getPerimetreRegnes: async () => ({ regnes }),
  getPerimetreRegnesStored: async () => null,
  estPerimetreRestreint: (p: { regnes: string[] }) => p.regnes.length > 0,
  estRegneInclus: () => true,
  sqlFiltreRegne: (alias: string, n: number, p: { regnes: string[] }) =>
    p.regnes.length > 0 ? { clause: ` AND ${alias}.regne = ANY($${n}::text[])`, params: [[...p.regnes]] } : { clause: '', params: [] },
  sqlPerimetreRegne: () => ({ joins: '', clause: '', params: [] }),
  invalidatePerimetreRegnesCache: () => {},
  PERIMETRE_REGNES_DEFAUT: { regnes: [] },
}))

import pool from '@/lib/db'
import { invalidateFicheConfigCache } from '@/lib/adminConfig'
import { GET as getStats } from '../[cd_ref]/stats/route'
import { GET as getTerritoires } from '../[cd_ref]/territoires/route'
import { GET as getJournalier } from '../[cd_ref]/journalier/route'
import { GET as getMailles } from '../[cd_ref]/mailles/route'
import { GET as getPoints } from '../[cd_ref]/points/route'
import { GET as getObservations } from '../[cd_ref]/observations/route'
import { GET as getObsDistinctes } from '../[cd_ref]/obs-distinctes/route'
import { buildTaxonMaillesGpkgSql } from '@/lib/taxonStatsQueries'

const mockQuery = vi.mocked(pool.query)
const ESPECE = 3741
const GROUPE = [3741, 3744, 3745]

/** Le catalogue connaît deux sous-espèces de 3741 ; aucune pour une sous-espèce (D9). */
function mockBase(sousEspeces: number[] = [3744, 3745]) {
  mockQuery.mockImplementation(async (sql: unknown) => {
    const q = String(sql)
    if (q.includes('c.cd_ref_sp = $1')) return { rows: sousEspeces.map((cd_ref) => ({ cd_ref })) } as never
    if (q.includes('AS nb_obs_distinct')) return { rows: [{ nb_obs_distinct: '14732', nb_obs_zone: '18000', nb_communes: '2545', an_min: 1970, an_max: 2025 }] } as never
    if (q.includes('COUNT(*)::bigint AS count')) return { rows: [{ count: '10' }] } as never
    if (q.includes('AS nb_obs') && q.includes('observatoire_commune') && q.includes('COALESCE(SUM(nb_obs), 0)::bigint AS nb_obs\n')) return { rows: [{ nb_obs: '2' }] } as never
    return { rows: [] } as never
  })
}

const ctx = (cdRef = ESPECE) => ({ params: Promise.resolve({ cd_ref: String(cdRef) }) })
const req = (route: string, qs = '', cdRef = ESPECE) => new Request(`http://localhost/api/especes/${cdRef}/${route}/${qs}`)

/** Appels de DONNÉES (hors résolution du groupe et hors lecture de config). */
function appelsDonnees() {
  return mockQuery.mock.calls.filter(([sql]) => {
    const q = String(sql)
    return !q.includes('c.cd_ref_sp = $1') && !q.includes('admin_config')
  })
}

beforeEach(() => {
  mockQuery.mockReset()
  invalidateFicheConfigCache()
  regnes = []
})

describe('stats, `sse=1` : les quatre surfaces portent sur le GROUPE (AC8, AC11)', () => {
  it('défaut : aucune résolution de groupe, prédicat `cd_ref = $1`, `$1 = cd_ref` (byte-identique)', async () => {
    mockBase()
    await getStats(req('stats'), ctx())
    expect(mockQuery.mock.calls.some(([sql]) => String(sql).includes('c.cd_ref_sp = $1'))).toBe(false)
    for (const [sql, params] of appelsDonnees()) {
      expect(String(sql)).not.toContain('ANY($1::int[])')
      expect((params as unknown[])[0]).toBe(ESPECE)
    }
  })

  it('`sse=1` : résolution serveur puis `cd_ref = ANY($1::int[])` avec le groupe, dans CHAQUE requête', async () => {
    mockBase()
    const res = await getStats(req('stats', '?sse=1'), ctx())
    expect(res.status).toBe(200)
    const donnees = appelsDonnees()
    expect(donnees.length).toBeGreaterThanOrEqual(4)
    for (const [sql, params] of donnees) {
      expect(String(sql)).toContain('ANY($1::int[])')
      expect((params as unknown[])[0]).toEqual(GROUPE)
    }
  })

  it('KPI du groupe : `nb_communes` est un COUNT(DISTINCT insee) sur le GROUPE (jamais une somme)', async () => {
    mockBase()
    await getStats(req('stats', '?sse=1'), ctx())
    const kpi = appelsDonnees().find(([sql]) => String(sql).includes('AS nb_obs_distinct'))!
    expect(String(kpi[0])).toMatch(/COUNT\(DISTINCT insee\)[\s\S]*WHERE cd_ref = ANY\(\$1::int\[\]\)/)
  })

  it('`sse=1` + filtre sans lieu : le chemin distinct porte aussi le groupe', async () => {
    mockBase()
    await getStats(req('stats', '?sse=1&annee_min=2000'), ctx())
    for (const [sql, params] of appelsDonnees()) {
      expect(String(sql)).toContain('ANY($1::int[])')
      expect((params as unknown[])[0]).toEqual(GROUPE)
    }
  })

  it('AC19 : deux périmètres ⇒ deux ETag (même KPI servi)', async () => {
    mockBase()
    const seule = (await getStats(req('stats'), ctx())).headers.get('ETag')
    const groupe = (await getStats(req('stats', '?sse=1'), ctx())).headers.get('ETag')
    expect(seule).toBeTruthy()
    expect(groupe).toBeTruthy()
    expect(groupe).not.toBe(seule)
  })

  it('AC20 : un `cd_refs` forgé ne change pas le périmètre (le groupe vient du catalogue)', async () => {
    mockBase()
    await getStats(req('stats', '?sse=1&cd_refs=1,2,3'), ctx())
    for (const [, params] of appelsDonnees()) expect((params as unknown[])[0]).toEqual(GROUPE)
  })

  it('D9 / AC4 : fiche d’une sous-espèce, `sse=1` ignoré (groupe réduit à elle-même, SQL historique)', async () => {
    mockBase([])
    await getStats(req('stats', '?sse=1', 3745), ctx(3745))
    for (const [sql, params] of appelsDonnees()) {
      expect(String(sql)).not.toContain('ANY($1::int[])')
      expect((params as unknown[])[0]).toBe(3745)
    }
  })

  it('AC21 : périmètre de règnes appliqué à la résolution du groupe', async () => {
    regnes = ['Animalia']
    mockBase()
    await getStats(req('stats', '?sse=1'), ctx())
    const resolution = mockQuery.mock.calls.find(([sql]) => String(sql).includes('c.cd_ref_sp = $1'))!
    expect(String(resolution[0])).toContain('c.regne = ANY($2::text[])')
    expect(resolution[1]).toEqual([ESPECE, ['Animalia']])
  })

  it('catalogue absent (42P01) : espèce seule, jamais un 500', async () => {
    mockQuery.mockImplementation(async (sql: unknown) => {
      if (String(sql).includes('c.cd_ref_sp = $1')) throw Object.assign(new Error('absent'), { code: '42P01' })
      return { rows: [] } as never
    })
    const res = await getStats(req('stats', '?sse=1'), ctx())
    expect(res.status).toBe(200)
    for (const [, params] of appelsDonnees()) expect((params as unknown[])[0]).toBe(ESPECE)
  })
})

describe('territoires, journalier, carte, observations : `sse=1` (AC11)', () => {
  it('territoires : UNION cross-VM sur le groupe', async () => {
    mockBase()
    await getTerritoires(req('territoires', '?sse=1'), ctx())
    const donnees = appelsDonnees()
    expect(donnees.length).toBeGreaterThan(0)
    for (const [sql, params] of donnees) {
      expect(String(sql)).toContain('cd_ref = ANY($1::int[])')
      expect((params as unknown[])[0]).toEqual(GROUPE)
    }
  })

  it('territoires : défaut inchangé', async () => {
    mockBase()
    await getTerritoires(req('territoires'), ctx())
    for (const [sql, params] of appelsDonnees()) {
      expect(String(sql)).not.toContain('ANY($1::int[])')
      expect((params as unknown[])[0]).toBe(ESPECE)
    }
  })

  it('journalier : densité du groupe', async () => {
    mockBase()
    await getJournalier(req('journalier', '?sse=1'), ctx())
    const [sql, params] = appelsDonnees()[0]
    expect(String(sql)).toContain('cd_ref = ANY($1::int[])')
    expect((params as unknown[])[0]).toEqual(GROUPE)
  })

  it('mailles : carte du groupe, ETag distinct (AC19)', async () => {
    mockBase()
    const seule = await getMailles(req('mailles'), ctx())
    const groupe = await getMailles(req('mailles', '?sse=1'), ctx())
    const donnees = appelsDonnees()
    expect(String(donnees[donnees.length - 1][0])).toContain('cd_ref = ANY($1::int[])')
    expect((donnees[donnees.length - 1][1] as unknown[])[0]).toEqual(GROUPE)
    expect(groupe.headers.get('ETag')).not.toBe(seule.headers.get('ETag'))
  })

  it('points : `tref.cd_ref = ANY($1::int[])` (gn_synthese, double jointure conservée)', async () => {
    mockBase()
    await getPoints(req('points', '?sse=1'), ctx())
    const [sql, params] = appelsDonnees()[0]
    expect(String(sql)).toContain('tref.cd_ref = ANY($1::int[])')
    expect(String(sql)).toContain('JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref')
    expect((params as unknown[])[0]).toEqual(GROUPE)
  })

  it('observations : garde ET liste sur le groupe (AC12, côté serveur)', async () => {
    mockBase()
    await getObservations(req('observations', '?sse=1&limit=5'), ctx())
    const donnees = appelsDonnees()
    expect(donnees.length).toBe(2)
    for (const [sql, params] of donnees) {
      expect(String(sql)).toContain('cd_ref = ANY($1::int[])')
      expect((params as unknown[])[0]).toEqual(GROUPE)
    }
  })

  it('gpkg : le builder porte le groupe quand demandé, inchangé sinon', () => {
    expect(buildTaxonMaillesGpkgSql('m', 'g', 'cd_ref', true)).toContain('cd_ref = ANY($1::int[])')
    expect(buildTaxonMaillesGpkgSql('m', 'g', 'cd_ref')).toContain('WHERE cd_ref = $1\n')
  })
})

describe('obs-distinctes espèce (D4) : pastilles et matière distincte du groupe', () => {
  function mockFlux() {
    mockQuery.mockImplementation(async (sql: unknown) => {
      const q = String(sql)
      if (q.includes('c.cd_ref_sp = $1')) return { rows: [{ cd_ref: 3744 }, { cd_ref: 3745 }] } as never
      if (q.includes('WHERE c.cd_ref = ANY($1::int[])')) {
        return { rows: GROUPE.map((c) => ({ cd_ref: String(c), cd_ref_sp: '3741', nom_valide: `n${c}`, nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: 'Animalia' })) } as never
      }
      if (q.includes('nb_obs_distinct::bigint      AS nb_obs')) {
        return { rows: [{ cd_ref: '3741', an_obs: 2020, mois_obs: 5, nb_obs: '10' }, { cd_ref: '3745', an_obs: 2020, mois_obs: 5, nb_obs: '3' }] } as never
      }
      if (q.includes('SUM(nb_obs)::bigint          AS nb_obs')) return { rows: [] } as never
      return { rows: [] } as never
    })
  }

  it('`sse=1`, sans lieu : taxonomie + lignes distinctes du GROUPE (VM de comptage distinct)', async () => {
    mockFlux()
    const res = await getObsDistinctes(req('obs-distinctes', '?sse=1'), ctx())
    const body = await res.json()
    expect(Object.keys(body.taxons).sort()).toEqual(['3741', '3744', '3745'])
    expect(body.lignes).toEqual([['3741', 2020, 5, 10], ['3745', 2020, 5, 3]])
    const lignes = mockQuery.mock.calls.find(([sql]) => String(sql).includes('observatoire_espece_temporel'))!
    expect(lignes[1]).toEqual([GROUPE])
  })

  it('sans `sse` : l’espèce seule', async () => {
    mockFlux()
    await getObsDistinctes(req('obs-distinctes'), ctx())
    const lignes = mockQuery.mock.calls.find(([sql]) => String(sql).includes('observatoire_espece_temporel'))!
    expect(lignes[1]).toEqual([[ESPECE]])
  })

  it('avec un lieu : somme de la ZONE UNIQUE (VM du type), zone vide = mesure 0, pas indisponible', async () => {
    mockFlux()
    const res = await getObsDistinctes(req('obs-distinctes', '?sse=1&lieu=80182&type_lieu=com'), ctx())
    const body = await res.json()
    expect(body.indisponible).toBeUndefined()
    expect(body.lignes).toEqual([])
    const zone = mockQuery.mock.calls.find(([sql]) => String(sql).includes('GROUP BY cd_ref, an_obs, mois_obs'))!
    expect(String(zone[0])).toContain('observatoire_commune')
    expect(String(zone[0])).toContain('insee = $2')
    expect(zone[1]).toEqual([GROUPE, '80182'])
  })

  it('story filtres-especes-8 : plusieurs lieux d’un type ⇒ somme des zones, `= ANY($2::text[])` (AC3, AC4)', async () => {
    mockFlux()
    await getObsDistinctes(req('obs-distinctes', '?sse=1&lieu=80182,80021&type_lieu=com'), ctx())
    const zone = mockQuery.mock.calls.find(([sql]) => String(sql).includes('GROUP BY cd_ref, an_obs, mois_obs'))!
    expect(String(zone[0])).toContain('insee = ANY($2::text[])')
    expect(String(zone[0])).not.toContain('80182')
    expect(zone[1]).toEqual([GROUPE, ['80182', '80021']])
  })

  it('story filtres-especes-8 : plusieurs PNR ⇒ `ANY` + discriminant en `$3`', async () => {
    mockFlux()
    await getObsDistinctes(req('obs-distinctes', '?lieu=FR8000007,FR8000040&type_lieu=pnr'), ctx())
    const zone = mockQuery.mock.calls.find(([sql]) => String(sql).includes('GROUP BY cd_ref, an_obs, mois_obs'))!
    expect(String(zone[0])).toContain('code_zone = ANY($2::text[])')
    expect(String(zone[0])).toContain('type_zone = $3')
    expect(zone[1]).toEqual([[ESPECE], ['FR8000007', 'FR8000040'], 'PNR'])
  })

  it('VM de comptage distinct absente (42P01) : indisponible, jamais mis en cache', async () => {
    mockQuery.mockImplementation(async (sql: unknown) => {
      if (String(sql).includes('observatoire_espece_temporel')) throw Object.assign(new Error('absent'), { code: '42P01' })
      return { rows: [] } as never
    })
    const res = await getObsDistinctes(req('obs-distinctes', '?sse=1'), ctx())
    expect(res.status).toBe(200)
    expect((await res.json()).indisponible).toBe(true)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('AC19 : deux périmètres, deux ETag', async () => {
    mockFlux()
    const seule = (await getObsDistinctes(req('obs-distinctes'), ctx())).headers.get('ETag')
    const groupe = (await getObsDistinctes(req('obs-distinctes', '?sse=1'), ctx())).headers.get('ETag')
    expect(groupe).not.toBe(seule)
  })
})
