// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story 17-7 — route /api/especes/[cd_ref]/stats EN MODE FILTRÉ (Option C).
 *
 * Vérifie : clauses SQL conditionnelles + params positionnels (AC-7.4/7.12) ;
 * projections par surface (KPI = tous axes / annuel = set année exclu / pheno = mois
 * exclu, AC-7.7) ; résolution VM par type_lieu (AC-7.5) ; ETag + 304 (AC-7.10) ;
 * invariant URL nue = SQL byte-identique (AC-7.11).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// BAS-1 (correctif de revue adverse du 2026-09-03) — cette route consulte désormais
// `requetePorteUnPreview()` pour refuser d'écrire dans un cache PARTAGÉ quand la requête porte
// un preview. Le prédicat appelle `headers()`, qui lève hors contexte de requête : sous Vitest
// il n'y en a aucun, et c'est DÉLIBÉRÉ côté production (le `DynamicServerError` doit remonter,
// cf. `adminConfigEffective.ts`). On le rebranche donc sur « pas de preview » — le régime
// nominal, celui de 100 % des tenants —, sans rien changer au chemin exercé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
}))


vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { invalidateFicheConfigCache } from '@/lib/adminConfig'
import { GET as getStats } from '../[cd_ref]/stats/route'

const mockQuery = vi.mocked(pool.query)
beforeEach(() => {
  mockQuery.mockReset()
  // ⚠️ A7/D3 — le seuil tenant est CACHÉ : sans cache froid, la route ne l'émet que dans le
  // premier cas exécuté et la séquence de `mockResolvedValueOnce` se décale, silencieusement.
  invalidateFicheConfigCache()
})

const kpiRow = { nb_obs: '500', nb_communes: '12', an_min: 2000, an_max: 2024 }
// Story comptage 3 — sans lieu, le KPI filtré porte la somme distincte (sous-requête) ET la somme
// de zone (repli), et les séries vides retombent sur leur requête de zone : la séquence n'est plus
// fixe. Le mock répond donc SUR LE SQL ÉMIS, et l'ordre des quatre PREMIERS appels (KPI, phéno,
// annuel, an×mois) reste celui du `Promise.all`, que les assertions lisent.
const kpiDistinctRow = { nb_obs_distinct: '480', nb_obs_zone: '500', nb_communes: '12', an_min: 2000, an_max: 2024 }
function mockAll() {
  mockQuery.mockImplementation(async (sql: unknown) => {
    const q = String(sql)
    if (q.includes('AS nb_obs_distinct')) return { rows: [kpiDistinctRow] } as never
    if (q.includes('AS nb_communes')) return { rows: [kpiRow] } as never
    return { rows: [] } as never
  })
}
function call(qs: string, headers?: Record<string, string>) {
  return getStats(new Request(`http://localhost/api/especes/60630/stats${qs}`, { headers }), {
    params: Promise.resolve({ cd_ref: '60630' }),
  })
}

describe('especes/stats filtré — clauses + params (AC-7.4/7.12)', () => {
  it('?mois=5,6 → KPI clause mois en $2, params [cdRef, [5,6]]', async () => {
    mockAll()
    await call('?mois=5,6')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[0]
    expect(kpiSql).toContain('mois_obs = ANY($2::int[])')
    expect(kpiParams).toEqual([60630, [5, 6]])
  })

  it('pheno EXCLUT le mois (12 mois visibles) — pas de clause mois (AC-7.7)', async () => {
    mockAll()
    await call('?mois=5,6')
    const [phenoSql, phenoParams] = mockQuery.mock.calls[1]
    expect(phenoSql).not.toContain('mois_obs = ANY')
    expect(phenoParams).toEqual([60630])
  })

  it('annuel EXCLUT le SET année (garde la borne) — annees absent, borne présente (AC-7.7)', async () => {
    mockAll()
    await call('?annee_min=2010&annees=2018,2019')
    const [annuelSql, annuelParams] = mockQuery.mock.calls[2]
    expect(annuelSql).toContain('an_obs >= $2')
    expect(annuelSql).not.toContain('an_obs = ANY')
    expect(annuelParams).toEqual([60630, 2010])
  })

  it('KPI applique le SET année (intersection complète, AC-7.7)', async () => {
    mockAll()
    await call('?annees=2018,2019')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[0]
    expect(kpiSql).toContain('an_obs = ANY($2::int[])')
    expect(kpiParams).toEqual([60630, [2018, 2019]])
  })
})

describe('especes/stats filtré — résolution lieu (AC-7.5)', () => {
  it('?lieu=200000172&type_lieu=epci → VM observatoire_epci + code_zone en $2', async () => {
    mockAll()
    await call('?lieu=200000172&type_lieu=epci')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[0]
    expect(kpiSql).toContain('web.observatoire_epci')
    expect(kpiSql).toContain('code_zone = $2')
    expect(kpiSql).toContain('COUNT(DISTINCT code_zone)') // nb_communes sur la VM du lieu
    expect(kpiParams).toEqual([60630, '200000172'])
  })

  it('type_lieu invalide → fallback observatoire_commune, lieu ignoré (AC-7.5)', async () => {
    mockAll()
    await call('?lieu=200000172&type_lieu=pas-un-type')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[0]
    expect(kpiSql).toContain('web.observatoire_commune')
    expect(kpiSql).not.toContain('code_zone = $2')
    expect(kpiParams).toEqual([60630])
  })

  it('story filtres-especes-8 : plusieurs lieux d’un type → UNE VM, `= ANY($2::text[])`, codes en un paramètre (AC1, AC3)', async () => {
    mockAll()
    await call('?lieu=80021,80100,80001&type_lieu=com')
    const donnees = mockQuery.mock.calls.filter(([sql]) => String(sql).includes('observatoire_'))
    expect(donnees.length).toBeGreaterThanOrEqual(4) // KPI, phéno, annuel, an × mois
    for (const [sql, params] of donnees) {
      expect(String(sql)).toContain('web.observatoire_commune')
      expect(String(sql)).toContain('insee = ANY($2::text[])')
      expect(String(sql)).not.toContain('80100')
      expect(params).toEqual([60630, ['80021', '80100', '80001']])
    }
    // Somme de zone (Q3 option A) : jamais la VM de comptage distinct sous un lieu.
    for (const c of mockQuery.mock.calls) expect(String(c[0])).not.toMatch(/observatoire_espece_temporel/)
  })

  it('story filtres-especes-8 : un seul lieu → paramètres d’avant la story (instantané)', async () => {
    mockAll()
    await call('?lieu=80021&type_lieu=com')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[0]
    expect(kpiSql).toContain('insee = $2')
    expect(kpiSql).not.toContain('ANY($2::text[])')
    expect(kpiParams).toEqual([60630, '80021'])
  })

  it('story filtres-especes-8 : deux sélections de lieux distinctes → deux ETag', async () => {
    mockAll()
    const un = (await call('?lieu=80021&type_lieu=com')).headers.get('ETag')
    mockAll()
    const deux = (await call('?lieu=80021,80100&type_lieu=com')).headers.get('ETag')
    expect(un).toBeTruthy()
    expect(deux).not.toBe(un)
  })
})

describe('especes/stats filtré — ETag / 304 (AC-7.10) + non-régression (AC-7.11)', () => {
  it('URL nue → params [cdRef] (SQL byte-identique)', async () => {
    mockAll()
    await call('')
    expect(mockQuery.mock.calls[0][1]).toEqual([60630])
    expect(mockQuery.mock.calls[1][1]).toEqual([60630])
  })

  it('réponse porte un ETag ; If-None-Match correspondant → 304', async () => {
    mockAll()
    const res1 = await call('?mois=5')
    const etag = res1.headers.get('ETag')
    expect(etag).toBeTruthy()

    mockAll()
    const res2 = await call('?mois=5', { 'if-none-match': etag! })
    expect(res2.status).toBe(304)
  })
})

describe('especes/stats filtré — observations DISTINCTES sans lieu (story comptage 3, AC13/AC14)', () => {
  it('sans lieu : KPI = somme distincte (480), jamais la somme des communes (500) ; SQL sur la VM distincte', async () => {
    mockAll()
    const body = await (await call('?annee_min=2000')).json()
    expect(body.kpi.nb_obs).toBe(480)
    expect(body.kpi.nb_communes).toBe(12)
    const [kpiSql, kpiParams] = mockQuery.mock.calls[0]
    expect(kpiSql).toMatch(/observatoire_espece_temporel\b/)
    expect(kpiSql).toContain('t.an_obs >= $2')
    expect(kpiSql).toContain('an_obs >= $2') // clause de zone jumelle, même indice
    expect(kpiParams).toEqual([60630, 2000])
    for (const i of [1, 2, 3]) expect(String(mockQuery.mock.calls[i][0])).toMatch(/observatoire_espece_temporel\b/)
  })

  it('avec lieu : SQL inchangé, somme bornée à la zone (AC14)', async () => {
    mockAll()
    await call('?annee_min=2000&lieu=80021&type_lieu=com')
    for (const c of mockQuery.mock.calls) expect(String(c[0])).not.toMatch(/observatoire_espece_temporel/)
  })

  it('F1 — VM absente (42P01) : KPI de zone, 200, console.error qui nomme l’objet (AC15)', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockImplementation(async (sql: unknown) => {
      const q = String(sql)
      if (q.includes('observatoire_espece_temporel')) throw Object.assign(new Error('relation absente'), { code: '42P01' })
      if (q.includes('AS nb_communes')) return { rows: [kpiRow] } as never
      return { rows: [] } as never
    })
    const res = await call('?annee_min=2000')
    expect(res.status).toBe(200)
    expect((await res.json()).kpi.nb_obs).toBe(500)
    expect(err.mock.calls.map((c) => String(c[0])).join('\n')).toMatch(/comptage distinct.*42P01/)
    err.mockRestore()
  })

  it('F2 — colonne absente (42703) : même repli, jamais 500', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockImplementation(async (sql: unknown) => {
      const q = String(sql)
      if (q.includes('observatoire_espece_temporel')) throw Object.assign(new Error('colonne absente'), { code: '42703' })
      if (q.includes('AS nb_communes')) return { rows: [kpiRow] } as never
      return { rows: [] } as never
    })
    const res = await call('?mois=5')
    expect(res.status).toBe(200)
    expect((await res.json()).kpi.nb_obs).toBe(500)
    err.mockRestore()
  })

  it('VM vide pour l’espèce (sous-requête NULL) : somme de zone, jamais 0', async () => {
    mockQuery.mockImplementation(async (sql: unknown) => {
      const q = String(sql)
      if (q.includes('AS nb_obs_distinct')) return { rows: [{ ...kpiDistinctRow, nb_obs_distinct: null }] } as never
      return { rows: [] } as never
    })
    expect((await (await call('?annee_min=2000')).json()).kpi.nb_obs).toBe(500)
  })

  it('AC16 — l’ETag porte la sentinelle de sens : une réponse d’avant la story ne se ressert pas en 304', async () => {
    mockAll()
    const etag = (await call('?annee_min=2000')).headers.get('ETag')!
    const { buildAggregateETag } = await import('@/lib/cacheHeaders')
    // L'ETag qu'aurait émis la route AVANT la story, mêmes filtres et même KPI : sans sentinelle.
    const avant = buildAggregateETag(['cd_ref', 60630, '', 2000, null, '', null, null, '', '', '', 480])
    expect(etag).not.toBe(avant)
    mockAll()
    expect((await call('?annee_min=2000', { 'if-none-match': avant })).status).toBe(200)
  })
})
