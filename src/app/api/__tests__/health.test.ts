// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests d'intégration — route /api/health
 *
 * Stratégie : mock de pool.query, appel direct du handler GET, vérification du
 * statut HTTP, des headers (Cache-Control: no-store) et du schéma figé v2 du body.
 *
 * Schéma v2 (post-review code review 2026-05-04 D1+D2+D3) :
 *   vms: Record<VmKey, 'ok' | 'error' | 'skipped'>
 *   - 'ok' = query a abouti (peu importe LIMIT 1 result)
 *   - 'error' = query échouée/timeout/relation manquante
 *   - 'skipped' = type non listé dans HEALTH_EXPECTED_VMS (multi-tenant)
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { TERRITOIRE_ORDER, TERRITOIRE_CONFIG } from '@/lib/territoireConfig'

// AC0.bis (story `backlog-exposition-partage-public`) — le mock porte désormais les trois
// compteurs natifs du `Pool` de `pg`. Ils sont réels sur l'objet Pool ; ici on les fige pour
// pouvoir asserter la forme du bloc `pool` du body.
// ⚠️ A7/D2 — `poolCumuls` est un export NOMMÉ de `@/lib/db` : ce mock remplaçant le module
// entier, l'omettre ferait échouer la route sur `poolCumuls is not a function` — c'est-à-dire
// que le health-check tomberait en 500 sans qu'aucune assertion de forme ne le dise.
vi.mock('@/lib/db', () => ({
  default: { query: vi.fn(), totalCount: 3, idleCount: 2, waitingCount: 0 },
  poolCumuls: vi.fn(() => ({ waitingMax: 0, waitTotalMs: 0 })),
}))
// Story 14-11 (AC6) — la sonde advisory `native_gpkg` est mockée pour ne PAS charger
// le module natif better-sqlite3 dans les tests health, et pour piloter 'ok'/'error'.
vi.mock('@/lib/gpkgBuilder', () => ({
  probeNativeSqlite: vi.fn().mockResolvedValue('ok'),
}))

import pool, { poolCumuls } from '@/lib/db'
import { probeNativeSqlite } from '@/lib/gpkgBuilder'
import { GET as getHealth } from '../health/route'

const mockQuery = vi.mocked(pool.query)
/**
 * Lot comptage (AC20) — `/api/health` joue UNE requête de plus quand la DB répond : la sonde de
 * FORME des VMs d'agrégats (`schema_vms`, sur `pg_attribute`). Nommée ici pour qu'aucun décompte
 * ne l'absorbe sans le dire. Elle ne lit AUCUNE VM : elle interroge le catalogue système.
 */
const SONDE_FORME = 1
/**
 * Story backlog-sensibilite-6a (AC6), et UNE de plus : l'état de la barrière de la source
 * (`barriere_source`), elle aussi sur le catalogue (`pg_class`), jamais sur `gn_synthese` même.
 */
const SONDE_BARRIERE = 1
/**
 * Story backlog-sensibilite-4 (AC5), et UNE de plus : la dernière ligne du journal des bascules
 * (`bascule_vms`), une table du schéma applicatif, jamais une VM.
 */
const SONDE_BASCULE = 1
const mockProbe = vi.mocked(probeNativeSqlite)
const mockCumuls = vi.mocked(poolCumuls)
const originalEnv = process.env.HEALTH_EXPECTED_VMS

beforeEach(() => {
  mockQuery.mockReset()
  mockProbe.mockReset()
  mockProbe.mockResolvedValue('ok')
  // A7 — remis au NEUTRE à chaque cas : un cumul laissé par le cas précédent ferait passer
  // au vert une assertion qui ne mesure plus rien.
  mockCumuls.mockReset()
  mockCumuls.mockReturnValue({ waitingMax: 0, waitTotalMs: 0 })
  delete process.env.HEALTH_EXPECTED_VMS
})

afterEach(() => {
  if (originalEnv === undefined) delete process.env.HEALTH_EXPECTED_VMS
  else process.env.HEALTH_EXPECTED_VMS = originalEnv
})

const allOkVms = () => Object.fromEntries(TERRITOIRE_ORDER.map((k) => [k, 'ok'])) as Record<string, string>

describe('GET /api/health', () => {
  it('happy path : DB ping OK + 7 VMs joignables → HTTP 200, status=ok, vms tous "ok"', async () => {
    // SELECT 1 puis 7 SELECT 1 FROM vm LIMIT 1
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    for (let i = 0; i < TERRITOIRE_ORDER.length; i++) {
      mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    }

    const res = await getHealth()
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')

    const body = await res.json()
    expect(body.status).toBe('ok')
    expect(body.db).toBe(true)
    expect(body.vms).toEqual(allOkVms())
    expect(typeof body.ts).toBe('string')
    expect(body.ts).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('DB unavailable : SELECT 1 rejette → HTTP 503, status=degraded, db=false, vms tous "error", VM loop court-circuité', async () => {
    mockQuery.mockRejectedValueOnce(new Error('connect ECONNREFUSED'))

    const res = await getHealth()
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('no-store')

    const body = await res.json()
    expect(body.status).toBe('degraded')
    expect(body.db).toBe(false)
    // Une seule query effectuée (le SELECT 1) — VM loop sauté car db=false
    expect(mockQuery).toHaveBeenCalledTimes(1)
    expect(body.vms).toEqual(emptyVms('error'))

    // Pas d'info sensible : ni hostname/host/port/database/stack/secret/version, ni row counts
    const serialized = JSON.stringify(body)
    expect(serialized).not.toMatch(/hostname|stack|password|version|ECONNREFUSED|process\.env/i)
    expect(serialized).not.toMatch(/\d{6,}/) // pas de count à 6+ chiffres
  })

  it('VM en erreur : 1ère VM (com) rejette → HTTP 503, status=degraded, db=true, vms.com="error"', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] }) // SELECT 1
    mockQuery.mockRejectedValueOnce(new Error('relation does not exist')) // com → error
    for (let i = 0; i < TERRITOIRE_ORDER.length - 1; i++) {
      mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    }

    const res = await getHealth()
    expect(res.status).toBe(503)

    const body = await res.json()
    expect(body.status).toBe('degraded')
    expect(body.db).toBe(true)
    expect(body.vms.com).toBe('error')
    expect(body.vms.znieff).toBe('ok')
    expect(body.vms.epci).toBe('ok')
  })

  it('pnr/rnn passent typeVal en paramètre positionnel (VM partagée observatoire_protection)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    for (let i = 0; i < TERRITOIRE_ORDER.length; i++) {
      mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    }

    await getHealth()

    const calls = mockQuery.mock.calls
    expect(calls[0][0]).toMatch(/SELECT 1/)
    // Lookup par index dynamique (pas hardcodé sur l'ordre exact)
    const pnrIdx = TERRITOIRE_ORDER.indexOf('pnr') + 1 // +1 pour le SELECT 1 initial
    const rnnIdx = TERRITOIRE_ORDER.indexOf('rnn') + 1
    expect(calls[pnrIdx][1]).toEqual(['PNR'])
    expect(calls[rnnIdx][1]).toEqual(['RNN'])
  })

  it('timeout : query qui ne résout jamais → withTimeout résout null en ≤ 3s → vms="error"', async () => {
    // SELECT 1 OK
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    // 1ère VM : query pendue
    mockQuery.mockReturnValueOnce(new Promise(() => { /* never resolves */ }) as never)
    // Autres VMs OK
    for (let i = 0; i < TERRITOIRE_ORDER.length - 1; i++) {
      mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    }

    const t0 = Date.now()
    const res = await getHealth()
    const elapsed = Date.now() - t0

    expect(res.status).toBe(503)
    expect(elapsed).toBeLessThan(3000) // timeout 2s + marge
    const body = await res.json()
    expect(body.vms.com).toBe('error')
    expect(body.status).toBe('degraded')
  }, 5000)

  it('HEALTH_EXPECTED_VMS=com,epci,mailles (instance mdv sans ZNIEFF/ENS/PNR/RNN) → znieff/ens/pnr/rnn = "skipped", status=ok si com/epci/mailles ok', async () => {
    process.env.HEALTH_EXPECTED_VMS = 'com,epci,mailles'

    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] }) // SELECT 1
    // Seuls 3 VMs sont vraiment queryées (com, epci, mailles) — les 4 autres sont 'skipped'
    for (let i = 0; i < 3; i++) {
      mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    }

    const res = await getHealth()
    expect(res.status).toBe(200)

    const body = await res.json()
    expect(body.status).toBe('ok')
    expect(body.db).toBe(true)
    expect(body.vms.com).toBe('ok')
    expect(body.vms.epci).toBe('ok')
    expect(body.vms.mailles).toBe('ok')
    expect(body.vms.znieff).toBe('skipped')
    expect(body.vms.ens).toBe('skipped')
    expect(body.vms.pnr).toBe('skipped')
    expect(body.vms.rnn).toBe('skipped')

    // SELECT 1 + 3 VMs queryées seulement (pas 7)
    expect(mockQuery).toHaveBeenCalledTimes(3 + 1 + SONDE_FORME + SONDE_BARRIERE + SONDE_BASCULE)
  })

  // Story 14-11 (AC6) — sonde native_gpkg advisory, sans effet sur status/HTTP
  it('native_gpkg="ok" quand le module natif charge (champ présent, hors vms)', async () => {
    mockProbe.mockResolvedValue('ok')
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    for (let i = 0; i < TERRITOIRE_ORDER.length; i++) {
      mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    }

    const res = await getHealth()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.native_gpkg).toBe('ok')
    expect(body.status).toBe('ok')
    // native_gpkg est un champ SÉPARÉ, jamais dans la map vms
    expect(body.vms).not.toHaveProperty('native_gpkg')
  })

  it('native_gpkg="error" N\'AFFECTE NI le status global NI le code HTTP (anti restart-loop Coolify)', async () => {
    mockProbe.mockResolvedValue('error')
    // DB + toutes les VMs OK
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    for (let i = 0; i < TERRITOIRE_ORDER.length; i++) {
      mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    }

    const res = await getHealth()
    // Contrat AC6 : natif KO mais DB+VMs OK ⇒ TOUJOURS 200 / status ok.
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.native_gpkg).toBe('error')
    expect(body.status).toBe('ok')
    expect(body.db).toBe(true)
  })

  it('native_gpkg n\'est PAS compté dans le scoring même si une VM est en erreur', async () => {
    // native_gpkg 'ok' mais une VM 'error' ⇒ 503 (dû à la VM, pas au natif) : prouve
    // que le natif n'est pas mêlé au scoring dans un sens comme dans l'autre.
    mockProbe.mockResolvedValue('ok')
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] }) // SELECT 1
    mockQuery.mockRejectedValueOnce(new Error('relation does not exist')) // com → error
    for (let i = 0; i < TERRITOIRE_ORDER.length - 1; i++) {
      mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    }

    const res = await getHealth()
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.native_gpkg).toBe('ok')
    expect(body.status).toBe('degraded')
  })

  // ─── ANCRE-TEST @invariant:INV-005 · @inv-mutation ─────────────────────────
  //
  // Moitié « jamais dans HEALTH_EXPECTED_VMS » (l'autre moitié — le fallback gracieux
  // 42P01 — est ancrée dans src/lib/fiches/__tests__/coldVmFirst.test.ts).
  //
  // Pourquoi c'est un invariant et pas de la propreté : une VM aggregate est ABSENTE PAR
  // CONSTRUCTION sur une instance mdv. Si elle entrait au health-check, la
  // route rendrait 'error' en permanence → 503 → Coolify redémarre le container toutes les
  // 90 s, sur un tenant payant, SANS aucun signal sur les instances où la VM existe.
  //
  // Mutation de contrôle : ajouter une VM aggregate au scoring de la route ⇒ rouge.
  const AGGREGATE_VMS_A_FALLBACK_GRACIEUX = [
    'observatoire_taxon_rangs',
    'observatoire_taxon_especes',
    // `observatoire_taxon_temporel` a été SUPPRIMÉE (lot comptage, D9). Ses remplaçantes et le
    // catalogue, dont ce lot change le schéma, sont nommées ici : aucune n'entre au health.
    'observatoire_espece_temporel',
    'observatoire_taxon_temporel_distinct',
    'observatoire_especes_catalogue',
    'home_commune_stats',
    'home_global_stats',
    'territoire_stats_summary',
    // L'emprise de l'instance (story backlog-territoires-3) : absente sur toute instance qui n'a
    // rien déclaré, par construction.
    'home_emprise',
    'observatoire_calendrier_densite',
    'taxref_species_map',
  ]

  it('INV-005 — aucune VM aggregate à fallback gracieux n\'est santé-checkée (anti restart-loop Coolify)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    for (let i = 0; i < TERRITOIRE_ORDER.length; i++) {
      mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    }

    const res = await getHealth()
    const body = await res.json()

    // (a) Le SQL réellement exécuté ne touche AUCUNE VM aggregate. La garde de non-vacuité est
    // indispensable : sur une chaîne vide (aucune query passée par ce mock) les 8 `not.toContain`
    // passeraient à vide — assertion décorative au lieu de mordante.
    const sqlExecute = mockQuery.mock.calls.map((c) => String(c[0])).join('\n')
    expect(mockQuery).toHaveBeenCalledTimes(1 + TERRITOIRE_ORDER.length + SONDE_FORME + SONDE_BARRIERE + SONDE_BASCULE)
    expect(sqlExecute).toContain('observatoire_commune')
    for (const agg of AGGREGATE_VMS_A_FALLBACK_GRACIEUX) {
      expect(sqlExecute).not.toContain(agg)
    }

    // (b) L'ensemble des clés scorées est EXACTEMENT TERRITOIRE_ORDER. La garde porte sur
    // `Object.keys(body.vms)` et non sur la projection `→ .vm` : une clé aggregate ajoutée à
    // `body.vms` serait absente de TERRITOIRE_CONFIG, donc `undefined`, donc silencieusement
    // filtrée par la projection — le compte serait resté juste (bug attrapé en code review 22-3).
    expect(Object.keys(body.vms).sort()).toEqual([...TERRITOIRE_ORDER].sort())
    const vmsScorees = Object.keys(body.vms)
      .map((k) => TERRITOIRE_CONFIG[k as keyof typeof TERRITOIRE_CONFIG]?.vm)
      .filter((v): v is string => typeof v === 'string')
    expect(vmsScorees).toHaveLength(TERRITOIRE_ORDER.length)
    expect(vmsScorees.filter((v) => AGGREGATE_VMS_A_FALLBACK_GRACIEUX.some((a) => v.includes(a)))).toEqual([])
  })

  it('INV-005 — un nom de VM aggregate posé dans HEALTH_EXPECTED_VMS est REJETÉ (pas scoré)', async () => {
    // Une conf de tenant erronée ne doit pas pouvoir faire entrer une aggregate par l'env :
    // le filtre `allowed` (TERRITOIRE_ORDER) les écarte, puis le fallback rend la liste complète.
    process.env.HEALTH_EXPECTED_VMS = AGGREGATE_VMS_A_FALLBACK_GRACIEUX.join(',')

    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    for (let i = 0; i < TERRITOIRE_ORDER.length; i++) {
      mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    }

    const res = await getHealth()
    const body = await res.json()

    expect(res.status).toBe(200)
    // ⚠️ Les 3 assertions qui suivent sont celles qui MORDENT. `Object.keys(body.vms)` seul ne
    // prouve rien : `emptyVms()` pose toujours les 7 clés, et 7 VMs 'skipped' donnent aussi un
    // 200. Il faut donc exiger 'ok' partout ET le compte de queries — sans quoi supprimer le
    // fallback de sécurité de `getExpectedVms` laisserait ce test vert (code review 22-3).
    expect(Object.keys(body.vms).sort()).toEqual([...TERRITOIRE_ORDER].sort())
    expect(Object.values(body.vms).every((v) => v === 'ok')).toBe(true)
    expect(mockQuery).toHaveBeenCalledTimes(1 + TERRITOIRE_ORDER.length + SONDE_FORME + SONDE_BARRIERE + SONDE_BASCULE)
    const sqlExecute = mockQuery.mock.calls.map((c) => String(c[0])).join('\n')
    for (const agg of AGGREGATE_VMS_A_FALLBACK_GRACIEUX) {
      expect(sqlExecute).not.toContain(agg)
    }
  })

  it('HEALTH_EXPECTED_VMS invalide (vide après filtre) → fallback liste complète', async () => {
    process.env.HEALTH_EXPECTED_VMS = 'foo,bar,baz' // aucune clé valide

    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    for (let i = 0; i < TERRITOIRE_ORDER.length; i++) {
      mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    }

    const res = await getHealth()
    expect(res.status).toBe(200)

    const body = await res.json()
    expect(Object.values(body.vms).every((v) => v === 'ok')).toBe(true)
    expect(mockQuery).toHaveBeenCalledTimes(1 + TERRITOIRE_ORDER.length + SONDE_FORME + SONDE_BARRIERE + SONDE_BASCULE)
  })

  // ───────────────────────────────────────────────────────────────────────────
  //  AC0.bis — story `backlog-exposition-partage-public`.
  //
  //  Le pool est INSTRUMENTÉ, pas modifié : `max: 5` reste intouché tant que le
  //  plafond réel de la base distante n'est pas mesuré (story 2). Ces compteurs
  //  sont ce qui permettra de le décider avec un chiffre au lieu d'une intuition.
  // ───────────────────────────────────────────────────────────────────────────
  describe('AC0.bis — compteurs du pool', () => {
    /**
     * Amorce le mock pour un run complet : `SELECT 1` + une sonde par VM attendue.
     *
     * ⚠️ Le `as never` n'est PAS de la décoration. `vi.mocked(pool.query)` résout sur une
     * surcharge de `pg` dont le paramètre est `void`, si bien que **les 22 occurrences
     * pré-existantes de ce fichier sont autant d'erreurs `tsc`** — invisibles jusqu'ici,
     * puisque `tsc` ne tournait nulle part (c'est précisément ce que l'AC0 vient de brancher).
     * Cette story installe le cliquet ; elle n'a pas le droit d'en dégrader la baseline en
     * ajoutant 6 erreurs de plus. Le vrai correctif est le helper `qr()` typé de
     * `backlog-typage-tests-cliquet` (population B) — il remplacera ce cast **et** les 22
     * voisins d'un coup. Ne pas le généraliser ici : ce serait pré-empter sa conception.
     */
    const amorcerQueriesOk = () => {
      const ok = { rows: [{ '?column?': 1 }] } as never
      mockQuery.mockResolvedValueOnce(ok)
      for (let i = 0; i < TERRITOIRE_ORDER.length; i++) mockQuery.mockResolvedValueOnce(ok)
    }

    it('expose pool: { totalCount, idleCount, waitingCount } dans le body', async () => {
      amorcerQueriesOk()

      const res = await getHealth()
      const body = await res.json()

      expect(body.pool).toEqual({
        totalCount: 3,
        idleCount: 2,
        waitingCount: 0,
        waitingMax: 0,
        waitTotalMs: 0,
      })
    })

    // ─────────────────────────────────────────────────────────────────────────
    //  A7/AC1 — les DEUX CUMULS, à côté des trois photos.
    //
    //  ⛔ Ce que ce cas garde tient en une phrase : les cumuls ne viennent PAS du pool.
    //  Ils sont entretenus par `src/lib/db.ts` sur le passage de chaque acquisition, et
    //  c'est cette différence qui rend le champ utile — la campagne A6 a échoué avec les
    //  trois jauges instantanées sous les yeux, en publiant « max waitingCount : 0 »
    //  pendant que la file montait entre deux sondes espacées de trente secondes.
    // ─────────────────────────────────────────────────────────────────────────
    it('A7/AC1 — expose `waitingMax` et `waitTotalMs`, LUS SUR LE CUMUL et non sur le pool', async () => {
      // Le pool affiche une file VIDE à l'instant t…
      const poolMock = pool as unknown as { waitingCount: number }
      const saved = poolMock.waitingCount
      poolMock.waitingCount = 0
      // …et le cumul, lui, se souvient d'une saturation passée.
      mockCumuls.mockReturnValue({ waitingMax: 7, waitTotalMs: 12_345 })

      amorcerQueriesOk()

      const res = await getHealth()
      const body = await res.json()

      expect(body.pool.waitingCount).toBe(0)
      expect(body.pool.waitingMax).toBe(7)
      expect(body.pool.waitTotalMs).toBe(12_345)

      poolMock.waitingCount = saved
      mockCumuls.mockReturnValue({ waitingMax: 0, waitTotalMs: 0 })
    })

    // MÊME CONTRAT NON NÉGOCIABLE que les trois jauges : un cumul énorme dit qu'il faut LIRE,
    // jamais qu'il faut redémarrer. Le faire entrer dans le scoring ferait boucler Coolify.
    it('A7/AC1 — un cumul énorme ne fait basculer NI le status NI le code HTTP', async () => {
      mockCumuls.mockReturnValue({ waitingMax: 999, waitTotalMs: 86_400_000 })

      amorcerQueriesOk()

      const res = await getHealth()
      const body = await res.json()

      expect(res.status).toBe(200)
      expect(body.status).toBe('ok')
      expect(body.pool.waitingMax).toBe(999)

      mockCumuls.mockReturnValue({ waitingMax: 0, waitTotalMs: 0 })
    })

    // ⚠️ MÊME CONTRAT QUE `native_gpkg`, et pour la même raison : un champ informatif qui
    // entrerait dans le scoring ferait boucler Coolify en restart toutes les 90 s. Un pool
    // saturé est un signal à LIRE, jamais une raison de tuer le container — le redémarrer
    // ne ferait qu'aggraver la saturation qu'il signale.
    it('les compteurs n\'entrent JAMAIS dans le scoring : pool saturé ⇒ status reste ok / HTTP 200', async () => {
      const poolMock = pool as unknown as { totalCount: number; idleCount: number; waitingCount: number }
      const saved = { ...poolMock }
      poolMock.totalCount = 5
      poolMock.idleCount = 0
      poolMock.waitingCount = 42 // file d'attente pleine

      amorcerQueriesOk()

      const res = await getHealth()
      const body = await res.json()

      expect(res.status).toBe(200)
      expect(body.status).toBe('ok')
      expect(body.pool.waitingCount).toBe(42)

      Object.assign(poolMock, saved)
    })

    // Sur une instance où `pg` ne renseignerait pas ces propriétés (mock partiel, version
    // divergente), le health-check ne doit pas rendre `undefined` — il rendrait un JSON de
    // forme instable à un superviseur qui le parse. Repli sur 0, jamais d'absence de clé.
    it('compteurs absents ⇒ 0, jamais undefined (le superviseur parse une forme stable)', async () => {
      const poolMock = pool as unknown as Record<string, unknown>
      const saved = { totalCount: poolMock.totalCount, idleCount: poolMock.idleCount, waitingCount: poolMock.waitingCount }
      delete poolMock.totalCount
      delete poolMock.idleCount
      delete poolMock.waitingCount

      amorcerQueriesOk()

      const res = await getHealth()
      const body = await res.json()

      expect(body.pool).toEqual({
        totalCount: 0,
        idleCount: 0,
        waitingCount: 0,
        waitingMax: 0,
        waitTotalMs: 0,
      })

      Object.assign(poolMock, saved)
    })
  })
})

function emptyVms(status: string) {
  return Object.fromEntries(TERRITOIRE_ORDER.map((k) => [k, status])) as Record<string, string>
}

describe('GET /api/health — sonde de forme `schema_vms` (lot comptage, AC20, INV-005)', () => {
  const vmsOk = () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    for (let i = 0; i < TERRITOIRE_ORDER.length; i++) mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
  }

  it('une VM d’ANCIEN SCHÉMA est NOMMÉE, et le statut reste 200 (INV-005)', async () => {
    vmsOk()
    mockQuery.mockResolvedValueOnce({
      rows: [
        { vm: 'observatoire_especes_catalogue', existe: true, manquantes: ['nb_obs_sp', 'est_repr'] },
        { vm: 'observatoire_taxon_rangs', existe: true, manquantes: [] },
        { vm: 'observatoire_taxon_especes', existe: false, manquantes: ['nb_obs_distinct'] },
      ],
    } as never)
    const res = await getHealth()
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body.status).toBe('ok')
    expect(body.schema_vms.observatoire_especes_catalogue).toEqual({ etat: 'ancien_schema', colonnes_manquantes: ['nb_obs_sp', 'est_repr'] })
    expect(body.schema_vms.observatoire_taxon_rangs.etat).toBe('a_jour')
    expect(body.schema_vms.observatoire_taxon_especes.etat).toBe('absente')
  })

  it('la sonde qui échoue rend `indisponible`, jamais un 503', async () => {
    vmsOk()
    mockQuery.mockRejectedValueOnce(new Error('boom'))
    const res = await getHealth()
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(Object.values(body.schema_vms).every((v) => (v as { etat: string }).etat === 'indisponible')).toBe(true)
  })

  it('la sonde ne lit AUCUNE VM : elle interroge pg_attribute, les noms passent en paramètres', async () => {
    vmsOk()
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    await getHealth()
    const [sql, params] = mockQuery.mock.calls[1 + TERRITOIRE_ORDER.length]
    expect(String(sql)).toContain('pg_attribute')
    expect(String(sql)).not.toMatch(/FROM\s+\S*observatoire_/)
    expect((params as unknown[])[1]).toContain('observatoire_especes_catalogue')
  })
})

describe('GET /api/health : barrière de la source `barriere_source` (story backlog-sensibilite-6a, AC6, INV-005)', () => {
  // SELECT 1, les 7 VMs, puis la sonde de forme : la sonde de barrière vient après.
  const jusquALaBarriere = () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] } as never)
    for (let i = 0; i < TERRITOIRE_ORDER.length; i++) mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] } as never)
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
  }

  it('compte unique qui lit la source : `rompue`, et le 200 reste un 200', async () => {
    jusquALaBarriere()
    mockQuery.mockResolvedValueOnce({ rows: [{ existe: true, lisible: true }] } as never)
    const res = await getHealth()
    const body = await res.json()
    expect(body.barriere_source).toBe('rompue')
    expect(res.status).toBe(200)
    expect(body.status).toBe('ok')
  })

  it('compte application sans droit sur la source : `ok`', async () => {
    jusquALaBarriere()
    mockQuery.mockResolvedValueOnce({ rows: [{ existe: true, lisible: false }] } as never)
    const body = await (await getHealth()).json()
    expect(body.barriere_source).toBe('ok')
  })

  it('base sans gn_synthese (instance mdv) : `sans_objet`, jamais `ok`', async () => {
    jusquALaBarriere()
    mockQuery.mockResolvedValueOnce({ rows: [{ existe: false, lisible: false }] } as never)
    const body = await (await getHealth()).json()
    expect(body.barriere_source).toBe('sans_objet')
  })

  it('sonde en échec : `indisponible`, jamais un 503', async () => {
    jusquALaBarriere()
    mockQuery.mockRejectedValueOnce(new Error('boom'))
    const res = await getHealth()
    expect((await res.json()).barriere_source).toBe('indisponible')
    expect(res.status).toBe(200)
  })

  it('une VM en erreur donne 503 quel que soit l’état de la barrière (elle n’entre pas dans le score)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] } as never)
    mockQuery.mockRejectedValueOnce(new Error('VM absente'))
    for (let i = 1; i < TERRITOIRE_ORDER.length; i++) mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] } as never)
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    mockQuery.mockResolvedValueOnce({ rows: [{ existe: true, lisible: false }] } as never)
    const res = await getHealth()
    const body = await res.json()
    expect(body.barriere_source).toBe('ok')
    expect(res.status).toBe(503)
  })

  it('la sonde lit le catalogue par oid, jamais gn_synthese.synthese par son nom', async () => {
    jusquALaBarriere()
    mockQuery.mockResolvedValueOnce({ rows: [{ existe: true, lisible: false }] } as never)
    await getHealth()
    const sql = String(mockQuery.mock.calls[1 + TERRITOIRE_ORDER.length + 1][0])
    expect(sql).toContain('pg_class')
    expect(sql).toContain('has_any_column_privilege')
    expect(sql).not.toMatch(/FROM\s+gn_synthese\./)
    expect(sql).not.toContain("'gn_synthese.synthese'")
  })
})

describe('GET /api/health : dernière bascule des VMs `bascule_vms` (story backlog-sensibilite-4, AC5, INV-005)', () => {
  // SELECT 1, les 7 VMs, la sonde de forme, la barrière : le journal vient après.
  const jusquAuJournal = () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] } as never)
    for (let i = 0; i < TERRITOIRE_ORDER.length; i++) mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] } as never)
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    mockQuery.mockResolvedValueOnce({ rows: [{ existe: true, lisible: false }] } as never)
  }

  it('bascule refusée : nommée avec ses contrôles en échec, et le 200 reste un 200', async () => {
    jusquAuJournal()
    mockQuery.mockResolvedValueOnce({
      rows: [{ generation: 'txid-7', debut: new Date('2026-11-06T02:00:00Z'), fin: new Date('2026-11-06T02:05:00Z'), verdict: 'refusee', controles: { defaut: { etat: 'echec' }, sentinelles: { etat: 'ok' } } }],
    } as never)
    const res = await getHealth()
    const body = await res.json()
    expect(body.bascule_vms).toEqual({
      etat: 'refusee',
      generation: 'txid-7',
      debut: '2026-11-06T02:00:00.000Z',
      fin: '2026-11-06T02:05:00.000Z',
      controles_non_verts: ['defaut'],
    })
    expect(res.status).toBe(200)
    expect(body.status).toBe('ok')
  })

  it('table absente (instance d’avant la bascule, 42P01) : `indisponible`, jamais un 503', async () => {
    jusquAuJournal()
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('relation "web.journal_bascule_vms" does not exist'), { code: '42P01' }))
    const res = await getHealth()
    expect((await res.json()).bascule_vms.etat).toBe('indisponible')
    expect(res.status).toBe(200)
  })

  it('une VM en erreur donne 503 quel que soit le verdict de la bascule (il n’entre pas dans le score)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] } as never)
    mockQuery.mockRejectedValueOnce(new Error('VM absente'))
    for (let i = 1; i < TERRITOIRE_ORDER.length; i++) mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] } as never)
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    mockQuery.mockResolvedValueOnce({ rows: [{ existe: true, lisible: false }] } as never)
    mockQuery.mockResolvedValueOnce({ rows: [{ generation: 'g', debut: new Date('2026-11-06T02:00:00Z'), fin: new Date('2026-11-06T02:05:00Z'), verdict: 'ok', controles: {} }] } as never)
    const res = await getHealth()
    expect((await res.json()).bascule_vms.etat).toBe('ok')
    expect(res.status).toBe(503)
  })

  it('le journal est lu par vm(), après le score, une ligne, sans agrégat', async () => {
    jusquAuJournal()
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const body = await (await getHealth()).json()
    expect(body.bascule_vms.etat).toBe('aucune')
    const sql = String(mockQuery.mock.calls[1 + TERRITOIRE_ORDER.length + SONDE_FORME + SONDE_BARRIERE][0])
    expect(sql).toMatch(/FROM web\.journal_bascule_vms/)
    expect(sql).not.toMatch(/\b(count|sum|max)\s*\(/i)
  })
})

// ───────────────────────────────────────────────────────────────────────────
//  Story backlog-territoires-5 (D5-7, AC7) : un type de la base (servi par la VM générique)
//  n'est scoré que NOMMÉ `zonage:<id_type>` dans HEALTH_EXPECTED_VMS, jamais d'office ni par sa
//  seule forme (une faute de frappe ou un nom d'agrégat a la forme d'un `id_type`).
// ───────────────────────────────────────────────────────────────────────────
describe('GET /api/health : types de la base (story backlog-territoires-5)', () => {
  const toutRepond = () => mockQuery.mockResolvedValue({ rows: [{ '?column?': 1 }] } as never)
  const sqls = () => mockQuery.mock.calls.map((c) => String(c[0]))

  it('HEALTH_EXPECTED_VMS vide : exactement les 7 historiques, aucune requête sur la VM générique ni le registre', async () => {
    toutRepond()
    const body = await (await getHealth()).json()
    expect(Object.keys(body.vms)).toEqual(TERRITOIRE_ORDER)
    expect(sqls().join('\n')).not.toMatch(/observatoire_zonage|zonage_type|diffusion\./)
  })

  it('`zonage:m5` listé : sondé sur la VM générique, la valeur en paramètre, jamais dans le SQL', async () => {
    process.env.HEALTH_EXPECTED_VMS = 'com,zonage:m5'
    toutRepond()
    const res = await getHealth()
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(Object.keys(body.vms)).toEqual([...TERRITOIRE_ORDER, 'm5'])
    expect(body.vms).toMatchObject({ com: 'ok', m5: 'ok', znieff: 'skipped' })
    const sonde = mockQuery.mock.calls.find(([sql]) => String(sql).includes('observatoire_zonage'))!
    expect(String(sonde[0])).toBe('SELECT 1 FROM web.observatoire_zonage WHERE type_zone = $1 LIMIT 1')
    expect(sonde[1]).toEqual(['m5'])
    expect(sqls().join('\n')).not.toContain('m5')
  })

  it('VM générique en échec pour un type listé : degraded (le type est attendu)', async () => {
    process.env.HEALTH_EXPECTED_VMS = 'com,zonage:m5'
    mockQuery.mockImplementation((async (sql: string) => {
      if (sql.includes('observatoire_zonage')) throw new Error('relation "web.observatoire_zonage" does not exist')
      return { rows: [{ '?column?': 1 }] }
    }) as never)
    const res = await getHealth()
    expect((await res.json()).vms.m5).toBe('error')
    expect(res.status).toBe(503)
  })

  it('un type de la base non préfixé, ou mal formé, est ignoré : liste vide après filtre ⇒ les 7', async () => {
    for (const env of ['m5', 'zonage:M5', 'zonage:5m', 'zonage:', "zonage:m5' OR 1=1"]) {
      mockQuery.mockReset()
      toutRepond()
      process.env.HEALTH_EXPECTED_VMS = env
      const body = await (await getHealth()).json()
      expect(Object.keys(body.vms), env).toEqual(TERRITOIRE_ORDER)
      expect(Object.values(body.vms).every((v) => v === 'ok'), env).toBe(true)
      expect(sqls().join('\n'), env).not.toContain('observatoire_zonage')
    }
  })

  it('`zonage:com` n’ajoute pas un second `com`', async () => {
    process.env.HEALTH_EXPECTED_VMS = 'zonage:com,mailles'
    toutRepond()
    const body = await (await getHealth()).json()
    expect(Object.keys(body.vms)).toEqual(TERRITOIRE_ORDER)
    expect(body.vms).toMatchObject({ mailles: 'ok', com: 'skipped' })
  })
})
