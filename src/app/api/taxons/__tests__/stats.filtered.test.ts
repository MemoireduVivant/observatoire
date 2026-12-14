// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story 17-7 — route /api/taxons/[rang]/[cd_ref]/stats EN MODE FILTRÉ.
 *
 * Vérifie : KPI filtré = TOUJOURS live `buildTaxonKpiSql` (JAMAIS la VM rangs, AC-7.4) ;
 * clauses + params positionnels ; projections par surface (AC-7.7) ; lieu pnr →
 * discriminant type_zone (AC-7.5). L'ordre des appels diffère du non-filtré : pas de
 * lookup VM rangs préalable (KPI live direct dans le Promise.all).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// `requetePorteUnPreview()` appelle `headers()`, qui lève hors requête : on le rebranche sur « pas
// de preview », le régime nominal (même mock que les autres tests de routes de fiche).
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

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

// ⚠️ A7 — `importOriginal` plutôt qu'un mock nu : la route lit désormais `POOL_MAX` (budget de
// clients du pool, story `backlog-perf-budget-clients-pool`). Un mock qui ne rend que `default`
// fait échouer le fichier ENTIER à l'import, et recopier la constante ici en ferait une seconde
// vérité qui ne suivrait pas le jour où `max` bougera.
vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  // story opt-in #3 : queryWithTimeout (re-fetch filtré) délègue au MÊME mock query → l'ordre
  // des appels et la séquence mockResolvedValueOnce restent inchangés.
  const query = vi.fn()
  return { ...reel, default: { query }, queryWithTimeout: (s: unknown, p: unknown) => query(s, p) }
})

import pool from '@/lib/db'
import { invalidateFicheConfigCache } from '@/lib/adminConfig'
import { GET as getStats } from '../[rang]/[cd_ref]/stats/route'

const mockQuery = vi.mocked(pool.query)
beforeEach(() => {
  mockQuery.mockReset()
  // ⚠️ A7/D3 — le seuil tenant est CACHÉ : sans cache froid, la route ne l'émet que dans le
  // premier cas exécuté et la séquence de `mockResolvedValueOnce` se décale, silencieusement.
  invalidateFicheConfigCache()
})

const kpiRow = { nb_obs: '90000', nb_especes: '120', nb_zones: '400', an_min: 1990, an_max: 2024 }

/**
 * Filtré : [0] getTaxonLbNom, puis les tâches [1] kpi [2] pheno [3] annuel [4] decouvertes [5] anMois.
 * Story comptage 3 — sans lieu, KPI / phéno / annuel / an×mois lisent la VM distincte : le mock
 * répond SUR LE SQL, et les séries distinctes sont NON vides (sinon chaque série retomberait sur sa
 * requête de zone et le décompte mesurerait le repli, pas le chemin nominal).
 */
const kpiDistinctRow = { nb_obs_distinct: '70000', nb_obs_zone: '90000', nb_especes: '120', nb_zones: '400', an_min: 1990, an_max: 2024 }
const serieDistincte = [{ an_obs: 2020, mois_obs: 5, nb_obs: '1', nb_especes: 1 }]
function mockFiltered() {
  mockQuery.mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never)
  mockQuery.mockImplementation(async (sql: unknown) => {
    const q = String(sql)
    if (q.includes('AS nb_obs_distinct')) return { rows: [kpiDistinctRow] } as never
    if (q.includes('observatoire_espece_temporel')) return { rows: serieDistincte } as never
    if (q.includes('AS nb_zones')) return { rows: [kpiRow] } as never
    return { rows: [] } as never
  })
}
function call(rang: string, cdRef: string, qs: string) {
  return getStats(new Request(`http://localhost/api/taxons/${rang}/${cdRef}/stats${qs}`), {
    params: Promise.resolve({ rang, cd_ref: cdRef }),
  })
}

describe('taxons/stats filtré — KPI live forcé (AC-7.4)', () => {
  it('?mois=5 → KPI live observatoire_commune (jamais la VM rangs)', async () => {
    mockFiltered()
    await call('famille', '60630', '?mois=5')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[1]
    // KPI live (COUNT DISTINCT cd_ref_sp, [20-2b]) avec clause mois — PAS le lookup VM rangs.
    expect(kpiSql).toContain('web.observatoire_commune')
    expect(kpiSql).toContain('COUNT(DISTINCT cd_ref_sp)')
    expect(kpiSql).not.toContain('observatoire_taxon_rangs')
    expect(kpiSql).toContain('mois_obs = ANY($2::int[])')
    expect(kpiParams).toEqual(['Paridae', [5]])
  })

  it('5 requêtes d\'agrégation + lb_nom + seuil tenant (pas de lookup VM rangs préalable)', async () => {
    mockFiltered()
    await call('famille', '60630', '?mois=5')
    // lbNom + 5 tâches + seuil tenant = 7, chemin nominal. ⚠️ Le « 6 » d'avant la story mesurait un
    // ÉCHEC : sa séquence de 5 mocks laissait la 5ᵉ tâche lire `undefined`, la route tombait en 500
    // avant de lire le seuil (même constat que `stats.grainaxes.test.ts`, sondé le 2026-09-30).
    expect(mockQuery).toHaveBeenCalledTimes(7)
  })

  it('story comptage 3 — sans lieu : KPI = somme distincte, SQL de rang sur le catalogue', async () => {
    mockFiltered()
    const body = await (await call('famille', '60630', '?annee_min=2000')).json()
    expect(body.kpi.nb_obs).toBe(70000)
    expect(body.kpi.nb_especes).toBe(120)
    expect(body.kpi.nb_zones).toBe(400)
    const [kpiSql, kpiParams] = mockQuery.mock.calls[1]
    expect(kpiSql).toMatch(/observatoire_espece_temporel\b/)
    expect(kpiSql).toContain('c.famille = $1')
    expect(kpiParams).toEqual(['Paridae', 2000])
    // La VM de rang ne porte pas le filtre : jamais lue sous un filtre (anti-tautologie de préfixe).
    for (const c of mockQuery.mock.calls) expect(String(c[0])).not.toMatch(/observatoire_taxon_temporel_distinct/)
  })

  it('story comptage 3 — avec lieu : aucune VM de comptage distinct (somme de zone exacte)', async () => {
    mockFiltered()
    await call('famille', '60630', '?annee_min=2000&lieu=80021&type_lieu=com')
    for (const c of mockQuery.mock.calls) expect(String(c[0])).not.toMatch(/observatoire_espece_temporel/)
  })
})

describe('taxons/stats filtré — projections + lieu (AC-7.5/7.7)', () => {
  it('pheno EXCLUT le mois ; annuel EXCLUT le set année', async () => {
    mockFiltered()
    await call('famille', '60630', '?mois=5&annees=2018')
    const [phenoSql] = mockQuery.mock.calls[2]
    expect(phenoSql).not.toContain('mois_obs = ANY')
    const [annuelSql] = mockQuery.mock.calls[3]
    expect(annuelSql).not.toContain('an_obs = ANY')
  })

  it('lieu pnr → VM observatoire_protection + discriminant type_zone', async () => {
    mockFiltered()
    await call('famille', '60630', '?lieu=FR8000007&type_lieu=pnr')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[1]
    expect(kpiSql).toContain('web.observatoire_protection')
    expect(kpiSql).toContain('code_zone = $2')
    expect(kpiSql).toContain('type_zone = $3')
    expect(kpiParams).toEqual(['Paridae', 'FR8000007', 'PNR'])
  })

  it('story filtres-especes-8 : plusieurs PNR → `ANY($2::text[])` + discriminant `$3`, espèces en COUNT(DISTINCT) (AC3, AC5)', async () => {
    mockFiltered()
    await call('famille', '60630', '?lieu=FR8000007,FR8000040&type_lieu=pnr')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[1]
    expect(kpiSql).toContain('web.observatoire_protection')
    expect(kpiSql).toContain('code_zone = ANY($2::text[])')
    expect(kpiSql).toContain('type_zone = $3')
    expect(kpiSql).toContain('COUNT(DISTINCT cd_ref_sp)')
    expect(kpiParams).toEqual(['Paridae', ['FR8000007', 'FR8000040'], 'PNR'])
  })
})
