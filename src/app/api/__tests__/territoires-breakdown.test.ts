// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC1/AC2/AC3/AC4/AC6/AC7 — routes ventilation territoriale (story 15-5).
 *   - /api/especes/[cd_ref]/territoires          (UNION cross-VM espèce)
 *   - /api/taxons/[rang]/[cd_ref]/territoires      (UNION cross-VM taxon supra)
 *
 * Mock `pool.query` via `vi.mock('@/lib/db')`. Vérifie : validation cd_ref / rang,
 * UNION assemblée depuis la whitelist (jamais d'interpolation `?type=`), `vm()`
 * multi-tenant, périmètre `$1` (cd_ref / lb_nom via getTaxonLbNom), `type_zone`
 * positionnel, garde-seuil `tooLarge` (count-first, fetch non émis), fallback
 * 42P01 (type sort de l'UNION ; toutes absentes → `[]`), et 500 sans fuite.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

// ⚠️ `POOL_MAX` ajouté par `backlog-perf-concurrence-bornee-pool` (AC17) : depuis que
// `territoiresService` borne la concurrence de son repli cross-VM, il LIT cette constante. Sans
// elle, Vitest refuse le module — bruyamment, et c'est heureux : un mock qui l'aurait rendue
// `undefined` aurait fait exécuter le repli EN SÉRIE dans les tests pendant qu'il tourne à 4 en
// production, c'est-à-dire une suite verte sur un chemin qui n'est pas celui du produit.
// ⛔ La valeur est VÉRIFIÉE contre `db.ts` par `poolConcurrenceCablage.test.ts` : un `5` recopié
// ici ne peut pas diverger en silence.
//
// ⚠️ **Passé en `importOriginal` le 2026-09-14 (revue de code A7).** Le mock NU se cassait au
// premier export de `db.ts` que la route venait à importer — ici `motifCoupure`, ajouté pour
// NOMMER une famine du pool au lieu de rendre un 500 muet — avec le message `No "motifCoupure"
// export is defined on the "@/lib/db" mock`, qui n'a aucun rapport avec ce que ce fichier
// vérifie. C'est le neuvième cas du même défaut, consigné en `A7-suite-3` de `deferred-work.md`,
// et son remède y est déjà prescrit. Au passage, `POOL_MAX` cesse d'être **recopié** : il vient
// du module réel, donc il ne peut plus diverger du tout.
vi.mock('@/lib/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/db')>()
  return { ...actual, default: { query: vi.fn() } }
})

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
import { GET as getEspece } from '../especes/[cd_ref]/territoires/route'
import { GET as getTaxon } from '../taxons/[rang]/[cd_ref]/territoires/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
})

function callEspece(cdRef: string) {
  const url = `http://localhost/api/especes/${cdRef}/territoires`
  return getEspece(new Request(url), { params: Promise.resolve({ cd_ref: cdRef }) })
}

function callTaxon(rang: string, cdRef: string) {
  const url = `http://localhost/api/taxons/${rang}/${cdRef}/territoires`
  return getTaxon(new Request(url), { params: Promise.resolve({ rang, cd_ref: cdRef }) })
}

const undef = (code: string) => Object.assign(new Error('relation does not exist'), { code })

const breakdownRows = [
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 6, nb_obs: '142' },
  { type_territoire: 'epci', code_zone: 'E1', nom_zone: 'CA Baie', an_obs: 2021, mois_obs: 7, nb_obs: 30 },
]
const mappedRows = [
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 6, nb_obs: 142 },
  { type_territoire: 'epci', code_zone: 'E1', nom_zone: 'CA Baie', an_obs: 2021, mois_obs: 7, nb_obs: 30 },
]

/** Mappe une VM mono-type (fallback) vers sa clé de type pour les fixtures. */
function typeFromVm(sql: string): string {
  if (sql.includes('observatoire_commune')) return 'com'
  if (sql.includes('observatoire_znieff')) return 'znieff'
  if (sql.includes('observatoire_ens')) return 'ens'
  if (sql.includes('observatoire_protection')) return 'pnr'
  if (sql.includes('observatoire_epci')) return 'epci'
  if (sql.includes('observatoire_mailles')) return 'mailles'
  return '?'
}

// ─────────────────────────── Route espèce (AC1) ─────────────────────────────

describe('GET /api/especes/[cd_ref]/territoires', () => {
  it('cd_ref non numérique → 400, aucune requête', async () => {
    const res = await callEspece('abc')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('matière présente → 200 { rows } ; count-first puis fetch, UNION whitelist vm()', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ count: '2' }] } as never) // count
    mockQuery.mockResolvedValueOnce({ rows: breakdownRows } as never) // fetch
    const res = await callEspece('60585')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ rows: mappedRows })
    expect(mockQuery).toHaveBeenCalledTimes(2)

    const [countSql, countParams] = mockQuery.mock.calls[0]
    expect(countSql).toContain('COUNT(*)')
    expect(countSql).toContain('WHERE cd_ref = $1')
    expect(countSql).toContain('web.observatoire_commune')
    expect(countParams[0]).toBe(60585)

    const [fetchSql] = mockQuery.mock.calls[1]
    expect(fetchSql).toContain('UNION ALL')
    expect(fetchSql).toContain('GROUP BY type_territoire, code_zone, nom_zone, an_obs, mois_obs')
    // whitelist : toutes les VMs assemblées via vm(), jamais le param HTTP
    for (const name of [
      'web.observatoire_commune', 'web.observatoire_znieff', 'web.observatoire_ens',
      'web.observatoire_protection', 'web.observatoire_epci', 'web.observatoire_mailles',
    ]) {
      expect(fetchSql).toContain(name)
    }
  })

  it('au-delà du seuil → 200 { rows: [], tooLarge, count } SANS fetch (AC7)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ count: '150000' }] } as never) // count seul
    const res = await callEspece('60585')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ rows: [], tooLarge: true, count: 150000 })
    expect(mockQuery).toHaveBeenCalledTimes(1) // fetch non émis
  })

  it('VM absente (42P01) → type sort de l’UNION, autres servis, 200', async () => {
    mockQuery.mockImplementation(((sql: string) => {
      if (sql.includes('UNION ALL')) return Promise.reject(undef('42P01')) // bloc d’ensemble KO
      if (sql.includes('observatoire_znieff')) return Promise.reject(undef('42P01')) // znieff manquante
      if (sql.includes('COUNT(*)')) return Promise.resolve({ rows: [{ count: '1' }] })
      const t = typeFromVm(sql)
      return Promise.resolve({
        rows: [{ type_territoire: t, code_zone: 'X', nom_zone: 'N', an_obs: 2020, mois_obs: 5, nb_obs: '3' }],
      })
    }) as never)
    const res = await callEspece('60585')
    expect(res.status).toBe(200)
    const body = await res.json()
    const types = body.rows.map((r: { type_territoire: string }) => r.type_territoire)
    expect(types).toContain('com')
    expect(types).not.toContain('znieff') // exclu par fallback
  })

  it('toutes les VMs absentes (42P01) → 200 { rows: [] }', async () => {
    mockQuery.mockImplementation((() => Promise.reject(undef('42P01'))) as never)
    const res = await callEspece('60585')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ rows: [] })
  })

  it('colonne absente (42703) → fallback gracieux, 200', async () => {
    mockQuery.mockImplementation((() => Promise.reject(undef('42703'))) as never)
    const res = await callEspece('60585')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ rows: [] })
  })

  it('erreur DB non-undefined → 500 générique sans fuite', async () => {
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('connection refused: secret-host:5432'), { code: '08006' })
    )
    const res = await callEspece('60585')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})

// ─────────────────────── Route taxon supra (AC2) ────────────────────────────

describe('GET /api/taxons/[rang]/[cd_ref]/territoires', () => {
  it('refuse un rang non supra (espece) → 400, aucune requête', async () => {
    const res = await callTaxon('espece', '60585')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('rang invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('refuse un rang non supra (genre) → 400', async () => {
    const res = await callTaxon('genre', '60585')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('cd_ref non numérique → 400, aucune requête', async () => {
    const res = await callTaxon('famille', 'abc')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('lb_nom résolu serveur → périmètre WHERE famille = $1, matière 200', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
    mockQuery.mockResolvedValueOnce({ rows: [{ count: '2' }] } as never) // count
    mockQuery.mockResolvedValueOnce({ rows: breakdownRows } as never) // fetch
    const res = await callTaxon('famille', '186212')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ rows: mappedRows })
    expect(mockQuery).toHaveBeenCalledTimes(3)

    const [countSql, countParams] = mockQuery.mock.calls[1]
    expect(countSql).toContain('WHERE famille = $1')
    expect(countParams[0]).toBe('Paridae') // valeur positionnelle, jamais reçue du client
    // type_zone (pnr/rnn) positionnel — la valeur est dans params, pas dans le SQL
    expect(countSql).toMatch(/type_zone = \$\d/)
    expect(countParams).toContain('PNR')
    expect(countParams).toContain('RNN')
  })

  it('cd_ref incohérent avec le rang (lb_nom null) → 200 { rows: [] }, pas d’UNION', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never) // getTaxonLbNom → aucune ligne
    const res = await callTaxon('famille', '999999')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ rows: [] })
    expect(mockQuery).toHaveBeenCalledTimes(1) // pas de count/fetch
  })

  it('au-delà du seuil → 200 { rows: [], tooLarge, count } (règne/Aves)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never) // getTaxonLbNom
    mockQuery.mockResolvedValueOnce({ rows: [{ count: '277000' }] } as never) // count seul
    const res = await callTaxon('classe', '186')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ rows: [], tooLarge: true, count: 277000 })
    expect(mockQuery).toHaveBeenCalledTimes(2) // lb_nom + count, fetch non émis
  })

  it('VM absente (42P01) après résolution lb_nom → fallback, 200', async () => {
    mockQuery.mockImplementation(((sql: string) => {
      if (sql.includes('taxonomie.taxref')) return Promise.resolve({ rows: [{ lb_nom: 'Paridae' }] })
      if (sql.includes('UNION ALL')) return Promise.reject(undef('42P01'))
      if (sql.includes('observatoire_mailles')) return Promise.reject(undef('42P01'))
      if (sql.includes('COUNT(*)')) return Promise.resolve({ rows: [{ count: '1' }] })
      const t = typeFromVm(sql)
      return Promise.resolve({
        rows: [{ type_territoire: t, code_zone: 'X', nom_zone: 'N', an_obs: 2020, mois_obs: 5, nb_obs: '3' }],
      })
    }) as never)
    const res = await callTaxon('famille', '186212')
    expect(res.status).toBe(200)
    const types = (await res.json()).rows.map((r: { type_territoire: string }) => r.type_territoire)
    expect(types).toContain('com')
    expect(types).not.toContain('mailles')
  })

  it('erreur DB non-undefined → 500 générique sans fuite', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('connection refused: secret-host:5432'), { code: '08006' })
    )
    const res = await callTaxon('famille', '186212')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })

  // ─── B11/AC07 — le triage devient COMPLET, et la RÉPONSE ne bouge pas ────────────────────
  //
  // ⛔ **C'est la route qui a réellement produit les 500 mesurés par la campagne A7**, et son
  // `500` est un CHOIX ÉCRIT, pas un oubli : son contrat est `{ rows }`, **sans marqueur
  // `degrade`**, et son client ne sait pas en lire un. Y rendre `{ rows: [] }` en 200 dirait
  // « ce taxon n'a aucune observation » — le mensonge muet que D4 existe pour tuer.
  // L'arbitrage (ajouter un marqueur au contrat, et le client qui l'affiche) reste ouvert :
  // `A7-suite-4`. ⛔ **B11 ne le referme pas, et ne met surtout pas un `503` ici** : ce serait
  // remplacer un choix documenté par un geste réflexe.
  //
  // Ce que B11 change : `motif === 'pool' || motif === 'client'` comparait des LITTÉRAUX, donc
  // le quatrième motif sortait en 500 **anonyme** — sans même la ligne de journal qui le
  // rattache à une cause. Le statut ne change pas ; le journal, si.

  describe('B11/AC07 — les QUATRE motifs sont nommés au journal, et le 500 reste un 500', () => {
    const MOTIFS = [
      { nom: 'famine du pool (file expirée)', err: { message: 'timeout exceeded when trying to connect', code: undefined }, attendu: 'FAMINE DU POOL' },
      { nom: 'famine du pool (connexion neuve, pg-pool:276)', err: { message: 'Connection terminated due to connection timeout', code: undefined }, attendu: 'FAMINE DU POOL' },
      { nom: 'query_timeout client', err: { message: 'Query read timeout', code: undefined }, attendu: 'coupure CLIENT' },
      { nom: 'connexion perdue (socket morte)', err: { message: 'Connection terminated unexpectedly', code: undefined }, attendu: 'CONNEXION PERDUE' },
      { nom: 'annulation serveur (57014)', err: { message: 'canceling statement due to statement timeout', code: '57014' }, attendu: 'coupure SERVEUR' },
    ]

    it.each(MOTIFS)('$nom ⇒ 500 inchangé, journal nommé « $attendu »', async ({ err, attendu }) => {
      const journal: string[] = []
      const espion = vi.spyOn(console, 'error').mockImplementation((...a) => { journal.push(a.join(' ')) })
      try {
        mockQuery.mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
        mockQuery.mockRejectedValueOnce(Object.assign(new Error(err.message), { code: err.code }))
        const res = await callTaxon('famille', '186212')
        // 1. La réponse est celle d'avant B11, à l'octet.
        expect(res.status).toBe(500)
        expect((await res.json()).error).toBe('Erreur serveur interne')
        // 2. Le journal nomme le motif — c'est le seul gain réel de la story sur cette route.
        const tout = journal.join('\n')
        expect(tout).toContain(attendu)
        expect(tout).toContain('[taxons/territoires]')
        expect(tout).toContain('A7-suite-4')
        // 3. ⛔ Et il ne retombe PAS dans la branche anonyme, qui était le défaut à corriger.
        expect(tout).not.toContain('Erreur API taxons/territoires:')
      } finally {
        espion.mockRestore()
      }
    })

    it('⛔ INV-005 — un `42P01` garde la branche ANONYME : ce n’est pas une coupure', async () => {
      // Le repli gracieux des instances `mdv` partielles passe par là. Le classer en coupure
      // ferait nommer une panne d'infrastructure là où une VM manque par construction.
      const journal: string[] = []
      const espion = vi.spyOn(console, 'error').mockImplementation((...a) => { journal.push(a.join(' ')) })
      try {
        mockQuery.mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never)
        mockQuery.mockRejectedValueOnce(Object.assign(new Error('boom'), { code: '23505' }))
        expect((await callTaxon('famille', '186212')).status).toBe(500)
        const tout = journal.join('\n')
        expect(tout).toContain('Erreur API taxons/territoires:')
        expect(tout).not.toContain('[taxons/territoires]')
      } finally {
        espion.mockRestore()
      }
    })
  })
})
