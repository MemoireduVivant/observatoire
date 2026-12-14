// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story opt-in #1 — route /api/taxons/[rang]/[cd_ref]/stats : axes grain-ligne
 * (LR/statut → set cd_ref D-B, groupe, taxo). Honnêteté de bout en bout (AC5/AC6) +
 * non-régression byte-identique (AC4).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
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
vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn().mockResolvedValue([]) }))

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

function call(qs: string) {
  return getStats(new Request(`http://localhost/api/taxons/famille/60630/stats${qs}`), {
    params: Promise.resolve({ rang: 'famille', cd_ref: '60630' }),
  })
}

describe('taxons/stats — LR/statut → set cd_ref serveur (D-B, AC2)', () => {
  /** Filtré LR : lbNom, [résolveur: périmètre + statuts], puis Promise.all kpi/pheno/annuel/anMois. */
  function mockLrFiltered() {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never)            // 0 lbNom
      .mockResolvedValueOnce({ rows: [{ cd_ref: 100 }, { cd_ref: 200 }] } as never) // 1 périmètre
      .mockResolvedValueOnce({                                                       // 2 statuts BDC
        rows: [
          { cd_ref: 100, cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'x', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
          { cd_ref: 200, cd_type_statut: 'LRN', code_statut: 'EN', label_statut: 'x', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
        ],
      } as never)
      .mockResolvedValueOnce({ rows: [kpiRow] } as never)                            // 3 kpi (live)
      .mockResolvedValueOnce({ rows: [] } as never)                                  // 4 pheno
      .mockResolvedValueOnce({ rows: [] } as never)                                  // 5 annuel
      .mockResolvedValueOnce({ rows: [] } as never)                                  // 6 anMois
  }

  it('?liste_rouge=VU → KPI live filtré sur cd_ref = ANY (set passant [100])', async () => {
    mockLrFiltered()
    await call('?liste_rouge=VU')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[3]
    expect(kpiSql).toContain('cd_ref = ANY($2::int[])')
    expect(kpiSql).not.toContain('observatoire_taxon_rangs') // filtré ⇒ jamais la VM rangs
    expect(kpiParams).toEqual(['Paridae', [100]])
  })

  it('le set cd_ref est appliqué à TOUTES les surfaces (pheno/annuel/anMois)', async () => {
    mockLrFiltered()
    await call('?liste_rouge=VU')
    expect(mockQuery.mock.calls[4][0]).toContain('cd_ref = ANY') // pheno
    expect(mockQuery.mock.calls[5][0]).toContain('cd_ref = ANY') // annuel
    expect(mockQuery.mock.calls[6][0]).toContain('cd_ref = ANY') // anMois
  })

  it('set cd_ref TEMPOREL-INDÉPENDANT : LR + année posée → périmètre scope lieu seul (parité filteredCdRefs)', async () => {
    mockLrFiltered()
    await call('?liste_rouge=VU&annee_min=2020')
    // Le set de membership LR miroite `filteredCdRefs` client (tout le grain) : la requête
    // périmètre (call 1) ne porte QUE le périmètre $1, JAMAIS la borne année — sinon les
    // surfaces annuel (sans set année) / pheno (sans mois) sous-compteraient. Le temporel
    // est appliqué par chaque surface sur sa requête principale.
    const [perimSql, perimParams] = mockQuery.mock.calls[1]
    expect(perimParams).toEqual(['Paridae'])
    expect(perimSql).not.toContain('an_obs')
    // mais les surfaces principales gardent bien la borne année (kpi inclut le temporel)
    expect(mockQuery.mock.calls[3][0]).toContain('an_obs >= $')
  })

  it('set passant vide → cd_ref = ANY([]) (résultat vide honnête)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never)
      .mockResolvedValueOnce({ rows: [{ cd_ref: 100 }] } as never)
      .mockResolvedValueOnce({ rows: [ { cd_ref: 100, cd_type_statut: 'LRN', code_statut: 'EN', label_statut: 'x', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' } ] } as never)
      .mockResolvedValueOnce({ rows: [kpiRow] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
    await call('?liste_rouge=VU') // 100 est EN → ne passe pas VU → set vide
    expect(mockQuery.mock.calls[3][1]).toEqual(['Paridae', []])
  })
})

describe('taxons/stats — groupe / taxo (AC3) sans résolveur', () => {
  /**
   * Pas de LR/statut → pas de résolveur : lbNom puis les tâches. Story comptage 3 — sans lieu, les
   * séries lisent la VM distincte : elles sont NON vides ici (sinon chacune retomberait sur sa
   * requête de zone, et le décompte mesurerait le repli au lieu du chemin nominal).
   */
  function mockNoResolver() {
    mockQuery.mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never)
    mockQuery.mockImplementation(async (sql: unknown) => {
      const q = String(sql)
      if (q.includes('AS nb_obs_distinct')) return { rows: [{ ...kpiRow, nb_obs_distinct: '1', nb_obs_zone: '2' }] } as never
      if (q.includes('observatoire_espece_temporel')) return { rows: [{ an_obs: 2020, mois_obs: 5, nb_obs: '1', nb_especes: 1 }] } as never
      return { rows: [] } as never
    })
  }

  it('?groupe=Oiseaux → group2_inpn = ANY (pas de résolveur, 7 requêtes : lbNom + 5 tâches + seuil tenant)', async () => {
    mockNoResolver()
    await call('?groupe=Oiseaux')
    // +1 depuis story opt-in #2 : seuil tenant résolu après les tâches. ⚠️ Le « 6 » d'avant la story
    // mesurait un ÉCHEC : sa séquence de 5 mocks laissait la 5ᵉ tâche (`anMois`) lire `undefined`, la
    // route tombait en 500 avant de lire le seuil (sondé le 2026-09-30). 7 est le chemin nominal.
    expect(mockQuery).toHaveBeenCalledTimes(7)
    const [kpiSql, kpiParams] = mockQuery.mock.calls[1]
    expect(kpiSql).toContain('group2_inpn = ANY($2::text[])')
    expect(kpiParams).toEqual(['Paridae', ['Oiseaux']])
  })

  it('?taxo=Parus%20major&taxo_col=nom_valide → AND nom_valide = $N', async () => {
    mockNoResolver()
    await call('?taxo=Parus%20major&taxo_col=nom_valide')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[1]
    expect(kpiSql).toContain('AND nom_valide = $2')
    expect(kpiParams).toEqual(['Paridae', 'Parus major'])
  })

  it('?taxo=Passeriformes sans taxo_col → défaut sous-niveau du rang (famille→nom_valide)', async () => {
    mockNoResolver()
    await call('?taxo=Passeriformes')
    // rang=famille → sous-niveau immédiat = nom_valide (taxoSubgroupCol)
    expect(mockQuery.mock.calls[1][0]).toContain('AND nom_valide = $2')
  })
})

describe('taxons/stats — non-régression byte-identique (AC4)', () => {
  it('URL nue → KPI VM rangs (chemin non filtré), pas de cd_ref/group2 clause', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // lbNom
      .mockResolvedValueOnce({ rows: [kpiRow] } as never)                // kpi VM rangs
      .mockResolvedValueOnce({ rows: [] } as never)                      // pheno
      .mockResolvedValueOnce({ rows: [] } as never)                      // annuel
      .mockResolvedValueOnce({ rows: [] } as never)                      // anMois
    await call('')
    const [kpiSql] = mockQuery.mock.calls[1]
    expect(kpiSql).toContain('observatoire_taxon_rangs')
    expect(mockQuery.mock.calls[2][0]).not.toContain('cd_ref = ANY')
    expect(mockQuery.mock.calls[2][0]).not.toContain('group2_inpn = ANY')
  })
})
