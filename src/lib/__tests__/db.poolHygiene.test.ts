// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-hygiene-pool-pg` — AC1 à AC9.
 *
 * Ce que ce fichier prouve, et ce qu'il ne prouve PAS :
 *   · il prouve que `src/lib/db.ts` POSE les valeurs décidées, dans les bornes MESURÉES, et que
 *     l'enveloppe de nommage reconnaît les deux coupures ;
 *   · il prouve, avec le VRAI minuteur de `pg`, qu'une requête qui ne résout jamais est REJETÉE ;
 *   · ⛔ il ne prouve PAS la sémantique de `RESET` de PostgreSQL — aucun test unitaire ne le peut.
 *     Cette preuve-là est terrain : `mesures/2026-09-13-pool/` (`SET 5000` → 5s, `RESET` → 45s,
 *     sur le MÊME backend pid, contre la base réelle).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// ── Faux `Pool`, vrai reste de `pg` ──────────────────────────────────────────────────────────
// `vi.hoisted` : la fabrique de `vi.mock` est remontée en tête de fichier, elle ne peut donc pas
// fermer sur une classe déclarée plus bas.
const espionPool = vi.hoisted(() => ({
  configs: [] as Record<string, unknown>[],
  abonnements: {} as Record<string, unknown[]>,
  // ⚠️ `db.ts` REMPLACE `pool.query` par son enveloppe : le mock d'origine n'est plus joignable
  // par `pool.query`. On en garde la référence ici — c'est lui que l'enveloppe appelle.
  queryBrut: null as ReturnType<typeof vi.fn> | null,
  // ⚠️ MÊME PIÈGE sur `connect` depuis A7 (`backlog-perf-budget-clients-pool`, D2) : `db.ts` y
  // pose l'enveloppe qui alimente `waitingMax`/`waitTotalMs`. `pool.connect` n'est donc plus le
  // `vi.fn()` du faux pool, et le piloter par `pool.connect.mockResolvedValueOnce` ÉCRASERAIT
  // l'enveloppe qu'on prétend laisser en place. Le brut vit ici ; `connect` délègue depuis le
  // PROTOTYPE, ce que l'enveloppe (propriété d'instance) masque sans le détruire.
  connectBrut: vi.fn(),
}))

vi.mock('pg', async (importOriginal) => {
  const reel = await importOriginal<typeof import('pg')>()
  class FakePool {
    config: Record<string, unknown>
    query = vi.fn()
    end = vi.fn()
    connect(...args: unknown[]) {
      return espionPool.connectBrut(...args)
    }
    constructor(config: Record<string, unknown>) {
      this.config = config
      espionPool.configs.push(config)
      espionPool.queryBrut = this.query
    }
    on(evenement: string, handler: unknown) {
      ;(espionPool.abonnements[evenement] ||= []).push(handler)
      return this
    }
  }
  return { ...reel, default: { ...reel, Pool: FakePool }, Pool: FakePool }
})

import pool, {
  KEEPALIVE_INITIAL_DELAY_MS,
  POOL_QUERY_TIMEOUT_MS,
  POOL_STATEMENT_TIMEOUT_MS,
  TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS,
  OPTIN_REFETCH_STATEMENT_TIMEOUT_MS,
  DB_QUERY_TIMEOUT,
  DB_POOL_TIMEOUT,
  DB_CONNECTION_LOST,
  LIBELLE_MOTIF_COUPURE,
  PG_STATEMENT_TIMEOUT,
  motifCoupure,
  origineDepuisStack,
  queryWithTimeout,
} from '../db'

const config = () => espionPool.configs[0]

/** Pire temps légitime MESURÉ : max de `regne/183716/structure` sur 653 cycles du cron. */
const PIRE_TEMPS_LEGITIME_MS = 29_280
/** `SHOW statement_timeout` d'une instance en service, mesuré le 2026-09-13. */
const STATEMENT_TIMEOUT_SERVEUR_MS = 60_000

describe('AC1–AC4 — les réglages posés, et ceux qui ne bougent pas', () => {
  it('AC1 — keepAlive actif, avec un délai de première sonde explicite', () => {
    expect(config().keepAlive).toBe(true)
    expect(config().keepAliveInitialDelayMillis).toBe(KEEPALIVE_INITIAL_DELAY_MS)
    // Le délai doit rester SOUS `idleTimeoutMillis` : au-dessus, une connexion serait recyclée
    // avant d'avoir été sondée une seule fois, et le réglage ne servirait à rien.
    expect(KEEPALIVE_INITIAL_DELAY_MS).toBeLessThan(config().idleTimeoutMillis as number)
  })

  it('AC2 — query_timeout STRICTEMENT au-dessus du pire temps légitime mesuré, sous le plafond serveur', () => {
    expect(config().query_timeout).toBe(POOL_QUERY_TIMEOUT_MS)
    expect(POOL_QUERY_TIMEOUT_MS).toBeGreaterThan(PIRE_TEMPS_LEGITIME_MS)
    expect(POOL_QUERY_TIMEOUT_MS).toBeLessThanOrEqual(STATEMENT_TIMEOUT_SERVEUR_MS)
  })

  it('AC3 — statement_timeout par défaut posé sur CHAQUE connexion, STRICTEMENT au-dessus du query_timeout', () => {
    expect(config().options).toContain(`-c statement_timeout=${POOL_STATEMENT_TIMEOUT_MS}`)
    // ⛔ `toBeGreaterThan`, PAS `toBeGreaterThanOrEqual` : le commentaire de
    // `POOL_STATEMENT_TIMEOUT_MS` fonde toute sa valeur sur l'ÉCART — c'est lui qui rend
    // l'ordre des deux coupures déterministe, donc la question « lequel des deux a coupé ? »
    // soluble. À valeurs égales, elle n'a plus de réponse et les deux nombres n'ont plus de
    // raison d'être deux. L'étape 2 du runbook 08 invite à rebaisser les deux valeurs.
    // ⚠️ Ces deux assertions avaient été **absorbées par le test `jit=off`** lors de A5 : le
    // test qui porte « STRICTEMENT au-dessus » dans son nom ne vérifiait plus rien de tel, et
    // le jour où le contournement JIT sera retiré, elles seraient parties avec lui, en
    // silence. Revue adverse du 2026-09-13.
    expect(POOL_STATEMENT_TIMEOUT_MS).toBeGreaterThan(POOL_QUERY_TIMEOUT_MS)
    expect(POOL_STATEMENT_TIMEOUT_MS).toBeLessThanOrEqual(STATEMENT_TIMEOUT_SERVEUR_MS)
  })

  it('A5/AC14 — ORDRE des QUATRE plafonds, sur les valeurs RÉELLES : route < client < pool < serveur', () => {
    // ⛔ **C'est ici que cet ordre est gardé, et nulle part ailleurs.** La même assertion
    // existe dans `src/app/api/__tests__/territoires-degrade-volume.test.ts`, mais les trois
    // constantes y viennent du `vi.mock('@/lib/db')` du fichier : elle **compare le mock à
    // lui-même**. Mutation vérifiée en revue adverse le 2026-09-13 — porter la vraie
    // ceinture à 50 s laissait la suite entièrement verte.
    //
    // Ce que l'ordre achète : au-delà du `query_timeout` du client `pg`, c'est le client qui
    // coupe, et il coupe **sans `57014`** ⇒ le `catch` des deux routes ne reconnaît plus la
    // coupure ⇒ le `500` d'avant la story revient, sur une suite verte.
    expect(TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS).toBeLessThan(POOL_QUERY_TIMEOUT_MS)
    expect(POOL_QUERY_TIMEOUT_MS).toBeLessThan(POOL_STATEMENT_TIMEOUT_MS)
    expect(POOL_STATEMENT_TIMEOUT_MS).toBeLessThanOrEqual(STATEMENT_TIMEOUT_SERVEUR_MS)
  })

  it('A8 — la ceinture garde une MARGE sous le `query_timeout` client, pas seulement le rang', () => {
    // ⛔ **`<` ne suffit plus depuis A8, et c'est la seule chose que la story a ajoutée au
    // risque.** L'ordre ci-dessus est satisfait par `34_999 < 35_000` : un `<` vrai, une marge
    // d'une milliseconde, et une COURSE entre les deux coupures. Le perdant de cette course est
    // toujours le même — quand le client tranche en premier, il coupe **sans `57014`**, le
    // `catch` des deux routes ne reconnaît plus la coupure, et le `500` d'avant A5 revient.
    // C'est `A5-revue-3`, refermé par A7 : on ne le rouvre pas par une marge trop mince.
    //
    // ⚠️ A5 avait 15 s de marge (20 s contre 35) ; **A8 n'en a plus que 5** (30 contre 35),
    // parce qu'elle a monté la ceinture pour couper 26 ouvertures de moins sur 654. Le rang
    // seul ne dit plus rien de la sûreté : c'est la marge qu'il faut garder.
    //
    // **Le plancher est choisi, pas copié.** Ce qui doit tenir dans cette fenêtre est l'aller-
    // retour d'annulation de PostgreSQL (`57014` émis, remonté par `pg`) — sous la seconde sur
    // toutes les mesures du lot. Une seconde est donc un plancher de SÛRETÉ, très au-dessous
    // de la marge réelle (5 000 ms) : il n'interdit pas de rebaisser la ceinture, il interdit
    // de la coller au `query_timeout`. ⛔ Ne pas le remonter à 5 000 pour « figer l'état
    // d'aujourd'hui » : la ceinture DOIT pouvoir redescendre quand la requête baissera, et un
    // plancher calé sur la valeur courante l'empêcherait sans rien protéger de plus.
    expect(POOL_QUERY_TIMEOUT_MS - TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS).toBeGreaterThanOrEqual(1_000)

    // ⛔ **BORNE BASSE — et son absence était le trou le plus grave du lot** (revue adverse du
    // 2026-09-14, mutation exécutée : à `0`, les 32 cas de ce fichier restaient VERTS).
    //
    // Les deux assertions ci-dessus ne bornent la ceinture que par le HAUT. `0` les satisfait
    // toutes les deux (`0 < 35_000` ; `35_000 − 0 ≥ 1_000`) — et `SET statement_timeout = 0`
    // **DÉSACTIVE** le plafond côté PostgreSQL : la ceinture n'existe plus, la requête court
    // jusqu'au client, et le tableau des quatre plafonds de `db.ts` devient faux sans qu'une
    // seule assertion rougisse. Une valeur **négative** est pire : le `SET` lui-même lève
    // `22023`, qui n'est ni `57014` ni un motif reconnu ⇒ **500 à chaque appel** des deux routes.
    //
    // Le plancher est le même que celui de la marge, et pour la même raison : il interdit
    // l'absurde sans empêcher la ceinture de redescendre quand la requête baissera.
    expect(TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS).toBeGreaterThanOrEqual(1_000)

    // ⚠️ Le commentaire de `db.ts` promet que la ceinture est le plus bas des QUATRE plafonds.
    // L'assertion d'ordre ci-dessus ne la compare qu'au client ; par transitivité elle couvre
    // les deux suivants, mais seulement tant que la chaîne complète est asserée dans le MÊME
    // cas. Elle l'est — et cette ligne le rend explicite plutôt que déductible.
    expect(TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS).toBeLessThan(POOL_STATEMENT_TIMEOUT_MS)
  })

  it('A5 — les options portent AUSSI `jit=off` : le désamorçage de la mine PostGIS', () => {
    // ⛔ Sur un serveur au code compilé de PostGIS cassé, tout plan de coût > 500 000 touchant une
    // fonction PostGIS tue le backend (`postgis-3.index.bc` illisible par LLVM). La mine est masquée par
    // une sous-estimation de statistiques : un `ANALYZE` la ferait sauter. Vérifié sur la base
    // réelle le 2026-09-13, avant/après : `mesures/2026-09-13-pnr/15-jit-off-preuve.txt`.
    // ⚠️ Ce réglage n'a AUCUN coût mesuré ici : aucun plan du dépôt n'amortit une compilation.
    expect(config().options).toContain('-c jit=off')
  })

  it('AC3 — `PGOPTIONS` de l’instance est PRÉSERVÉ, et notre plafond reste le dernier mot', async () => {
    // ⚠️ `config.options` court-circuite `process.env.PGOPTIONS` (`pg/lib/connection-parameters
    // .js:9-20,83`). Poser `options` nu coupait donc en silence la seule échappatoire d'un
    // tenant pour régler son pool applicatif (cas mesuré : `max_parallel_workers_per_gather=0`
    // sur une instance dont le `/dev/shm` est à 64 Mo). Revue adverse du 2026-09-13.
    const avant = process.env.PGOPTIONS
    // ⚠️ Le rechargement construit un SECOND faux pool, qui écrase `queryBrut` dans l'espion
    // partagé — les tests AC9 tiennent leur référence depuis l'import de tête. On la rend.
    const queryBrutOrigine = espionPool.queryBrut
    process.env.PGOPTIONS = '-c max_parallel_workers_per_gather=0'
    try {
      vi.resetModules()
      const nb = espionPool.configs.length
      await import('../db')
      const recharge = espionPool.configs[nb] as Record<string, unknown>
      const options = recharge.options as string
      expect(options).toContain('-c max_parallel_workers_per_gather=0')
      expect(options).toContain(`-c statement_timeout=${POOL_STATEMENT_TIMEOUT_MS}`)
      // À clés égales libpq retient la DERNIÈRE : notre plafond ne doit pas pouvoir être
      // desserré depuis l'environnement.
      expect(options.indexOf('statement_timeout')).toBeGreaterThan(
        options.indexOf('max_parallel_workers_per_gather'),
      )
    } finally {
      if (avant === undefined) delete process.env.PGOPTIONS
      else process.env.PGOPTIONS = avant
      espionPool.queryBrut = queryBrutOrigine
      vi.resetModules()
    }
  })

  it('AC4 — max, idleTimeoutMillis et connectionTimeoutMillis sont INCHANGÉS', () => {
    expect(config().max).toBe(5)
    expect(config().idleTimeoutMillis).toBe(60000)
    expect(config().connectionTimeoutMillis).toBe(5000)
  })

  it('AC4 — le commentaire de refus de `max` est conservé, et il nomme ses deux raisons', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const source = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/db.ts'), 'utf8')
    expect(source).toContain('⛔ `max` INTOUCHÉ — décision datée du 2026-08-07')
    expect(source).toContain('too many clients already')
    expect(source).toContain('PAR INSTANCE de fonction')
  })

  it('AC3/AC5 — le plafond par défaut n’est PAS posé par `pool.on(\'connect\')` : ce serait le piège du RESET', () => {
    // ⛔ Garde de mécanisme, pas de valeur. `pool.on('connect', … SET statement_timeout …)` pose
    // le même plafond mais le rend INVISIBLE au `RESET` de `queryWithTimeout`, qui revient alors
    // au plafond du SERVEUR. Le défaut serait silencieux : mêmes réglages affichés, connexion
    // ressortie du pool avec un autre plafond.
    expect(espionPool.abonnements['connect'] ?? []).toHaveLength(0)
    expect(Object.keys(espionPool.abonnements)).toEqual(['error'])
  })
})

describe('AC7–AC8 — une requête qui ne résout JAMAIS est rejetée, pas suspendue', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('rejette au terme du query_timeout, avec le VRAI minuteur de `pg`', async () => {
    // Vrai `Client` de `pg`, JAMAIS connecté : sa requête ne peut pas résoudre, et c'est le
    // minuteur interne de `pg` (pas le nôtre) qui doit la rejeter. Aucune I/O : `connect()`
    // n'est pas appelé, l'hôte est une adresse de documentation.
    const { Client } = await vi.importActual<typeof import('pg')>('pg')
    const client = new Client({
      host: '203.0.113.1',
      query_timeout: POOL_QUERY_TIMEOUT_MS,
    })

    let etat: 'pendante' | 'rejetee' | 'resolue' = 'pendante'
    let erreur: unknown
    const promesse = client.query('SELECT 1').then(
      () => { etat = 'resolue' },
      (e: unknown) => { etat = 'rejetee'; erreur = e },
    )

    // Juste AVANT l'échéance : toujours pendante — sinon le réglage couperait des requêtes
    // légitimes, ce que l'AC2 interdit.
    await vi.advanceTimersByTimeAsync(POOL_QUERY_TIMEOUT_MS - 1)
    expect(etat).toBe('pendante')

    await vi.advanceTimersByTimeAsync(2)
    await promesse
    expect(etat).toBe('rejetee')
    expect(motifCoupure(erreur)).toBe('client')
  })
})

describe('AC9 — les deux coupures portent un NOM', () => {
  it('reconnaît la coupure SERVEUR par son code PostgreSQL', () => {
    expect(motifCoupure({ code: PG_STATEMENT_TIMEOUT, message: 'canceling statement due to statement timeout' })).toBe('serveur')
    expect(PG_STATEMENT_TIMEOUT).toBe('57014')
  })

  it('reconnaît la coupure CLIENT, que `pg` livre SANS code', () => {
    // Mesuré le 2026-09-13 : `code === undefined`, seul le message distingue. C'est pourquoi on
    // la baptise nous-mêmes — un appelant ne doit pas dépendre d'une chaîne interne de `pg`.
    expect(motifCoupure({ code: undefined, message: 'Query read timeout' })).toBe('client')
    expect(motifCoupure({ code: DB_QUERY_TIMEOUT, message: 'Query read timeout' })).toBe('client')
  })

  it('reconnaît la FAMINE DU POOL, le mode de panne qui restait MUET', () => {
    // ⚠️ Ajouté en revue adverse le 2026-09-13. `connectionTimeoutMillis` rejette AVANT d'avoir
    // obtenu un client : la requête n'atteint jamais Postgres, l'erreur n'a PAS de code, et
    // aucune des deux branches de requête ne la reconnaissait ⇒ des 500 sans une ligne `[db]`.
    // Mesuré dans les campagnes de cette story : 3 × ~5,1 s, dont `/api/data/statuts/`, une
    // route à 0,44 s depuis le VPS. C'est « le 500 que personne ne sait rattacher à rien » que
    // D4 existe pour tuer. Message : `node_modules/pg-pool/index.js:224`.
    expect(motifCoupure({ code: undefined, message: 'timeout exceeded when trying to connect' })).toBe('pool')
    expect(motifCoupure({ code: DB_POOL_TIMEOUT, message: 'timeout exceeded when trying to connect' })).toBe('pool')
  })

  // ─────────────────────────────────────────────────────────────────────────────────────
  //  B11 — DEUX formes manquaient, pas une, et la seconde est une FAMINE qui sortait en 500.
  //
  //  ⚠️ Versions sous lesquelles les chaînes ci-dessous ont été relevées, le 2026-09-15 :
  //     `pg@8.20.0` (`lib/client.js:180`) et `pg-pool@3.13.0` (`index.js:224` et `index.js:276`).
  //     ⛔ Elles sont INTERNES à ces paquets : un bump peut les reformuler sans que rien ne
  //     rougisse ici (`A7-suite-7`, non fermé et annoté). Écrire la version au-dessus des
  //     constantes est ce qui rend le pari RELISIBLE, pas ce qui le supprime.
  // ─────────────────────────────────────────────────────────────────────────────────────

  it('B11 — reconnaît la CONNEXION PERDUE (socket morte), un motif à part entière', () => {
    // `pg@8.20.0`, `lib/client.js:180`, branche `_ending === false` de `con.once('end')`.
    // ⛔ Ce n'est NI `'client'` (le client n'a pas renoncé) NI `'pool'` (un client avait bien été
    // obtenu) : tunnel SSH redémarré, `pg_terminate_backend`, ou le `FATAL` du code compilé de PostGIS.
    expect(motifCoupure({ code: undefined, message: 'Connection terminated unexpectedly' })).toBe('connexion')
    expect(motifCoupure({ code: DB_CONNECTION_LOST, message: 'Connection terminated unexpectedly' })).toBe('connexion')
  })

  it('B11 — la SECONDE forme de famine (`pg-pool:276`) est classée `pool`, pas `connexion`', () => {
    // ⛔ Trouvaille de B11, absente d'`A8-revue-5`. `pg-pool` a DEUX chemins de dépassement de
    // `connectionTimeoutMillis` : la file qui expire (`index.js:224`, reconnue depuis A7) ET la
    // création d'un client neuf dont la connexion TCP/TLS dépasse le délai (`index.js:276`).
    // La seconde n'était reconnue par personne ⇒ 500 non trié sur les DIX-SEPT routes, `points`
    // et `calendar` comprises. C'est le chemin qu'emprunte un tunnel SSH qui vient de redémarrer.
    //
    // ⛔ Le piège est le PRÉFIXE : son message commence par `'Connection terminated'`, comme la
    // socket morte. Le classer `'connexion'` enverrait l'opérateur réparer un lien alors que
    // c'est le POOL qui est à sec — les deux remèdes sont opposés.
    expect(motifCoupure({ code: undefined, message: 'Connection terminated due to connection timeout' })).toBe('pool')
  })

  it('B11/D4 — `Connection terminated` NU n’est PAS trié : c’est notre propre `pool.end()`', () => {
    // Même ligne de `pg` (`lib/client.js:180`), branche `_ending === true`. La trier rendrait un
    // 503 de PRODUCTION pendant un arrêt VOLONTAIRE, et masquerait dans le journal le seul cas où
    // « la connexion s'est fermée » n'est PAS un incident.
    //
    // ⚠️ La distinction tient à UN MOT. Ce test existe pour qu'un `startsWith('Connection
    // terminated')` « simplificateur » rougisse au lieu de faire entrer les deux.
    expect(motifCoupure({ code: undefined, message: 'Connection terminated' })).toBeNull()
  })

  it('B11 — chaque motif a un libellé COURT, et la table est exhaustive', () => {
    // ⛔ Une seule table, partagée par la ligne `[db]` et par la ligne `[route]` de
    // `reponseCoupure.ts`. Deux tables recopiées divergeraient au premier motif ajouté — ce qui
    // est EXACTEMENT ce qu'a coûté le quatrième motif aux trois call-sites historiques.
    expect(Object.keys(LIBELLE_MOTIF_COUPURE).sort()).toEqual(['client', 'connexion', 'pool', 'serveur'])
    expect(LIBELLE_MOTIF_COUPURE.pool).toBe('FAMINE DU POOL')
    expect(LIBELLE_MOTIF_COUPURE.connexion).toBe('CONNEXION PERDUE')
  })

  it('B11/AC9 — la connexion perdue est BAPTISÉE `DB_CONNECTION_LOST` et journalisée', async () => {
    const erreurs: string[] = []
    const espion = vi.spyOn(console, 'error').mockImplementation((...a) => { erreurs.push(a.join(' ')) })
    try {
      // Forme BRUTE telle que `pg` la lève : aucun `code`, un message interne.
      const morte = Object.assign(new Error('Connection terminated unexpectedly'), { code: undefined })
      espionPool.queryBrut?.mockRejectedValueOnce(morte)

      await expect(pool.query('SELECT x FROM t WHERE y = $1', ['secret-http'])).rejects.toBe(morte)

      // 1. Nommée — un appelant peut tester un `code`, pas une chaîne interne de `pg`.
      expect((morte as { code?: unknown }).code).toBe(DB_CONNECTION_LOST)
      expect(motifCoupure(morte)).toBe('connexion')
      // 2. Journalisée, et le journal ne dit NI « trop long » NI « aucun client obtenu ».
      expect(erreurs).toHaveLength(1)
      expect(erreurs[0]).toContain('CONNEXION PERDUE')
      expect(erreurs[0]).toContain(DB_CONNECTION_LOST)
      expect(erreurs[0]).not.toContain('FAMINE DU POOL')
      expect(erreurs[0]).not.toContain(PG_STATEMENT_TIMEOUT)
      // 3. Et jamais les paramètres : ils portent des entrées HTTP.
      expect(erreurs[0]).not.toContain('secret-http')
    } finally {
      espion.mockRestore()
    }
  })

  it('ne s’approprie AUCUNE autre erreur — notamment pas les replis gracieux d’INV-005', () => {
    // INV-005 (énoncé canonique: docs/invariants/README.md) — le repli gracieux des VMs aggregates
    // repose sur `PG_UNDEFINED` ; si l’enveloppe s’appropriait ces codes, elle le romprait.
    expect(motifCoupure({ code: '42P01', message: 'relation does not exist' })).toBeNull()
    expect(motifCoupure({ code: '42703' })).toBeNull()
    expect(motifCoupure(new Error('boom'))).toBeNull()
    expect(motifCoupure(null)).toBeNull()
    expect(motifCoupure('Query read timeout')).toBeNull()
  })

  it('nomme la ROUTE, en développement comme en production', () => {
    const dev = [
      'Error: Query read timeout',
      '    at /app/node_modules/pg-pool/index.js:45:11',
      '    at async chargerDonnees (/Users/x/Projets/obs/src/app/api/taxons/[rang]/[cd_ref]/territoires/route.ts:3:10)',
    ].join('\n')
    expect(origineDepuisStack(dev)).toBe('app/api/taxons/[rang]/[cd_ref]/territoires/route.ts')

    const prod = [
      'Error: Query read timeout',
      '    at /var/task/node_modules/pg-pool/index.js:45:11',
      '    at async /var/task/.next/server/app/api/especes/catalogue/route.js:1:2345',
    ].join('\n')
    expect(origineDepuisStack(prod)).toBe('app/api/especes/catalogue/route.js')
  })

  it('nomme une route placée dans un GROUPE de routes, sans la tronquer', () => {
    // App Router autorise `app/(public)/…`. La classe d'origine excluait `)` et rendait
    // `app/(public` — un fragment rattachable à rien. Revue adverse du 2026-09-13.
    const stack = [
      'Error: Query read timeout',
      '    at /app/node_modules/pg-pool/index.js:45:11',
      '    at async /app/src/app/(public)/api/territoires/calendar/route.ts:12:3',
    ].join('\n')
    expect(origineDepuisStack(stack)).toBe('app/(public)/api/territoires/calendar/route.ts')
  })

  it('ne présente JAMAIS un fichier de `node_modules` comme un fichier du dépôt', () => {
    // Un paquet qui publie ses sources (`node_modules/next/src/…`) ressortait en
    // `src/server/lib/x.js` : le lecteur du journal croyait lire un fichier du projet.
    const stack = [
      'Error: Query read timeout',
      '    at /app/node_modules/pg-pool/index.js:45:11',
      '    at foo (/var/task/node_modules/next/src/server/lib/x.js:1:2)',
      '    at async /var/task/.next/server/app/api/data/synthese/route.js:1:99',
    ].join('\n')
    expect(origineDepuisStack(stack)).toBe('app/api/data/synthese/route.js')

    // Et quand il n'y a QUE cette frame, elle ne doit pas se déguiser en `src/…` du dépôt.
    const seule = [
      'Error: boom',
      '    at foo (/var/task/node_modules/next/src/server/lib/x.js:1:2)',
    ].join('\n')
    expect(origineDepuisStack(seule)).not.toBe('src/server/lib/x.js')
  })

  it('ne publie JAMAIS le chemin personnel d’un poste de développement', () => {
    // ⛔ Ce fichier écarte déjà les paramètres SQL parce qu'ils portent des entrées HTTP ; il
    // n'a pas à déverser le nom de l'utilisateur par l'autre bout. Repli 2, revue du 2026-09-13.
    const stack = [
      'Error: boom',
      '    at traiter (/Users/prenom.nom/Projets/obs-territoire-mdv/build/out/worker.js:9:1)',
    ].join('\n')
    const origine = origineDepuisStack(stack)
    expect(origine).not.toContain('/Users/prenom.nom')
    expect(origine).toContain('out/worker.js')
  })

  it('ne rend JAMAIS « origine inconnue » quand une frame exploitable existe', () => {
    const horsApp = [
      'Error: Query read timeout',
      '    at /app/node_modules/pg-pool/index.js:45:11',
      '    at async getListeLrPreferee (/Users/x/Projets/obs/src/lib/statutsConfigServer.ts:168:5)',
    ].join('\n')
    // Le numéro de ligne est volontairement retiré, comme pour les frames `app/` : ce qu'on veut
    // lire dans un journal de production est un FICHIER, stable d'un build à l'autre.
    expect(origineDepuisStack(horsApp)).toBe('src/lib/statutsConfigServer.ts')
    expect(origineDepuisStack(undefined)).toBe('origine inconnue')
  })
})

describe('AC9 — l’enveloppe de `pool.query` journalise et baptise, sans rien changer d’autre', () => {
  let erreurs: string[]
  let espion: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    erreurs = []
    espion = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { erreurs.push(String(a[0])) })
  })
  afterEach(() => espion.mockRestore())

  it('baptise la coupure client d’un code stable et nomme route + motif', async () => {
    const err = Object.assign(new Error('Query read timeout'), {
      stack: 'Error: Query read timeout\n    at async /var/task/.next/server/app/api/territoires/points/route.js:1:99',
    })
    ;espionPool.queryBrut!.mockRejectedValueOnce(err)

    await expect(pool.query('SELECT nb_obs FROM x WHERE insee = $1', ['80021'])).rejects.toBe(err)
    expect((err as { code?: string }).code).toBe(DB_QUERY_TIMEOUT)
    expect(erreurs).toHaveLength(1)
    expect(erreurs[0]).toContain('coupure CLIENT')
    expect(erreurs[0]).toContain(DB_QUERY_TIMEOUT)
    expect(erreurs[0]).toContain('origine=app/api/territoires/points/route.js')
    expect(erreurs[0]).toContain('sql=SELECT nb_obs FROM x WHERE insee = $1')
  })

  it('⛔ ne journalise JAMAIS les paramètres : ils portent des entrées HTTP', async () => {
    const err = Object.assign(new Error('canceling statement due to statement timeout'), { code: PG_STATEMENT_TIMEOUT })
    ;espionPool.queryBrut!.mockRejectedValueOnce(err)
    await expect(pool.query('SELECT 1 WHERE nom = $1', ['Camille Exemple'])).rejects.toBe(err)
    expect(erreurs[0]).toContain('coupure SERVEUR')
    expect(erreurs.join('\n')).not.toContain('Camille Exemple')
  })

  it('laisse passer toute autre erreur SANS la journaliser ni la modifier', async () => {
    const err = Object.assign(new Error('relation does not exist'), { code: '42P01' })
    ;espionPool.queryBrut!.mockRejectedValueOnce(err)
    await expect(pool.query('SELECT 1')).rejects.toBe(err)
    expect((err as { code?: string }).code).toBe('42P01')
    expect(erreurs).toHaveLength(0)
  })

  it('ne touche pas au chemin nominal', async () => {
    ;espionPool.queryBrut!.mockResolvedValueOnce({ rows: [{ v: 42 }] })
    await expect(pool.query('SELECT 42 AS v')).resolves.toEqual({ rows: [{ v: 42 }] })
    expect(erreurs).toHaveLength(0)
  })
})

describe('AC5–AC6 — le piège du RESET de `queryWithTimeout`', () => {
  /**
   * Backend PostgreSQL simulé. La règle modélisée est celle de PostgreSQL, pas la nôtre :
   * `RESET` restaure « la valeur qu'aurait le paramètre si aucun SET n'avait été émis », donc
   * celle des **options de démarrage** si elles existent, sinon celle du **serveur**.
   *
   * ⚠️ Ce modèle ne PROUVE pas la règle (la preuve est terrain, `mesures/2026-09-13-pool/`).
   * Il rend visible sa CONSÉQUENCE : deux façons de poser le même plafond ne laissent pas la
   * même connexion derrière elles.
   */
  function backendSimule(optionsDemarrage: string | undefined, defautServeurMs: number) {
    const parOptions = optionsDemarrage?.match(/statement_timeout=(\d+)/)?.[1]
    const defautSession = parOptions ?? String(defautServeurMs)
    let courant = defautSession
    const query = vi.fn(async (sql: string) => {
      const set = /^SET statement_timeout = (\d+)$/.exec(sql)
      if (set) { courant = set[1]; return { rows: [] } }
      if (sql === 'RESET statement_timeout') { courant = defautSession; return { rows: [] } }
      return { rows: [{ ok: 1 }] }
    })
    return { client: { query, release: vi.fn() }, plafondCourant: () => courant }
  }

  it('AC5 — la connexion rendue au pool porte le plafond du POOL, pas celui du serveur', async () => {
    const backend = backendSimule(config().options as string, STATEMENT_TIMEOUT_SERVEUR_MS)
    ;espionPool.connectBrut.mockResolvedValueOnce(backend.client)

    await queryWithTimeout('SELECT 1', [])

    expect(backend.client.query).toHaveBeenCalledWith(`SET statement_timeout = ${OPTIN_REFETCH_STATEMENT_TIMEOUT_MS}`)
    expect(backend.client.query).toHaveBeenCalledWith('RESET statement_timeout')
    expect(backend.client.release).toHaveBeenCalled()
    expect(backend.plafondCourant()).toBe(String(POOL_STATEMENT_TIMEOUT_MS))
    expect(backend.plafondCourant()).not.toBe(String(STATEMENT_TIMEOUT_SERVEUR_MS))
  })

  it('AC5 — contre-épreuve : sans `options`, le même RESET rendrait une connexion au plafond SERVEUR', async () => {
    // C'est l'état qu'aurait produit `pool.on('connect', … SET …)`. Le test n'existe pas pour
    // valider une alternative : il existe pour que le défaut cesse d'être invisible.
    const backend = backendSimule(undefined, STATEMENT_TIMEOUT_SERVEUR_MS)
    ;espionPool.connectBrut.mockResolvedValueOnce(backend.client)
    await queryWithTimeout('SELECT 1', [])
    expect(backend.plafondCourant()).toBe(String(STATEMENT_TIMEOUT_SERVEUR_MS))
  })

  it('AC6 — un RESET impossible (connexion morte) ne MASQUE pas l’erreur d’origine', async () => {
    const origine = Object.assign(new Error('canceling statement due to statement timeout'), { code: PG_STATEMENT_TIMEOUT })
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.startsWith('SET ')) return { rows: [] }
        if (sql === 'RESET statement_timeout') throw new Error('Connection terminated unexpectedly')
        throw origine
      }),
      release: vi.fn(),
    }
    ;espionPool.connectBrut.mockResolvedValueOnce(client)

    await expect(queryWithTimeout('SELECT pg_sleep(10)', [])).rejects.toBe(origine)
    expect(client.release).toHaveBeenCalled()
  })

  // ─────────────────────────────────────────────────────────────────────────────────────
  //  A7/AC6 (moitié `db.ts`) — L'ACQUISITION AUSSI PEUT ÉCHOUER, ET ELLE ÉCHOUAIT EN MUET.
  //
  //  ⛔ `pool.connect()` vivait AU-DESSUS de toute garde de `queryWithTimeout`. Un échec
  //  d'acquisition (`connectionTimeoutMillis`, 5 s) rejette avec `code === undefined` et le
  //  seul message interne de `pg-pool` : il ne passait donc par `journaliserCoupure` ni pour
  //  être baptisé, ni pour être journalisé. Les deux routes gardées d'A5 testant
  //  `code === '57014'`, cette branche rendait un **500** — ce qu'A5 existe pour supprimer.
  //
  //  ⚠️ Mutation vérifiée le 2026-09-14 : remettre `const client = await pool.connect()` au-
  //  dessus du `try` laissait les 28 cas de ce fichier VERTS. Ces trois-ci sont ce qui mord.
  // ─────────────────────────────────────────────────────────────────────────────────────

  it('A7/AC6 — un échec d’ACQUISITION est BAPTISÉ `DB_POOL_TIMEOUT` et journalisé', async () => {
    const erreurs: string[] = []
    const espion = vi.spyOn(console, 'error').mockImplementation((...a) => { erreurs.push(a.join(' ')) })
    try {
      // Forme BRUTE, telle que `pg-pool` la lève : aucun `code`, un message interne.
      const famine = Object.assign(new Error('timeout exceeded when trying to connect'), {
        code: undefined,
      })
      espionPool.connectBrut.mockRejectedValueOnce(famine)

      await expect(queryWithTimeout('SELECT lourd FROM t WHERE x = $1', ['secret-http'])).rejects.toBe(famine)

      // 1. L'erreur est NOMMÉE — c'est ce qui permet aux routes de la classer sans comparer
      //    une chaîne interne de `pg`, qui peut changer d'une version à l'autre en silence.
      expect((famine as { code?: unknown }).code).toBe(DB_POOL_TIMEOUT)
      expect(motifCoupure(famine)).toBe('pool')
      // 2. Elle est JOURNALISÉE, et le journal dit qu'aucune connexion n'a été obtenue —
      //    pas « c'était trop long », qui enverrait l'opérateur optimiser une requête qui
      //    n'a jamais été exécutée.
      expect(erreurs).toHaveLength(1)
      expect(erreurs[0]).toContain(DB_POOL_TIMEOUT)
      expect(erreurs[0]).toContain('FAMINE DU POOL')
      expect(erreurs[0]).not.toContain(PG_STATEMENT_TIMEOUT)
      // 3. Et jamais les paramètres : ils portent des entrées HTTP.
      expect(erreurs[0]).not.toContain('secret-http')
    } finally {
      espion.mockRestore()
    }
  })

  it('A7/AC6 — sans client, AUCUN `release()` n’est tenté : la famine ne peut pas être masquée', async () => {
    // ⛔ Le `try` de l'acquisition est SÉPARÉ de celui du bas, et il le faut : un `finally`
    // commun appellerait `client.release()` sur `undefined`, et la `TypeError` remplacerait
    // la famine — c'est-à-dire la seule erreur qui explique la panne. Même famille que le
    // `try/catch` autour du `RESET` (AC6 d'A3), et même conséquence si on l'oublie.
    const espion = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const famine = Object.assign(new Error('timeout exceeded when trying to connect'), { code: undefined })
      espionPool.connectBrut.mockRejectedValueOnce(famine)
      const rejet = await queryWithTimeout('SELECT 1', []).catch((e) => e)
      expect(rejet).toBe(famine)
      expect(rejet).not.toBeInstanceOf(TypeError)
    } finally {
      espion.mockRestore()
    }
  })

  it('A7/AC6 — une acquisition qui échoue AUTREMENT n’est ni baptisée ni journalisée', async () => {
    // Contre-épreuve : la garde ne doit pas avaler toute erreur d'acquisition. `motifCoupure`
    // reconnaît deux coupures ET ELLES SEULES — le reste passe intact vers le 500, où il doit
    // aller. Sans ce cas, « journalise la famine » pourrait être obtenu en journalisant tout.
    const erreurs: string[] = []
    const espion = vi.spyOn(console, 'error').mockImplementation((...a) => { erreurs.push(a.join(' ')) })
    try {
      const autre = Object.assign(new Error('Cannot use a pool after calling end on the pool'), { code: undefined })
      espionPool.connectBrut.mockRejectedValueOnce(autre)
      await expect(queryWithTimeout('SELECT 1', [])).rejects.toBe(autre)
      expect((autre as { code?: unknown }).code).toBeUndefined()
      expect(erreurs).toHaveLength(0)
    } finally {
      espion.mockRestore()
    }
  })

  it('AC9 — la coupure du chemin OPT-IN est journalisée elle aussi, avec sa requête', async () => {
    // ⛔ Ce chemin passe par `client.query`, donc il ÉCHAPPE à l'enveloppe de `pool.query`.
    // Sans appel explicite à `journaliserCoupure`, il était le seul de l'application à couper
    // sans rien nommer — alors qu'il coupe le PLUS SOUVENT (plafond 5 s contre 35/45 s) et
    // qu'il est le seul à fabriquer délibérément des `57014` : la branche `serveur` du
    // journal n'était atteignable par AUCUN chemin réel. Relevé en revue adverse le 2026-09-13.
    const erreurs: string[] = []
    const espion = vi.spyOn(console, 'error').mockImplementation((...a) => { erreurs.push(a.join(' ')) })
    try {
      const origine = Object.assign(new Error('canceling statement due to statement timeout'), { code: PG_STATEMENT_TIMEOUT })
      const client = {
        query: vi.fn(async (sql: string) => {
          if (sql.startsWith('SET ') || sql.startsWith('RESET ')) return { rows: [] }
          throw origine
        }),
        release: vi.fn(),
      }
      ;espionPool.connectBrut.mockResolvedValueOnce(client)

      await expect(queryWithTimeout('SELECT lourd FROM t WHERE x = $1', ['secret-http'])).rejects.toBe(origine)

      expect(erreurs).toHaveLength(1)
      expect(erreurs[0]).toContain('requête coupée')
      expect(erreurs[0]).toContain(PG_STATEMENT_TIMEOUT)
      expect(erreurs[0]).toContain('SELECT lourd FROM t WHERE x = $1')
      // ⛔ Même règle que l'enveloppe : les paramètres portent des entrées HTTP.
      expect(erreurs[0]).not.toContain('secret-http')
    } finally {
      espion.mockRestore()
    }
  })

  it('AC9 — le chemin OPT-IN ne journalise RIEN sur une erreur ordinaire', async () => {
    // Contre-épreuve : sans elle, un `journaliserCoupure` qui journaliserait tout passerait.
    const erreurs: string[] = []
    const espion = vi.spyOn(console, 'error').mockImplementation((...a) => { erreurs.push(a.join(' ')) })
    try {
      const ordinaire = Object.assign(new Error('relation does not exist'), { code: '42P01' })
      const client = {
        query: vi.fn(async (sql: string) => {
          if (sql.startsWith('SET ') || sql.startsWith('RESET ')) return { rows: [] }
          throw ordinaire
        }),
        release: vi.fn(),
      }
      ;espionPool.connectBrut.mockResolvedValueOnce(client)
      await expect(queryWithTimeout('SELECT 1', [])).rejects.toBe(ordinaire)
      expect(erreurs).toHaveLength(0)
      expect((ordinaire as { code: string }).code).toBe('42P01')
    } finally {
      espion.mockRestore()
    }
  })
})
