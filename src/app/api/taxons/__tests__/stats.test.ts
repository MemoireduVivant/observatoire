// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC8 — route /api/taxons/[rang]/[cd_ref]/stats (Story 9-4).
 *
 * Mock `pool.query` via `vi.mock('@/lib/db')`. Vérifie validation rang + cd_ref,
 * résolution serveur du lb_nom, clause de périmètre whitelistée (`${whereCol}`),
 * KPI `nb_especes`, multi-tenant `vm()`, et `typeVal` positionnel pour pnr/rnn.
 *
 * Ordre des appels pool.query (chemin froid VM-first, backlog-perf-fiche-taxon T1/T2) : [0] getTaxonLbNom,
 * [1] kpi (lookup VM observatoire_taxon_rangs — Plan C story prep-postepic9-1),
 * [2] pheno (VM de comptage distinct observatoire_taxon_temporel_distinct), [3] annuel (VM species observatoire_taxon_especes),
 * [4] decouvertes (VM species), [5] anMois (VM coarse) — tous en params [rang, nom_taxon]. Si une VM
 * renvoie 0 ligne ou échoue (42P01/42703), un appel supplémentaire (live commune, params [lbNom, …])
 * prend le relais en fin de Promise.all ; annuel/decouvertes/anMois dégradent à [] si le live échoue
 * aussi (coldVmFirstRowsGraceful). Le lookup KPI a de même son fallback live.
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
  getPerimetrePrevisualise: async () => null,
}))


// ⚠️ A7 — `importOriginal` plutôt qu'un mock nu : la route lit désormais `POOL_MAX` (budget de
// clients du pool, story `backlog-perf-budget-clients-pool`). Un mock qui ne rend que `default`
// fait échouer le fichier ENTIER à l'import, et recopier la constante ici en ferait une seconde
// vérité qui ne suivrait pas le jour où `max` bougera.
vi.mock('@/lib/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/db')>()),
  default: { query: vi.fn() },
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


import pool from '@/lib/db'
import { invalidateFicheConfigCache } from '@/lib/adminConfig'
import { GET as getStats } from '../[rang]/[cd_ref]/stats/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
  // ⚠️ A7/D3 — `getDonneesVolumineusesThreshold()` est CACHÉ (TTL de process + dédup en vol)
  // depuis `backlog-perf-budget-clients-pool` : c'est ce qui a retiré le cinquième client du
  // pool sur le chemin nominal des fiches. Corollaire pour CE fichier : sans cette remise à
  // zéro, la route n'émet la lecture du seuil que dans le premier cas exécuté, et la SÉQUENCE
  // de `mockResolvedValueOnce` que ces tests vérifient se décale — silencieusement, et selon
  // l'ordre des cas. On repart donc systématiquement d'un cache froid.
  invalidateFicheConfigCache()
})

/** Ligne du KPI **live** (`buildTaxonKpiSql`) — forme historique, inchangée. */
const kpiRow = {
  nb_obs: '5821',
  nb_especes: '14',
  nb_zones: '212',
  an_min: 1995,
  an_max: 2025,
}

/**
 * Ligne du KPI **VM-first** du chemin FROID (story `backlog-comptage-obs-distinctes-1-fiches`).
 * ⚠️ `nb_obs_zone` porte une valeur DIFFÉRENTE à dessein : le payload doit servir la mesure
 * DISTINCTE (5821), jamais la somme de rattachements (7300). Deux valeurs égales rendraient
 * ce test vert sur un câblage qui servirait la mauvaise des deux.
 */
const kpiRowVm = {
  nb_obs_distinct: '5821',
  nb_obs_zone: '7300',
  nb_especes: '14',
  nb_zones: '212',
  an_min: 1995,
  an_max: 2025,
}

const phenoRows = [
  { mois_obs: 1, nb_obs: '40' },
  { mois_obs: 5, nb_obs: '512' },
  { mois_obs: 12, nb_obs: '33' },
]

// Grain temporel story 16-1 (taxon : nb_especes = COUNT DISTINCT cd_ref / année).
const annuelRows = [
  { an_obs: 2023, nb_obs: '300', nb_especes: '8'  },
  { an_obs: 2024, nb_obs: '512', nb_especes: '11' },
]

// Rythme de découverte story 18-58 (nb_especes = COUNT espèces à leur première année / primeur).
const decouvertesRows = [
  { an_obs: 2023, nb_especes: '5' },
  { an_obs: 2024, nb_especes: '3' },
]

const anMoisRows = [
  { an_obs: 2023, mois_obs: 5, nb_obs: '120' },
  { an_obs: 2024, mois_obs: 6, nb_obs: '210' },
]

function callRoute(rang: string, cdRef: string) {
  return getStats(new Request(`http://localhost/api/taxons/${rang}/${cdRef}/stats`), {
    params: Promise.resolve({ rang, cd_ref: cdRef }),
  })
}

/** Séquence happy-path : résolution lb_nom + kpi + pheno + annuel + anMois. */
function mockResolveAndStats(lbNom = 'Paridae') {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ lb_nom: lbNom }] } as never)
    .mockResolvedValueOnce({ rows: [kpiRowVm] } as never)
    .mockResolvedValueOnce({ rows: phenoRows } as never)
    .mockResolvedValueOnce({ rows: annuelRows } as never)
    .mockResolvedValueOnce({ rows: decouvertesRows } as never)
    .mockResolvedValueOnce({ rows: anMoisRows } as never)
}

describe('GET /api/taxons/[rang]/[cd_ref]/stats — validation', () => {
  it('retourne 400 quand le rang n\'est pas un rang supra whitelisté (genre)', async () => {
    const res = await callRoute('genre', '123')
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('rang invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 quand cd_ref est non numérique', async () => {
    const res = await callRoute('famille', 'abc')
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne un payload vide (200) quand cd_ref est valide mais inexistant', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never) // getTaxonLbNom → null
    const res = await callRoute('famille', '9999999')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.kpi).toEqual({ nb_obs: 0, nb_especes: 0, an_min: null, an_max: null, nb_zones: 0 })
    expect(body.pheno).toEqual([])
    expect(body.annuel).toEqual([])
    expect(body.decouvertes).toEqual([])
    expect(body.anMois).toEqual([])
    // Seule la résolution lb_nom a été tentée (pas d'agrégation).
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/stats — payload structuré', () => {
  it('retourne 200 + payload { kpi, pheno, annuel, decouvertes, anMois } avec nb_especes', async () => {
    mockResolveAndStats()
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({
      kpi: { nb_obs: 5821, nb_especes: 14, an_min: 1995, an_max: 2025, nb_zones: 212 },
      pheno: [
        { mois_obs: 1, nb_obs: 40 },
        { mois_obs: 5, nb_obs: 512 },
        { mois_obs: 12, nb_obs: 33 },
      ],
      annuel: [
        { an_obs: 2023, nb_obs: 300, nb_especes: 8  },
        { an_obs: 2024, nb_obs: 512, nb_especes: 11 },
      ],
      decouvertes: [
        { an_obs: 2023, nb_especes: 5 },
        { an_obs: 2024, nb_especes: 3 },
      ],
      anMois: [
        { an_obs: 2023, mois_obs: 5, nb_obs: 120 },
        { an_obs: 2024, mois_obs: 6, nb_obs: 210 },
      ],
      // Story 17-2 (AC-2.3) : nb_obs 5821 < seuil 60 000 → drapeau false.
      donneesVolumineuses: false,
    })
  })

  it('le KPI inclut nb_especes (= COUNT DISTINCT cd_ref, remplace nb_communes)', async () => {
    mockResolveAndStats()
    const res = await callRoute('famille', '60630')
    const body = await res.json()
    expect(body.kpi).toHaveProperty('nb_especes', 14)
    expect(body.kpi).not.toHaveProperty('nb_communes')
  })

  it('lance 7 requêtes quand le lookup VM aboutit : lb_nom + kpi(VM) + pheno + annuel + decouvertes + anMois + seuil tenant', async () => {
    mockResolveAndStats()
    await callRoute('famille', '60630')
    // +1 story opt-in #2 (seuil tenant après Promise.all) ; +1 story 18-58 (decouvertes).
    expect(mockQuery).toHaveBeenCalledTimes(7)
  })

  it('annuel taxon = [{an_obs, nb_obs, nb_especes}] (richesseAnnuelle), whereCol + $1 (story 16-1)', async () => {
    mockResolveAndStats()
    const res = await callRoute('famille', '60630')
    const body = await res.json()
    expect(body.annuel).toEqual([
      { an_obs: 2023, nb_obs: 300, nb_especes: 8  },
      { an_obs: 2024, nb_obs: 512, nb_especes: 11 },
    ])
    // [backlog-perf-fiche-taxon T1] chemin froid VM-first : index 3 = annuel via VM species.
    const [annuelSql, annuelParams] = mockQuery.mock.calls[3]
    expect(annuelSql).toContain('observatoire_taxon_especes')
    expect(annuelSql).toContain('rang = $1 AND nom_taxon = $2')
    // [20-2b] richesse annuelle repliée sur cd_ref_sp.
    expect(annuelSql).toContain('COUNT(DISTINCT cd_ref_sp)')
    expect(annuelParams).toEqual(['famille', 'Paridae'])
    // index 4 = decouvertes via VM species ([20-2b] MIN(an_obs) GROUP BY cd_ref_sp).
    const [decSql, decParams] = mockQuery.mock.calls[4]
    expect(decSql).toContain('MIN(an_obs)')
    expect(decSql).toContain('GROUP BY cd_ref_sp')
    expect(decSql).toContain('observatoire_taxon_especes')
    expect(decParams).toEqual(['famille', 'Paridae'])
    // index 5 = anMois (an × mois) via VM coarse.
    const [anMoisSql, anMoisParams] = mockQuery.mock.calls[5]
    expect(anMoisSql).toContain('GROUP BY an_obs, mois_obs')
    // ⚠️ Jamais `toContain('observatoire_taxon_temporel')` : le préfixe est commun avec
    // `_distinct`, et l'assertion resterait verte sur une VM supprimée (lot comptage, D9).
    expect(anMoisSql).toMatch(/observatoire_taxon_temporel_distinct\b/)
    expect(anMoisSql).not.toMatch(/observatoire_taxon_temporel(?!_distinct)/)
    expect(anMoisParams).toEqual(['famille', 'Paridae'])
  })

  it('decouvertes taxon = [{an_obs, nb_especes}] (rythme de découverte), within-window (story 18-58)', async () => {
    mockResolveAndStats()
    const res = await callRoute('famille', '60630')
    const body = await res.json()
    expect(body.decouvertes).toEqual([
      { an_obs: 2023, nb_especes: 5 },
      { an_obs: 2024, nb_especes: 3 },
    ])
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/stats — périmètre whitelisté + multi-tenant', () => {
  it('résout lb_nom serveur via id_rang positionnel ($2), jamais reçu du client', async () => {
    mockResolveAndStats()
    await callRoute('famille', '60630')
    const [lbSql, lbParams] = mockQuery.mock.calls[0]
    expect(lbSql).toContain('taxonomie.taxref')
    expect(lbSql).toContain('id_rang = $2')
    expect(lbParams).toEqual([60630, 'FM'])
  })

  it('KPI : lookup VM observatoire_taxon_rangs avec rang ($1) + nom_taxon ($2) positionnels', async () => {
    mockResolveAndStats()
    await callRoute('famille', '60630')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[1]
    expect(kpiSql).toContain('web.observatoire_taxon_rangs')
    expect(kpiSql).toContain('rang = $1 AND nom_taxon = $2')
    expect(kpiParams).toEqual(['famille', 'Paridae'])
  })

  it('phéno chemin froid via la VM de comptage distinct, params [rang, nom_taxon]', async () => {
    mockResolveAndStats()
    await callRoute('famille', '60630')
    const [phenoSql, phenoParams] = mockQuery.mock.calls[2]
    expect(phenoSql).toMatch(/observatoire_taxon_temporel_distinct\b/)
    expect(phenoSql).not.toMatch(/observatoire_taxon_temporel(?!_distinct)/)
    expect(phenoSql).toContain('rang = $1 AND nom_taxon = $2')
    expect(phenoSql).toContain('GROUP BY mois_obs')
    expect(phenoParams).toEqual(['famille', 'Paridae'])
  })

  it('rang=regne → lookup VM avec nom_taxon "Animalia" + id_rang KD pour la résolution', async () => {
    mockResolveAndStats('Animalia')
    await callRoute('regne', '183716')
    const [lbParams] = [mockQuery.mock.calls[0][1]]
    expect(lbParams).toEqual([183716, 'KD'])
    const [, kpiParams] = mockQuery.mock.calls[1]
    expect(kpiParams).toEqual(['regne', 'Animalia'])
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/stats — KPI Plan C : fallback live multi-tenant', () => {

/**
 * Mock routé PAR LE SQL, et non par la séquence d'appels.
 *
 * ⚠️ **Pourquoi ces deux cas-ci n'utilisent plus `mockResolvedValueOnce`.** Depuis A7/AC4, les
 * cinq agrégations passent par `mapAvecConcurrence(…, POOL_MAX - 1, …)` : quatre partent, la
 * cinquième attend une place. L'ORDRE D'ÉMISSION n'est donc plus celui du littéral — et il ne
 * doit pas l'être, c'est précisément ce qui empêche une fiche de prendre le pool entier. Une
 * séquence positionnelle mesurait ici un détail d'ordonnancement, jamais le contrat testé (« le
 * KPI retombe sur le live quand la VM manque »). Router par le SQL rend le cas robuste au
 * changement suivant, quel qu'il soit.
 *
 * @param lookupVm Ce que rend le lookup de la VM `observatoire_taxon_rangs` — l'objet du test.
 */
function routerParSql(lookupVm: () => Promise<unknown>) {
  mockQuery.mockImplementation((async (sql: unknown) => {
    const texte = String(sql)
    if (texte.includes('taxref')) return { rows: [{ lb_nom: 'Paridae' }] }
    if (texte.includes('observatoire_taxon_rangs')) return lookupVm()
    if (texte.includes('admin_config')) return { rows: [] }
    // KPI live : seule requête `observatoire_commune` qui projette le comptage d'espèces.
    if (texte.includes('COUNT(DISTINCT cd_ref_sp)')) return { rows: [kpiRow] }
    if (texte.includes('mois_obs') && texte.includes('an_obs')) return { rows: anMoisRows }
    if (texte.includes('mois_obs')) return { rows: phenoRows }
    if (texte.includes('MIN(an_obs)')) return { rows: decouvertesRows }
    return { rows: annuelRows }
  }) as never)
}

  it('VM absente (42P01 instance mdv) → fallback vers KPI live (observatoire_commune)', async () => {
    routerParSql(() =>
      Promise.reject(Object.assign(new Error('relation does not exist'), { code: '42P01' })),
    )
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.kpi).toEqual({ nb_obs: 5821, nb_especes: 14, an_min: 1995, an_max: 2025, nb_zones: 212 })
    // Le KPI live sur `observatoire_commune` a bien été émis, avec le comptage d'espèces de
    // 20-2b (`cd_ref_sp`, INV-004) et le périmètre positionnel — cherché par son CONTENU, pas
    // par son rang d'arrivée.
    const appelLive = mockQuery.mock.calls.find(
      ([sql]) => String(sql).includes('COUNT(DISTINCT cd_ref_sp)') && String(sql).includes('famille = $1'),
    )
    expect(appelLive).toBeDefined()
    expect(String(appelLive![0])).toContain('web.observatoire_commune')
    expect(appelLive![1]).toEqual(['Paridae'])
    // 8 requêtes : lb_nom + lookup VM + 4 agrégations restantes + KPI live + seuil tenant.
    expect(mockQuery).toHaveBeenCalledTimes(8)
  })

  it('VM présente mais taxon absent (0 ligne, refresh en retard) → fallback live', async () => {
    routerParSql(async () => ({ rows: [] }))
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.kpi.nb_especes).toBe(14)
    // +1 story opt-in #2 (seuil tenant) ; +1 story 18-58 (decouvertes).
    expect(mockQuery).toHaveBeenCalledTimes(8)
  })

  it('erreur DB non-undefined sur le lookup VM → 500 (pas de fallback masquant un vrai bug)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // 0 getTaxonLbNom
      .mockRejectedValueOnce(Object.assign(new Error('deadlock detected'), { code: '40P01' })) // 1 VM
      .mockResolvedValueOnce({ rows: phenoRows } as never) // 2 pheno
      .mockResolvedValueOnce({ rows: annuelRows } as never) // 3 annuel
      .mockResolvedValueOnce({ rows: decouvertesRows } as never) // 4 decouvertes
      .mockResolvedValueOnce({ rows: anMoisRows } as never) // 5 anMois
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
  })

  it('annuel/decouvertes/anMois : VM species/coarse ET live absentes (42P01/42703) → clé [] (coldVmFirstRowsGraceful, pas de 500)', async () => {
    // KPI + pheno passent (VM OK) ; annuel/decouvertes/anMois échouent 42P01 SUR LA VM *et* sur le
    // fallback live (instance non migrée / colonne cd_ref_sp absente) → dégradation gracieuse [].
    // Rejection PERSISTANTE après pheno : couvre les requêtes VM ET les fallbacks live (ordre entrelacé
    // par le Promise.all), sans dépendre de l'ordre exact des relais.
    const rej = () => Object.assign(new Error('relation does not exist'), { code: '42P01' })
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // 0 getTaxonLbNom
      .mockResolvedValueOnce({ rows: [kpiRow] } as never)                 // 1 VM kpi
      .mockResolvedValueOnce({ rows: phenoRows } as never)                // 2 pheno (VM coarse, non vide)
      .mockRejectedValueOnce(rej())                                       // 3 annuel VM
      .mockRejectedValueOnce(rej())                                       // 4 decouvertes VM
      .mockRejectedValueOnce(rej())                                       // 5 anMois VM
      .mockRejectedValueOnce(rej())                                       // 6 annuel live fallback
      .mockRejectedValueOnce(rej())                                       // 7 decouvertes live fallback
      .mockRejectedValueOnce(rej())                                       // 8 anMois live fallback
    // (le getDonneesVolumineusesThreshold suivant retombe sur le mock par défaut → fallback getter)
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.annuel).toEqual([])
    expect(body.decouvertes).toEqual([])
    expect(body.anMois).toEqual([])
    // Le reste du payload reste servi normalement.
    expect(body.kpi.nb_especes).toBe(14)
    expect(body.pheno).toHaveLength(3)
  })
})


describe('GET /api/taxons/[rang]/[cd_ref]/stats — erreurs', () => {
  it('retourne 500 générique sans fuiter le détail SQL', async () => {
    mockQuery.mockRejectedValue(new Error('DB connection refused: secret-host:5432'))
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
