// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story A7 (`backlog-perf-budget-clients-pool`) — AC1 et AC2.
 *
 * Ce que ce fichier prouve :
 *   · les deux cumuls de D2 sont entretenus **sur le passage réel d'une acquisition**, dans les
 *     deux formes que `pg` emprunte (promesse et callback) ;
 *   · `waitingMax` est un MAXIMUM (il ne redescend pas avec la file) ;
 *   · `waitTotalMs` ne compte QUE l'attente en file, jamais l'ouverture d'une connexion ;
 *   · aucun échantillonnage : une file présente sur le pool ne fait bouger aucun compteur tant
 *     qu'aucune acquisition ne passe. ⛔ C'est l'assertion anti-tautologie du fichier : sans
 *     elle, un compteur alimenté par un minuteur passerait tous les autres cas.
 *
 * ⛔ Ce que ce fichier NE prouve PAS : que `pg-pool` remplit bien `waitingCount` au moment où on
 * le lit. Cette preuve-là est de LECTURE (`node_modules/pg-pool/index.js` : `_pendingQueue.push`
 * est synchrone dans `connect()`) et de TERRAIN (la salve de `scripts/diag/`, AC7/AC8).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const espion = vi.hoisted(() => ({
  pools: [] as Record<string, unknown>[],
  // ⛔ Le `connect` BRUT vit ici, et pas sur l'instance : `db.ts` capture la méthode du
  // prototype par `bind` au chargement, puis pose son enveloppe en propriété d'instance.
  // Un test qui réassignerait `pool.connect` écraserait donc l'enveloppe qu'il prétend tester
  // — et passerait au vert en ne mesurant plus rien (faute commise puis corrigée ici même).
  connectImpl: (() => Promise.resolve({})) as (...args: unknown[]) => unknown,
}))

vi.mock('pg', async (importOriginal) => {
  const reel = await importOriginal<typeof import('pg')>()
  class FakePool {
    // Compteurs natifs SIMULÉS — c'est par eux que le test « simule une file » (AC2).
    totalCount = 0
    idleCount = 0
    waitingCount = 0
    /** Méthode de PROTOTYPE — elle délègue au hook que chaque cas de test remplace. */
    connect(...args: unknown[]): unknown {
      return espion.connectImpl(...args)
    }
    query = vi.fn()
    end = vi.fn()
    constructor() {
      espion.pools.push(this as unknown as Record<string, unknown>)
    }
    on() {
      return this
    }
  }
  return { ...reel, default: { ...reel, Pool: FakePool }, Pool: FakePool }
})

import pool, {
  POOL_MAX,
  POOL_WAIT_TOTAL_CEILING_MS,
  poolCumuls,
  observerFilePool,
  cumulerAttentePool,
  __resetPoolCumuls,
} from '../db'

/** Le pool est le module lui-même : l'enveloppe de `connect` y est déjà posée à l'import. */
const faux = pool as unknown as {
  totalCount: number
  idleCount: number
  waitingCount: number
}

/** Acquisition sous enveloppe, forme promesse. */
const acquerir = () => (pool.connect as () => Promise<unknown>)()

/** Met le pool dans l'état « plein, aucun client libre » — celui où une demande attend vraiment. */
function poolSature(file: number): void {
  faux.totalCount = POOL_MAX
  faux.idleCount = 0
  faux.waitingCount = file
}

/** Met le pool dans l'état « un client libre » — une demande y transite sans attendre. */
function poolDetendu(file = 0): void {
  faux.totalCount = POOL_MAX
  faux.idleCount = 2
  faux.waitingCount = file
}

beforeEach(() => {
  __resetPoolCumuls()
  poolDetendu(0)
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

/** Fabrique un `connect` brut dont la résolution est pilotée par le test. */
function connectPilote(): { resoudre: (v?: unknown) => void; rejeter: (e: unknown) => void } {
  let resoudre!: (v?: unknown) => void
  let rejeter!: (e: unknown) => void
  const promesse = new Promise((res, rej) => {
    resoudre = res as (v?: unknown) => void
    rejeter = rej
  })
  espion.connectImpl = () => promesse
  return { resoudre, rejeter }
}

describe('AC2 — `waitingMax` est un maximum, observé au passage', () => {
  it('retient la file observée à l’entrée d’une acquisition', async () => {
    poolSature(4)
    const pilote = connectPilote()
    const attente = acquerir()
    // La file est lue SYNCHRONEMENT, juste après le retour de `connect()` — donc avant même
    // que la demande soit servie. C'est tout l'intérêt : à la résolution, la file a retombé.
    expect(poolCumuls().waitingMax).toBe(4)
    pilote.resoudre({})
    await attente
  })

  it('NE REDESCEND PAS quand la file retombe — c’est un maximum, pas une photo de plus', async () => {
    poolSature(5)
    let p = connectPilote()
    let attente = acquerir()
    p.resoudre({})
    await attente
    expect(poolCumuls().waitingMax).toBe(5)

    // Deuxième acquisition, file vide : le cumul doit rester à 5.
    poolSature(0)
    p = connectPilote()
    attente = acquerir()
    p.resoudre({})
    await attente
    expect(poolCumuls().waitingMax).toBe(5)
  })

  it('⛔ NE BOUGE PAS sans acquisition — aucun échantillonnage n’alimente ces compteurs', () => {
    // Le pool AFFICHE une file de 9 pendant une seconde entière de temps simulé. Si un minuteur
    // ou une sonde périodique alimentait `waitingMax`, cette assertion tomberait.
    poolSature(9)
    vi.advanceTimersByTime(1000)
    expect(poolCumuls().waitingMax).toBe(0)
    expect(poolCumuls().waitTotalMs).toBe(0)
  })
})

describe('AC2 — `waitTotalMs` ne compte QUE l’attente en file', () => {
  it('cumule le temps d’une acquisition faite sur un pool saturé', async () => {
    poolSature(3)
    const pilote = connectPilote()
    const attente = acquerir()
    vi.setSystemTime(Date.now() + 1234)
    pilote.resoudre({})
    await attente
    expect(poolCumuls().waitTotalMs).toBe(1234)
  })

  it('⛔ ne cumule RIEN quand un client est libre — sinon on compterait l’ouverture de connexion', async () => {
    // Le pool a deux clients inactifs : la demande transite par la file de `pg-pool` mais est
    // servie au `nextTick`. La compter ferait monter le cumul sur un pool parfaitement sain,
    // et ce chiffre servirait ensuite à monter `max`.
    poolDetendu(1)
    const pilote = connectPilote()
    const attente = acquerir()
    vi.setSystemTime(Date.now() + 5000)
    pilote.resoudre({})
    await attente
    expect(poolCumuls().waitTotalMs).toBe(0)
    // ⛔ **Et `waitingMax` ne bouge pas NON PLUS — l'assertion inverse consacrait le défaut.**
    // Ce cas explique en trois lignes, juste au-dessus, pourquoi compter la file d'un pool sain
    // fausserait le chiffre qui doit décider `max`… puis il vérifiait que `waitingMax` la
    // comptait quand même (`toBe(1)`), au motif que « les deux compteurs sont indépendants ».
    // Ils ne le sont pas : ils répondent à la MÊME question (« cette demande a-t-elle
    // attendu ? »), et seul l'un des deux appliquait la règle. `pg-pool` pousse dans
    // `_pendingQueue` dès qu'un client inactif existe (`_isFull() || this._idle.length`) : avec
    // 2 clients inactifs, cette demande est servie au `nextTick`, elle n'a jamais patienté.
    // Mesure qui l'a démontré (campagne A7 du 2026-09-14) : « file de 11 » publiée pour 257 ms
    // d'attente cumulée sur 12 requêtes — une file de 11 qui ne produit pas 300 ms d'attente
    // n'est pas une file. Relevé par deux couches de la revue de code A7.
    expect(poolCumuls().waitingMax).toBe(0)
  })

  it('cumule AUSSI l’attente d’une acquisition qui ÉCHOUE, et relance l’erreur telle quelle', async () => {
    // ⚠️ C'est même l'attente qui compte le plus : c'est celle qui a produit un `500` chez un
    // visiteur (famine, `connectionTimeoutMillis`).
    poolSature(5)
    const pilote = connectPilote()
    const attente = acquerir()
    const boum = new Error('timeout exceeded when trying to connect')
    vi.setSystemTime(Date.now() + 5000)
    pilote.rejeter(boum)
    await expect(attente).rejects.toBe(boum)
    expect(poolCumuls().waitTotalMs).toBe(5000)
  })

  it('cumule sur la forme à CALLBACK — le chemin qu’emprunte `pool.query`', async () => {
    // ⛔ Sans l'enveloppe du callback, le chemin DOMINANT de l'application ne serait jamais
    // chronométré : `pool.query` appelle `this.connect(cb)` et la forme à callback rend
    // `undefined`, donc il n'y a aucune promesse à observer.
    poolSature(2)
    let rappelBrut: ((...a: unknown[]) => void) | null = null
    espion.connectImpl = (...args: unknown[]) => {
      rappelBrut = args[0] as (...a: unknown[]) => void
      return undefined
    }
    let servi = false
    const rendu = (pool.connect as (cb: (...a: unknown[]) => void) => unknown)(() => {
      servi = true
    })
    expect(rendu).toBeUndefined()
    expect(poolCumuls().waitingMax).toBe(2)
    vi.setSystemTime(Date.now() + 777)
    rappelBrut!(null, {}, () => {})
    expect(servi).toBe(true)
    expect(poolCumuls().waitTotalMs).toBe(777)
  })
})

describe('AC2 — bornes et robustesse des deux accumulateurs', () => {
  it('`waitTotalMs` SATURE au plafond au lieu de déborder en flottant imprécis', () => {
    cumulerAttentePool(POOL_WAIT_TOTAL_CEILING_MS)
    cumulerAttentePool(10_000)
    expect(poolCumuls().waitTotalMs).toBe(POOL_WAIT_TOTAL_CEILING_MS)
    expect(Number.isSafeInteger(poolCumuls().waitTotalMs)).toBe(true)
  })

  it('ignore les valeurs non mesurables plutôt que de publier `NaN`', () => {
    observerFilePool(Number.NaN)
    observerFilePool(Number.POSITIVE_INFINITY)
    cumulerAttentePool(Number.NaN)
    cumulerAttentePool(-5)
    expect(poolCumuls()).toEqual({ waitingMax: 0, waitTotalMs: 0 })
  })
})
