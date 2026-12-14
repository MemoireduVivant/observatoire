// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { Pool } from 'pg'
import { etatProcessus } from '@/lib/etatProcessus'
import type { PoolClient, QueryResult, QueryResultRow } from 'pg'

/**
 * Hygiène du pool `pg` — story `backlog-perf-hygiene-pool-pg` (lot A du cadrage perf fiches 2026).
 *
 * ┌──────────────────────────────────────────────────────────────────────────────────────────┐
 * │  CE QUE CES TROIS RÉGLAGES EXISTENT POUR EMPÊCHER — mesuré, pas supposé.                  │
 * └──────────────────────────────────────────────────────────────────────────────────────────┘
 * Cellule O2-a du runbook 09, 2026-09-12, `bas-biodivhdf` : `/api/taxons/phylum/186320/
 * territoires/` est restée **pendante 13 min 36 s** (816 s, entrée HAR `status: -1`), page à zéro
 * graphique, **aucune** erreur journalisée, **aucun** code HTTP rendu. 816 s est la signature de
 * `tcp_retries2 = 15` sur un pont Docker (~805 s) : la socket était morte, la requête n'a
 * **jamais atteint Postgres** (19 lignes dans `pg_stat_activity` pendant l'intervalle, toutes
 * attribuables au cron), et aucune couche n'avait de raison de la déclarer morte.
 *   · `connectionTimeoutMillis` ne s'applique pas : le client avait déjà été obtenu ;
 *   · `idleTimeoutMillis` ne s'applique pas : la connexion n'était pas inactive, elle attendait ;
 *   · `pool.on('error')` ne s'applique pas : l'erreur ne s'est jamais produite.
 */

/**
 * Délai avant la PREMIÈRE sonde TCP sur une socket inactive (`socket.setKeepAlive(true, N)`).
 *
 * Choisi, pas copié — deux bornes :
 *   · **au-dessous de `idleTimeoutMillis: 60000`** : une connexion peut légitimement dormir 60 s
 *     dans le pool avant d'être recyclée ; à 10 s elle est sondée ~5 fois pendant cette fenêtre,
 *     donc l'intermédiaire du chemin (pare-feu, NAT, pont Docker, tunnel SSH) voit passer du
 *     trafic et n'a pas de raison d'oublier la connexion ;
 *   · **très au-dessous du temps d'oubli d'un intermédiaire courant** (5 à 60 min d'inactivité).
 * Coût : un segment vide par connexion inactive toutes les 10 s, sur `max: 5`.
 *
 * ⛔ `keepAlive` traite la CAUSE, il ne borne AUCUNE durée. Sur Linux, seul le délai de la
 * première sonde est réglable ici : l'intervalle et le nombre de sondes suivantes viennent du
 * noyau de l'hôte (`tcp_keepalive_intvl` 75 s × `tcp_keepalive_probes` 9 ≈ 11 min de plus). Une
 * socket déjà morte n'est donc PAS détectée vite par ce réglage — c'est `query_timeout` qui borne,
 * et c'est pour cela que les deux réglages coexistent.
 */
export const KEEPALIVE_INITIAL_DELAY_MS = 10_000

/**
 * Plafond CLIENT : `pg` abandonne l'attente et rejette la promesse, que le serveur réponde ou non.
 * C'est le seul des trois réglages qui aurait transformé O2-a en échec au lieu d'une attente.
 *
 * ⚠️ **La valeur ne s'invente pas.** Trop basse, elle couperait des requêtes qui répondent et
 * l'échec ressemblerait à une panne alors qu'il serait le remède. Deux bornes MESURÉES :
 *   · **plancher — pire temps légitime connu : 29,28 s**, `/api/taxons/regne/183716/structure`,
 *     maximum sur 653 cycles du cron de warmup (temps serveur pur, depuis le VPS, instance
 *     chaude) — journal `vps/00_veille_routes_chaud.tsv` du relevé du 2026-09-11 ;
 *   · **plafond — `statement_timeout` du serveur : 1 min** sur l'instance mesurée (`SHOW
 *     statement_timeout`, revérifié sur une instance en service). Au-delà,
 *     attendre ne sert à rien : le serveur aura déjà abandonné.
 * 35 s laisse **+19,5 %** de marge au-dessus du pire temps légitime et reste 25 s sous le plafond.
 *
 * ⛔ **29,28 s est un fait de l'instance d'AUJOURD'HUI, pas une cible.** Le lot Fondations existe
 * pour le faire baisser. Quand il aura baissé, CETTE VALEUR SE REBAISSE : une valeur de sécurité
 * calée sur un défaut connu devient, si on l'oublie, une protection qui ne protège plus de rien.
 * Rappel porté par `docs/runbooks/08-mesurer-la-perf.md`.
 */
export const POOL_QUERY_TIMEOUT_MS = 35_000

/**
 * Plafond SERVEUR par défaut de toute connexion du pool — la ceinture de `POOL_QUERY_TIMEOUT_MS`.
 *
 * `query_timeout` libère le **client** ; il ne dit rien au **serveur**, qui continue d'exécuter une
 * requête que plus personne n'attend. Mesuré le 2026-09-13 : après une coupure client, `pg`
 * **détruit** la connexion (`totalCount` 1 → 0, la requête suivante repasse) — mais le backend
 * PostgreSQL, lui, poursuit jusqu'à son propre plafond.
 *
 * Bornes (D3 de la story) :
 *   · **au moins égal** à `POOL_QUERY_TIMEOUT_MS` — plus bas, il couperait côté serveur des
 *     requêtes que le client attend encore légitimement, et le symptôme serait un `57014`
 *     inexpliqué sur une route qui marchait. 45 s > 35 s, et l'écart rend l'ordre des deux
 *     coupures DÉTERMINISTE : le client d'abord, le serveur ensuite — sans quoi on ne saurait
 *     jamais lequel des deux a agi ;
 *   · ⚠️ **sous le `statement_timeout` du serveur**, qui est une propriété de l'INSTANCE et non du
 *     code : 1 min sur l'instance mesurée, mais `0` (aucune limite) sur une installation PostgreSQL
 *     par défaut. Sur l'instance mesurée c'est donc un abaissement volontaire de 15 s ; ailleurs, c'est la
 *     SEULE borne serveur qui existe. C'est là que ce réglage gagne sa place.
 */
export const POOL_STATEMENT_TIMEOUT_MS = 45_000

/**
 * ⛔ **Le JIT est COUPÉ sur toutes les connexions du pool — et ce n'est pas un réglage de
 * performance, c'est un désamorçage.** Story `backlog-fix-pnr-points-calendar-500` (A5).
 *
 * Mesuré le 2026-09-13 sur un serveur où le code compilé de PostGIS est cassé :
 * l'instance porte un bitcode PostGIS **illisible par son propre LLVM** —
 *
 * ```
 * FATAL: failed to load summary "/usr/lib/postgresql/16/lib/bitcode/postgis-3.index.bc":
 *        Invalid summary version 10. Version should be in the range [1-9].
 * ```
 *
 * — et la frontière est nette, reproduite en trois sondes :
 *
 * | Plan | Coût estimé | JIT | Résultat |
 * |---|---|---|---|
 * | `count(*)` sur `synthese`, **sans PostGIS** | > 500 000 | inlining | OK, 831 ms |
 * | `count(ST_X(…))` | **544 995** (> `jit_inline_above_cost`) | `Inlining true` | ⛔ **`FATAL`** |
 * | `count(ST_X(…))` borné | entre 100 k et 500 k | `Inlining false` | OK, 2 267 ms |
 *
 * ⇒ **Tout plan dont le coût dépasse `jit_inline_above_cost` (500 000) et qui touche une
 * fonction PostGIS tue le backend.** Ce n'est ni un `500` applicatif ni un `57014` : c'est une
 * connexion perdue, qui emporte le client du pool — le symptôme le moins rattachable qui soit.
 *
 * ⚠️ **Pourquoi la mine ne saute pas aujourd'hui, et pourquoi c'est précaire.** `/api/territoires/
 * points` appelle `ST_X`/`ST_Y` ; son plan est chiffré à **6 877** — mais pour 519 188 lignes
 * réelles, une sous-estimation de ×82 due à des statistiques antérieures à l'import SiRF du
 * 2026-09-02 (le `last_analyze` de la table des rattachements bruts est **`NULL`**). ⛔ **Un `ANALYZE` corrigerait
 * l'estimation, ferait passer le coût à l'ordre de 7 × 10⁵ à 1,4 × 10⁶, et transformerait une
 * route lente en route qui tue sa connexion** — sur toutes les instances du VPS partageant cette
 * base. C'est pour cela que la story A5 a **refusé** l'`ANALYZE` que son propre cadrage prévoyait,
 * et qu'elle pose ce réglage-ci à la place : une fois le JIT coupé, l'`ANALYZE` redevient une
 * décision ordinaire.
 *
 * ⚠️ **Coût de la coupure : mesuré nul à négatif sur nos plans.** Le seul plan observé au-dessus du
 * seuil de compilation dépensait 16,3 ms de génération pour une requête de 2 267 ms, et les plans
 * des routes gardées restent sous 100 000. Ce dépôt n'a aucune requête analytique de longue durée
 * dont le JIT amortirait la compilation.
 *
 * ⚠️ **Portée volontairement GLOBALE, pas par route.** La mine n'est pas propre à `points` : elle
 * vise toute requête PostGIS assez coûteuse, y compris celles que personne n'a encore écrites.
 * Un réglage par route ne protégerait que les routes qu'on a pensé à protéger.
 *
 * ⛔ **Il n'y a AUCUNE valve : ce réglage n'est pas désactivable sans modifier le code.**
 * `PGOPTIONS` est bien préservé (voir la construction d'`options` plus bas), mais il est
 * concaténé **AVANT** nos `-c`, et à clés égales c'est le dernier qui gagne : un tenant qui
 * pose `PGOPTIONS="-c jit=on"` voit son réglage écrasé, **en silence**.
 * ⚠️ La rédaction précédente disait l'inverse (« un tenant qui veut le JIT doit le poser
 * après nous ») — c'était faux, et faux d'une façon coûteuse : l'exploitant suit
 * l'instruction, constate que rien ne change, et n'a aucun signal. Corrigé en revue adverse
 * le 2026-09-13. Rouvrir le JIT sur une instance dont le bitcode PostGIS est sain demande
 * donc de toucher cette constante, délibérément.
 */
export const POOL_JIT = 'off'

/**
 * Nombre maximum de connexions du pool — **la valeur elle-même est INTOUCHÉE**, voir le
 * commentaire de refus daté sur `max:` ci-dessous. Seule change sa FORME : un littéral devient
 * une constante exportée (story `backlog-perf-concurrence-bornee-pool`, F3/AC5).
 *
 * ⛔ **Pourquoi exporter au lieu de recopier `5`.** Tout code qui borne sa concurrence sur la
 * taille du pool doit lire CE chiffre-ci. Un `5` recopié ailleurs serait une **seconde vérité**,
 * et le jour où `max` bougera — il bougera : le commentaire ci-dessous dit lui-même que le
 * dimensionnement se prendra avec `waitingCount` sous les yeux — la borne ne suivrait pas, sans
 * un mot. C'est la classe de divergence muette que ce dépôt paie déjà ailleurs.
 *
 * Consommateurs : la configuration du pool ci-dessous, et `src/lib/concurrence.ts` par ses
 * appelants (le helper est PUR, c'est le call-site qui lui passe `POOL_MAX - 1`).
 */
export const POOL_MAX = 5

// Le pool et ses cumuls vivent dans l'état du processus : une seconde copie de ce module (les
// routes API et les pages n'en partagent pas) retrouve le même pool au lieu d'en ouvrir un autre.
// Seule la copie qui le crée l'instrumente : écouteur d'erreur, enveloppes de `connect` et de
// `query`. Une seconde pose compterait deux fois chaque attente et journaliserait deux fois.
const memoire = etatProcessus('db', () => ({
  pool: null as Pool | null,
  waitingMax: 0,
  waitTotalMs: 0,
}))
const premiereCopie = memoire.pool === null

const pool = (memoire.pool ??= new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  // ⛔ `max` INTOUCHÉ — décision datée du 2026-08-07, story `backlog-exposition-partage-public`
  // (AC0.bis). Ce n'est pas un oubli, c'est le refus d'un geste non mesuré :
  //   · le plafond réel de la base distante n'est PAS mesuré (`SHOW max_connections`), et la base
  //     a déménagé le 2026-07-28 (VPS joint par tunnel SSH) — la valeur n'a pas été réévaluée ;
  //   · en SERVERLESS, ce nombre est PAR INSTANCE de fonction, pas global : sur Netlify, dix
  //     lambdas chaudes = dix pools. Monter `max` n'y dégrade pas, ça donne
  //     `FATAL: sorry, too many clients already` — 500 sur tout le site, et sur une base
  //     GeoNature partagée avec d'autres consommateurs, on casse aussi chez eux.
  // Le dimensionnement se décide AVEC le chiffre de `waitingCount` (exposé par `/api/health`
  // depuis cette même story) sous les yeux → `backlog-typage-tests-cliquet`, en tête de story.
  //
  // ⚠️ ADDENDUM 2026-09-13 (`backlog-perf-hygiene-pool-pg`) — le chiffre manquant a été mesuré au
  // passage : `SHOW max_connections` = **50** sur l'instance mesurée. ⛔ Cela NE ROUVRE PAS la décision et
  // `max` reste à 5 : 50 est le plafond de la base pour TOUS ses consommateurs (GeoNature inclus),
  // pas un budget disponible, et l'argument serverless « par instance de fonction » est intact.
  // Ce qui manque pour trancher reste `waitingCount` sous charge, pas `max_connections`.
  //
  // ⚠️ SECOND ADDENDUM 2026-09-14 (A7, `backlog-perf-budget-clients-pool`) — **LE CHIFFRE SOUS
  // CHARGE EXISTE, ET IL DÉPLACE LA QUESTION.** `max` reste à 5, mais plus faute de mesure.
  // Mesure rejouable par `scripts/diag/salve-pool.mjs`.
  //   · `max_connections` est **INNOCENTÉ** : pic **14/50** pendant une salve de 12 clients
  //     saturant le pool applicatif, 36 connexions libres. Ce n'est plus un mur.
  //   · ⛔ **Mais la famine n'est PAS un manque de places.** Même instance, même pool, même salve
  //     de 12 : `/api/taxons/…/territoires/` (service **4 s** à un seul visiteur) rend **5 × 500**
  //     avec une file ATTEINTE de 7 (3 → 7) et **+77 s** d'attente cumulée ; `/api/taxons/…/stats/`
  //     (service **0,26 s**) n'en rend **aucun**, pour **+0,26 s** d'attente cumulée.
  //     ⚠️ **Le `waitingMax` de 11 lu côté `stats` est un record ANTÉRIEUR, non battu par cette
  //     salve (delta 0)** : la comparaison « file de 7 contre file de 11 » de la première
  //     rédaction opposait une valeur atteinte à une valeur qui ne l'était pas — corrigé en revue
  //     de code le 2026-09-14. La grandeur comparable est l'attente cumulée, qui est additive :
  //     rapport de **300**, et la conclusion en sort renforcée.
  //     ⇒ Ce qui produit l'erreur est que `connectionTimeoutMillis`
  //     (5 s, ci-dessous) est calé **SOUS** le temps de service d'une route réelle : avec cinq
  //     places rendues toutes les 4 s, le 7ᵉ client attend ~8 s et meurt à 5 ; à 0,26 s de
  //     service, les mêmes cinq places tournent dix-neuf fois dans la même fenêtre.
  //   · ⛔ Monter `max` à 12 enverrait donc douze requêtes de 4 s s'exécuter **ENSEMBLE** sur la
  //     base : on échangerait des 500 rapides et lisibles contre des attentes longues et muettes,
  //     sans avoir mesuré ce que devient la latence unitaire sous cette concurrence-là.
  // ⇒ **Condition de réouverture, testable** : la latence unitaire de `/territoires/` sous 12
  // requêtes concurrentes, mesurée CÔTÉ BASE. Item `A7-suite-1` de `deferred-work.md`. Le levier
  // prioritaire reste le **temps de service**, seul remède qui supprime la famine ET améliore la
  // page du visiteur seul.
  max: POOL_MAX,
  idleTimeoutMillis: 60000,
  // 30 000 → 5 000 (AC0.bis). Le SEUL réglage du pool dont le mauvais sens est bénin, donc le
  // seul qu'on touche aujourd'hui : à 5 s le visiteur reçoit une page qui se comporte ; à 30 s
  // il a un onglet mort. Transforme un symptôme illisible en symptôme lisible, le jour où le
  // lien circule.
  connectionTimeoutMillis: 5000,

  // ── Les trois réglages de `backlog-perf-hygiene-pool-pg` (voir constantes ci-dessus) ────────
  keepAlive: true,
  keepAliveInitialDelayMillis: KEEPALIVE_INITIAL_DELAY_MS,
  query_timeout: POOL_QUERY_TIMEOUT_MS,
  // ⚠️ `options` (paquet de démarrage libpq), **PAS** `pool.on('connect', … SET statement_timeout)`.
  // Les deux posent bien le plafond sur chaque nouvelle connexion, mais le second rouvre un piège
  // MUET : `queryWithTimeout` fait `SET statement_timeout = N` puis `RESET` en `finally`, et
  // `RESET` restaure « la valeur qu'aurait le paramètre si aucun SET n'avait été émis », c'est-à-
  // dire la valeur issue de la configuration serveur ou des **options de démarrage** — jamais
  // celle qu'un `SET` de `on('connect')` aurait posée. Une connexion ayant servi un re-fetch
  // opt-in ressortirait donc du pool au plafond du SERVEUR (1 min ici, AUCUNE limite ailleurs),
  // sans un mot. Posé par `options`, le `RESET` revient au plafond du POOL.
  // Mesuré sur la base réelle le 2026-09-13 : connexion → 45s · après `SET 5000` → 5s · après
  // `RESET` → **45s**. Relevé : `mesures/2026-09-13-pool/`.
  // ⛔ Ne pas « simplifier » en `pool.on('connect')` : la garde `db.poolHygiene.test.ts` le refuse.
  // ⚠️ `PGOPTIONS` est PRÉSERVÉ, jamais écrasé. Vérifié dans `node_modules/pg/lib/
  // connection-parameters.js:9-20,83` : `val('options', config)` ne retombe sur
  // `process.env.PGOPTIONS` que si `config.options` est ABSENT. Poser `options` nu coupait donc
  // en silence la seule échappatoire d'un tenant pour régler son pool applicatif — typiquement
  // `max_parallel_workers_per_gather=0` sur `geonature-projets-postgres-1`, dont le `/dev/shm`
  // à 64 Mo fait échouer toute requête parallèle sur « could not resize shared memory segment »,
  // un message qui accuse le disque alors que le disque va bien. Relevé en revue adverse le
  // 2026-09-13. ⛔ Notre `-c` vient EN DERNIER : à clés égales, libpq retient la dernière, donc
  // le plafond du pool reste le nôtre et ne peut pas être desserré par l'environnement.
  options: [
    process.env.PGOPTIONS,
    `-c statement_timeout=${POOL_STATEMENT_TIMEOUT_MS}`,
    // Désamorçage du `FATAL` JIT/PostGIS — voir `POOL_JIT` ci-dessus.
    `-c jit=${POOL_JIT}`,
  ]
    .filter(Boolean)
    .join(' '),
}))

// AC0.bis — un client du pool peut mourir en dehors de toute requête (coupure du tunnel SSH,
// redémarrage Postgres). Sans handler, `pg` émet un `error` non capté sur l'EventEmitter, ce que
// Node traite comme une exception non gérée : le process tombe. Le handler est donc d'abord un
// garde-fou de disponibilité, et accessoirement la seule trace qu'on aura de l'incident.
//
// `console.error` DÉLIBÉRÉMENT : `scripts/remove-debug-logs.js` retire `log`/`warn`/`debug` du
// build de production et conserve `error`. Un `console.warn` ici serait muet exactement en prod,
// c'est-à-dire au seul endroit où ce message compte.
if (premiereCopie) pool.on('error', (err) => {
  console.error('[db] client du pool en erreur (hors requête) :', err)
})

// ════════════════════════════════════════════════════════════════════════════════════════════
//  A7/D2 — LE POOL EXPOSE UN CUMUL, PAS SEULEMENT UNE PHOTO.
//
//  ⛔ **Pourquoi ces deux compteurs existent, et pourquoi l'échantillonnage ne les remplace
//  pas.** `/api/health` expose depuis le 2026-08-07 trois jauges INSTANTANÉES
//  (`totalCount`/`idleCount`/`waitingCount`). La campagne de la matrice A6 a voulu s'en servir
//  pour dimensionner `max` : 20 relevés espacés de 30 s, **0 exploitable**, et un résumé qui
//  publiait « max waitingCount observé : 0 » alors que la file avait bel et bien monté. Une
//  saturation dure trois secondes ; entre deux photos prises toutes les trente, elle n'existe
//  pas. ⇒ Un instantané ne se somme pas et ne se maximise pas a posteriori.
//
//  Ces deux-ci sont entretenus **sur le passage réel de chaque acquisition**, jamais par un
//  minuteur : c'est la seule façon d'attraper une file qui monte et retombe entre deux sondes.
//
//  ⚠️ **Règle de vie privée (D1 du schéma `/api/health`)** : ce sont des agrégats de PROCESS.
//  Aucun identifiant, aucune URL, aucun volume de données — exactement le même régime que les
//  trois jauges qu'ils complètent.
// ════════════════════════════════════════════════════════════════════════════════════════════

/**
 * Plafond dur du cumul d'attente, en millisecondes.
 *
 * ⚠️ Le débordement est un risque THÉORIQUE (il faudrait ~285 000 ans d'attente continue pour
 * atteindre `Number.MAX_SAFE_INTEGER`), mais un compteur non borné qui finirait par passer en
 * flottant imprécis rendrait des chiffres **faux sans prévenir** — et ce champ existe pour
 * qu'on décide `max` avec un chiffre. On borne donc explicitement, et on documente que la
 * valeur est SATURANTE plutôt que cyclique : une borne atteinte reste lisible comme « énorme »,
 * là où un compteur qui repasse à zéro se lit comme « rien ne s'est passé ».
 */
export const POOL_WAIT_TOTAL_CEILING_MS = Number.MAX_SAFE_INTEGER

/** Les deux cumuls de D2, remis à zéro au démarrage du process (et par lui seul). */
export interface PoolCumuls {
  /** Plus grande valeur de `waitingCount` observée depuis le démarrage du process. */
  waitingMax: number
  /** Somme des temps d'attente EN FILE, en millisecondes — hors temps d'ouverture de connexion. */
  waitTotalMs: number
}


/** Lecture des deux cumuls. Consommée par `/api/health` et par les tests. */
export function poolCumuls(): PoolCumuls {
  return { waitingMax: memoire.waitingMax, waitTotalMs: memoire.waitTotalMs }
}

/**
 * Remise à zéro — **réservée aux tests**. Aucun chemin applicatif ne l'appelle : le contrat
 * public de ces compteurs est « depuis le démarrage du process », et un reset à chaud le
 * romprait au moment précis où quelqu'un lit le chiffre.
 */
export function __resetPoolCumuls(): void {
  memoire.waitingMax = 0
  memoire.waitTotalMs = 0
}

/**
 * Enregistre la longueur de file observée à l'entrée d'une acquisition.
 *
 * Exportée pour que l'ancre-test puisse **simuler une file** sans pool réel — AC2 exige que ces
 * compteurs soient prouvés, et un test qui les prouverait en pilotant un vrai pool Postgres
 * n'aurait rien d'un test unitaire.
 */
export function observerFilePool(fileObservee: number): void {
  if (typeof fileObservee !== 'number' || !Number.isFinite(fileObservee)) return
  const n = Math.trunc(fileObservee)
  if (n > memoire.waitingMax) memoire.waitingMax = n
}

/**
 * File RÉELLEMENT en attente, à partir des compteurs natifs.
 *
 * ⛔ **`waitingCount` seul n'est PAS une file**, et le prendre pour tel faisait mentir le seul
 * chiffre censé décider `max`. `pg-pool` pousse dans `_pendingQueue` dès que le pool est plein
 * **OU** qu'un client inactif existe (`_isFull() || this._idle.length`) : N acquisitions émises
 * dans le même tour de boucle font donc monter `waitingCount` jusqu'à N sur un pool
 * **parfaitement sain**, où toutes sont servies au `nextTick`. Les `idleCount` premières
 * demandes ont un client qui les attend : elles ne patientent pas.
 *
 * ⚠️ Le reste du fichier appliquait déjà cette règle — à `waitTotalMs` seulement (`aAttendu`).
 * L'asymétrie était le défaut : la mesure livrée par la campagne A7 publiait « file de 11 »
 * pour **257 ms** d'attente cumulée sur 12 requêtes. Une file de 11 qui ne produit pas
 * 300 ms d'attente n'est pas une file. Relevé par deux couches de la revue A7.
 */
function fileReelle(): number {
  return Math.max(0, compteurPool('waitingCount') - compteurPool('idleCount'))
}

/**
 * Cumule un temps d'attente EN FILE.
 *
 * ⛔ N'est appelée que pour les demandes qui ont RÉELLEMENT attendu (pool plein et aucun client
 * inactif). Cumuler toute durée d'acquisition compterait l'ouverture d'une connexion TCP —
 * ~un RTT sur une base distante, et sur le tunnel SSH du VPS c'est 85 ms — comme de la
 * saturation. Le chiffre gonflerait sans qu'aucune file n'ait existé, et il servirait ensuite à
 * monter `max` : un compteur qui accuse le mauvais coupable est pire qu'un compteur absent.
 */
export function cumulerAttentePool(attenteMs: number): void {
  if (typeof attenteMs !== 'number' || !Number.isFinite(attenteMs) || attenteMs <= 0) return
  memoire.waitTotalMs = Math.min(memoire.waitTotalMs + Math.trunc(attenteMs), POOL_WAIT_TOTAL_CEILING_MS)
}

/** Lecture défensive d'un compteur natif du pool — le repli `0` vaut « rien d'observable ». */
function compteurPool(nom: 'totalCount' | 'idleCount' | 'waitingCount'): number {
  const v = (pool as unknown as Record<string, unknown>)[nom]
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
}

// Enveloppe de `pool.connect` — elle NE CHANGE NI le client rendu, NI l'erreur levée. Elle
// OBSERVE, et c'est tout.
//
// ⚠️ **Pourquoi `connect` et pas un abonnement à un événement du pool.** `pg-pool` n'émet
// aucun événement quand une demande ENTRE en file : ses trois événements (`connect`, `acquire`,
// `remove`) ne sont émis qu'une fois la demande servie — c'est-à-dire au moment précis où la
// file a déjà retombé. Vérifié dans `node_modules/pg-pool/index.js` : `_pendingQueue.push()`
// est SYNCHRONE dans `connect()` et n'émet rien.
//
// ⚠️ **Et pourquoi cela couvre `pool.query`** : `query()` appelle `this.connect(...)`
// (`pg-pool/index.js:449`), donc l'override posé sur l'INSTANCE est bien celui qu'il emprunte.
// Les deux formes sont couvertes : la promesse (`await pool.connect()`, chemin de
// `queryWithTimeout`) et le callback (chemin interne de `pool.query`, qui rend `undefined` —
// sans l'enveloppe du callback, le chemin DOMINANT de l'application ne serait jamais chronométré).
if (premiereCopie) {
  type ConnectBrut = (...args: unknown[]) => unknown
  const cible = pool as unknown as { connect: ConnectBrut }
  const brut = cible.connect.bind(pool) as ConnectBrut
  cible.connect = function (...args: unknown[]): unknown {
    // ⚠️ **`Date.now()` n'est PAS monotone, et ce chiffre est celui qui doit décider `max`.** Un
    // pas NTP arrière pendant une acquisition rend une durée négative, silencieusement jetée par
    // la garde `<= 0` de `cumulerAttentePool` (l'attente réelle DISPARAÎT) ; un pas avant injecte
    // des secondes d'attente fantôme en une acquisition. Sur un VPS, ni l'un ni l'autre n'est
    // exotique. ⛔ Le remède (`performance.now()`) n'est PAS appliqué ici parce qu'il exigerait de
    // réécrire les quatre assertions temporelles de l'ancre-test d'AC2, qui pilotent le temps par
    // `vi.setSystemTime` — n'avançant pas `performance.now()`. Modifier la garde pour faire
    // passer le code qu'elle garde est précisément ce que cette revue reproche ailleurs.
    // ⇒ Item `A7-suite-5` : bascule d'horloge ET de l'ancre-test, dans le même geste, séparément.
    const t0 = Date.now()
    // Lu AVANT l'appel, et c'est la seule fenêtre où c'est vrai : `pg-pool` ne fait ATTENDRE
    // une demande que si le pool est plein ET qu'aucun client n'est inactif. Avec un client
    // inactif, la demande transite bien par `_pendingQueue` mais est servie au `nextTick` —
    // la compter comme une attente ferait monter le cumul sur un pool parfaitement sain.
    //
    // ⚠️ **Deuxième terme, `fileReelle() > 0` : une file DÉJÀ non vide fait attendre, même si le
    // pool n'a pas encore atteint `max`.** Sans lui, le front montant d'une salve n'était pas
    // compté. ⛔ Et c'est bien `fileReelle()`, JAMAIS `waitingCount` nu : ce dernier est non nul
    // dès qu'un client inactif existe, c'est-à-dire précisément dans le cas que la ligne
    // ci-dessus exclut à juste titre (servi au `nextTick`, aucune attente). Les deux compteurs
    // partagent désormais une seule définition de « attendre ».
    const aAttendu =
      fileReelle() > 0 ||
      (compteurPool('idleCount') === 0 && compteurPool('totalCount') >= POOL_MAX)
    // ⛔ `echec` force le cumul : **une acquisition qui ÉCHOUE a toujours attendu**, et c'est
    // l'attente qui compte le plus puisque c'est elle qui a produit un `500` chez un visiteur.
    // `connectionTimeoutMillis` (5 s) s'applique AUSSI quand le pool n'est pas plein — une
    // connexion neuve peut mettre trop longtemps à s'établir sur une base distante (85 ms de RTT
    // mesurés sur le tunnel). Le prédicat `aAttendu` seul y était aveugle : le compteur qui
    // existe pour EXPLIQUER le 500 restait à zéro sur l'une des deux façons de le produire —
    // typiquement un pool vidé par `idleTimeoutMillis`, donc après chaque creux de trafic.
    const marquerFin = (echec = false): void => {
      if (aAttendu || echec) cumulerAttentePool(Date.now() - t0)
    }

    // Forme à CALLBACK — celle qu'emprunte `pool.query`, donc la plus fréquente de loin.
    if (typeof args[0] === 'function') {
      const rappel = args[0] as (...a: unknown[]) => unknown
      args[0] = (...a: unknown[]): unknown => {
        // ⚠️ La convention de `pg-pool` est `(err, client, release)` : un premier argument
        // renseigné est un ÉCHEC d'acquisition, qu'il faut cumuler inconditionnellement — c'est
        // le chemin de `pool.query`, donc le chemin DOMINANT de l'application. Le distinguer ici
        // est ce qui rend les deux formes symétriques ; la forme promesse le fait par son
        // second callback de `then`.
        marquerFin(a[0] != null)
        return rappel(...a)
      }
      const rendu = brut(...args)
      observerFilePool(fileReelle())
      return rendu
    }

    const resultat = brut(...args)
    // Lu JUSTE APRÈS le retour synchrone de `connect()`, donc après le `push` dans la file :
    // c'est le seul instant où `waitingCount` inclut la demande qu'on est en train de faire.
    observerFilePool(fileReelle())
    if (!resultat || typeof (resultat as { then?: unknown }).then !== 'function') return resultat
    return (resultat as Promise<unknown>).then(
      (client) => {
        marquerFin()
        return client
      },
      (err: unknown) => {
        // ⚠️ L'attente d'une acquisition qui ÉCHOUE (famine, `connectionTimeoutMillis`) est
        // cumulée elle aussi — et INCONDITIONNELLEMENT, voir `marquerFin` : c'est même l'attente
        // qui compte le plus, puisque c'est celle qui a produit un `500` chez un visiteur.
        marquerFin(true)
        throw err
      },
    )
  } as ConnectBrut
}

// ════════════════════════════════════════════════════════════════════════════════════════════
//  D4 — une requête coupée doit porter un NOM. Sinon la story n'a rien réglé.
//
//  ⛔ Le pire résultat possible de ce lot serait de remplacer une attente de 13 minutes par une
//  erreur 500 que personne ne sait rattacher à rien. Les deux coupures ont donc chacune leur
//  signature, et chacune est journalisée avec SA ROUTE et SON MOTIF.
// ════════════════════════════════════════════════════════════════════════════════════════════

/**
 * Code PostgreSQL d'une requête annulée par `statement_timeout` (coupure SERVEUR).
 * Vérifié sur la base réelle le 2026-09-13 : `code = '57014'`,
 * `message = 'canceling statement due to statement timeout'`.
 */
export const PG_STATEMENT_TIMEOUT = '57014'

/**
 * Motif nommé d'une coupure CLIENT (`query_timeout` de `pg`).
 *
 * ⚠️ Il n'en existe AUCUN dans `pg` : mesuré le 2026-09-13, l'erreur levée par `query_timeout`
 * porte `code === undefined` et le seul message `'Query read timeout'`. Un appelant ne peut donc
 * la distinguer qu'en comparant une CHAÎNE interne de `pg`, qui peut changer d'une version à
 * l'autre sans que rien ne rougisse. On la marque nous-mêmes, une fois, ici.
 */
export const DB_QUERY_TIMEOUT = 'DB_QUERY_TIMEOUT'

/** Message exact levé par le `query_timeout` de `pg` (node_modules/pg/lib/client.js). */
const PG_MESSAGE_QUERY_TIMEOUT = 'Query read timeout'

/**
 * Motif nommé d'une FAMINE DU POOL (`connectionTimeoutMillis`, 5 s) — la requête n'a jamais
 * obtenu de client, elle n'a donc jamais atteint Postgres.
 *
 * ⚠️ **C'est le mode de panne DOMINANT sous charge, et il était le seul à rester MUET.** Mesuré
 * dans les campagnes de non-régression de cette story (`mesures/2026-09-13-pool/`,
 * `02-health-avant-apres-journal.txt`) : trois `500` à ~5,1 s, dont `/api/data/statuts/` qui
 * répond en 0,44 s depuis le VPS. 5,1 s est la signature de `connectionTimeoutMillis: 5000` sur
 * un pool `max: 5` saturé. Aucune ligne `[db]` ne les accompagnait : `motifCoupure` ne
 * reconnaissait que les deux coupures de requête, et cette erreur-ci n'a **pas de code**.
 * ⇒ C'était exactement « une erreur 500 que personne ne sait rattacher à rien », c'est-à-dire ce
 * que D4 existe pour tuer. Relevé en revue adverse le 2026-09-13.
 */
export const DB_POOL_TIMEOUT = 'DB_POOL_TIMEOUT'

/**
 * Message exact levé par `connectionTimeoutMillis` quand la requête attend un client DÉJÀ
 * EXISTANT et que la file expire (`pg-pool@3.13.0`, `index.js:224`).
 *
 * ⚠️ **Ce n'est que la MOITIÉ de la famine** : `pg-pool` a DEUX chemins de dépassement de
 * `connectionTimeoutMillis`, voir `PG_MESSAGE_POOL_TIMEOUT_CONNEXION` ci-dessous.
 */
const PG_MESSAGE_POOL_TIMEOUT = 'timeout exceeded when trying to connect'

/**
 * Message exact levé par l'AUTRE chemin de `connectionTimeoutMillis` (`pg-pool@3.13.0`,
 * `index.js:276`) : le pool a décidé de **créer un client neuf**, et c'est la connexion TCP/TLS
 * qui a dépassé le délai (`timeoutHit = true`, puis
 * `new Error('Connection terminated due to connection timeout', { cause: err })`).
 *
 * ⛔ **C'est une FAMINE DU POOL, pas une socket morte** : la requête n'a jamais atteint Postgres,
 * et le remède est de dimensionner le pool ou de réparer le lien, jamais d'optimiser une requête.
 * Elle sortait en `500` NON TRIÉ sur les dix-sept routes de `territoires/`, `points` et `calendar`
 * comprises, qui se croyaient gardées — trouvaille de la story B11, absente d'`A8-revue-5`.
 *
 * ⚠️ **C'est le chemin qu'emprunte un tunnel SSH qui vient de redémarrer**, c'est-à-dire
 * l'infrastructure réelle de ce projet (la base est jointe par tunnel, pas par VPN).
 */
const PG_MESSAGE_POOL_TIMEOUT_CONNEXION = 'Connection terminated due to connection timeout'

/**
 * Motif nommé d'une CONNEXION PERDUE — la socket est morte pendant que la requête était en vol.
 *
 * ⚠️ Comme les deux autres, `pg` ne lui donne **aucun `code`** : mesuré sous `pg@8.20.0`,
 * `lib/client.js:180` lève un `Error` au message seul. On la marque nous-mêmes, une fois, ici.
 *
 * ⛔ **Ce n'est NI `'client'` NI `'pool'`**, et les confondre enverrait l'opérateur sur le
 * mauvais remède : ce n'est pas un renoncement du client (`query_timeout`), ce n'est pas une
 * famine (aucun client obtenu). C'est une socket morte : tunnel SSH redémarré,
 * `pg_terminate_backend`, ou le `FATAL` PostGIS que `jit=off` désamorce.
 */
export const DB_CONNECTION_LOST = 'DB_CONNECTION_LOST'

/**
 * Message exact levé par une socket morte (`pg@8.20.0`, `lib/client.js:180`, branche
 * `_ending === false` de `con.once('end')`).
 *
 * ⛔ **LE MOT `unexpectedly` PORTE TOUTE LA DISTINCTION, ET IL NE SE « SIMPLIFIE » PAS.** La même
 * ligne de `pg` lève `'Connection terminated'` **sans** ce mot quand `_ending === true`,
 * c'est-à-dire sur **notre propre `pool.end()`**. Rabattre les deux sur le préfixe commun
 * rendrait un `503` de production pendant un arrêt VOLONTAIRE, et masquerait dans le journal le
 * seul cas où « la connexion s'est fermée » n'est PAS un incident. Voir D4 de la story B11.
 */
const PG_MESSAGE_CONNECTION_LOST = 'Connection terminated unexpectedly'

export type MotifCoupure = 'client' | 'serveur' | 'pool' | 'connexion'

/**
 * Libellé COURT de chaque motif, en clair, pour les journaux.
 *
 * ⛔ **Une seule table, partagée par `journaliserCoupure` (ligne `[db]`) et par
 * `journaliserCoupureRoute` (ligne `[route]`, `src/lib/reponseCoupure.ts`).** Deux tables
 * recopiées divergeraient au premier motif ajouté — et c'est précisément ce qu'a coûté le
 * quatrième motif ici : trois call-sites comparaient des littéraux, tous verts, tous faux.
 *
 * ⚠️ `'serveur'` nomme l'EFFET CONSTATÉ, jamais la cause : `57014` est `query_canceled`, et un
 * `pg_cancel_backend()` d'un DBA porte le même code.
 */
export const LIBELLE_MOTIF_COUPURE: Record<MotifCoupure, string> = {
  client: 'coupure CLIENT',
  serveur: 'coupure SERVEUR',
  pool: 'FAMINE DU POOL',
  connexion: 'CONNEXION PERDUE',
}

/**
 * Code nommé dont chaque motif SANS `code` est baptisé, pour qu'un appelant puisse tester un
 * `code` au lieu d'une chaîne interne de `pg`. `'serveur'` en est absent : il a déjà le sien
 * (`57014`, posé par PostgreSQL lui-même).
 */
const BAPTEME_MOTIF: Partial<Record<MotifCoupure, string>> = {
  client: DB_QUERY_TIMEOUT,
  pool: DB_POOL_TIMEOUT,
  connexion: DB_CONNECTION_LOST,
}

/**
 * Reconnaît les coupures d'infrastructure, et ELLES SEULES — toute autre erreur passe sans être
 * touchée ni journalisée ici (les routes ont déjà leurs replis, dont `PG_UNDEFINED`/INV-005).
 *
 * ⛔ **INV-005 prime** : un `42P01` / `42703` rend `null` et suit son repli gracieux. C'est la
 * classe d'erreur la plus PROCHE de celles qu'on trie, et la confondre servirait une panne
 * d'infrastructure là où un tenant `mdv` doit être servi normalement.
 */
export function motifCoupure(err: unknown): MotifCoupure | null {
  if (!err || typeof err !== 'object') return null
  const e = err as { code?: unknown; message?: unknown }
  if (e.code === PG_STATEMENT_TIMEOUT) return 'serveur'
  if (e.code === DB_QUERY_TIMEOUT) return 'client'
  if (e.code === DB_POOL_TIMEOUT) return 'pool'
  if (e.code === DB_CONNECTION_LOST) return 'connexion'
  if (e.code === undefined && e.message === PG_MESSAGE_QUERY_TIMEOUT) return 'client'
  if (e.code === undefined && e.message === PG_MESSAGE_POOL_TIMEOUT) return 'pool'
  // ⛔ AVANT la socket morte : les deux chaînes partagent le préfixe `'Connection terminated'`,
  // mais celle-ci est une FAMINE (aucun client obtenu), pas une connexion perdue en vol.
  if (e.code === undefined && e.message === PG_MESSAGE_POOL_TIMEOUT_CONNEXION) return 'pool'
  if (e.code === undefined && e.message === PG_MESSAGE_CONNECTION_LOST) return 'connexion'
  // ⛔ `'Connection terminated'` NU (sans `unexpectedly`) n'est PAS trié, délibérément : c'est
  // notre propre `pool.end()`. Voir `PG_MESSAGE_CONNECTION_LOST`.
  return null
}

/**
 * Retrouve la ROUTE responsable dans la pile d'appels, sans qu'aucune route n'ait à être touchée.
 *
 * ⚠️ Repose sur les piles asynchrones de V8 : mesuré le 2026-09-13, l'erreur rejetée par
 * `query_timeout` porte bien les frames `at async …` des appelants qui l'attendent, alors même
 * qu'elle est créée dans un `setTimeout`. C'est ce qui rend le nommage GRATUIT (aucune capture de
 * pile à l'émission de chaque requête).
 *
 * Reconnaît la forme de développement (`/src/app/api/…/route.ts`) ET la forme de production
 * (`/.next/server/app/api/…/route.js`), parce que c'est en production que ce message compte.
 */
export function origineDepuisStack(stack: unknown): string {
  if (typeof stack !== 'string') return 'origine inconnue'
  for (const ligne of stack.split('\n')) {
    // ⚠️ `(` et `)` sont ADMIS dans le chemin : App Router autorise les groupes de routes
    // (`app/(public)/api/x/route.ts`). Une classe qui exclut `)` s'arrêtait au premier, et
    // rendait `app/(public` — un fragment rattachable à aucun fichier. La frame se termine
    // toujours par `:ligne:colonne`, c'est `:` qui borne. Revue adverse du 2026-09-13.
    const m = /(?:src|\.next[/\\]server)[/\\](app[/\\][^\s:]+)/.exec(ligne)
    if (m) return m[1].replace(/\\/g, '/')
  }
  // Repli 1 — émission hors `app/` : librairie serveur, tâche, script d'exploitation.
  for (const ligne of stack.split('\n')) {
    // ⛔ `node_modules` EXCLU ici : un paquet qui publie ses sources (`node_modules/next/src/…`)
    // était rendu comme `src/server/lib/x.js`, c'est-à-dire présenté au lecteur du journal
    // comme un fichier du dépôt. Le rideau n'existait qu'au repli 2, donc trop tard.
    if (/node_modules/.test(ligne)) continue
    const m = /(?:src|scripts)[/\\][^\s:]+/.exec(ligne)
    if (m && !/src[/\\]lib[/\\]db\./.test(m[0])) return m[0].replace(/\\/g, '/')
  }
  // Repli 2 — ne JAMAIS rendre 'origine inconnue' quand une frame existe : même un chemin de
  // `node_modules` vaut mieux que rien pour rattacher un message à quelque chose.
  const premiere = stack
    .split('\n')
    .slice(1)
    .map((l) => l.trim())
    .find((l) => l.startsWith('at ') && !/pg-pool|node_modules[/\\]pg[/\\]/.test(l))
  if (!premiere) return 'origine inconnue'
  // ⛔ Le chemin ABSOLU est coupé avant le journal : sur un poste de développement il porte le
  // nom de l'utilisateur (`/Users/<prénom nom>/…`), alors que ce fichier prend par ailleurs
  // grand soin de ne déverser aucune donnée identifiante (cf. `extraitSql`, qui écarte les
  // paramètres). On garde les deux derniers segments, qui suffisent à rattacher.
  return premiere
    .replace(/^at\s+/, '')
    .replace(/\/(?:Users|home)\/[^\s:)]*?\/([^/\s:)]+\/[^/\s:)]+)(?=[:)\s]|$)/g, '…/$1')
}

/**
 * Extrait lisible de la requête — JAMAIS ses paramètres.
 *
 * ⛔ Les paramètres positionnels portent des entrées HTTP (codes de territoire, `cd_ref`, et sur
 * certaines routes du texte saisi). Un journal n'est pas un endroit où les déverser ; le texte
 * SQL, lui, est une constante du dépôt.
 */
function extraitSql(premierArgument: unknown): string {
  const texte =
    typeof premierArgument === 'string'
      ? premierArgument
      : typeof (premierArgument as { text?: unknown })?.text === 'string'
        ? ((premierArgument as { text: string }).text)
        : ''
  if (!texte) return 'sql inconnu'
  const plat = texte.replace(/\s+/g, ' ').trim()
  return plat.length > 120 ? `${plat.slice(0, 120)}…` : plat
}

/**
 * Marque la coupure d'un code nommé (côté client) et la journalise en nommant route + motif.
 *
 * `console.error` DÉLIBÉRÉMENT — même raison que `pool.on('error')` ci-dessus :
 * `scripts/remove-debug-logs.js` conserve `error` et retire `log`/`warn`/`debug`.
 */
function journaliserCoupure(err: unknown, premierArgument: unknown): void {
  const motif = motifCoupure(err)
  if (!motif) return
  const e = err as { code?: unknown; stack?: unknown }
  const bapteme = BAPTEME_MOTIF[motif]
  if (e.code === undefined && bapteme) {
    // Le seul endroit du dépôt qui baptise ces erreurs. Les appelants peuvent désormais tester
    // `err.code === DB_QUERY_TIMEOUT` / `DB_POOL_TIMEOUT` / `DB_CONNECTION_LOST` au lieu d'une
    // chaîne interne de `pg`. ⛔ La table `BAPTEME_MOTIF` est exhaustive par construction : un
    // cinquième motif sans baptême sortirait `code === undefined`, donc non testable par un
    // appelant, et rien ne rougirait.
    try {
      ;(e as { code?: unknown }).code = bapteme
    } catch {
      // Erreur gelée (cas théorique) : le journal ci-dessous reste, c'est lui qui compte.
    }
  }
  const detail =
    motif === 'client'
      ? `${LIBELLE_MOTIF_COUPURE.client} (query_timeout ${POOL_QUERY_TIMEOUT_MS} ms, code ${DB_QUERY_TIMEOUT})`
      : motif === 'pool'
        ? `${LIBELLE_MOTIF_COUPURE.pool} (connectionTimeoutMillis, code ${DB_POOL_TIMEOUT}) — aucun client obtenu, la requête n'a JAMAIS atteint Postgres`
        : motif === 'connexion'
          ? `${LIBELLE_MOTIF_COUPURE.connexion} (socket fermée en vol, code ${DB_CONNECTION_LOST}) — la requête était PARTIE, son sort est inconnu`
          : // ⚠️ `57014` est `query_canceled`, pas « statement_timeout » : un `pg_cancel_backend()`
            // d'un DBA porte le même code. On nomme donc l'EFFET constaté, jamais une cause qu'on
            // ne peut pas connaître — sans quoi l'opérateur cherche un réglage qui n'a rien fait.
            `${LIBELLE_MOTIF_COUPURE.serveur} (annulée côté serveur, code ${PG_STATEMENT_TIMEOUT} — statement_timeout du pool à ${POOL_STATEMENT_TIMEOUT_MS} ms, ou annulation explicite)`
  console.error(
    `[db] requête coupée — ${detail} · origine=${origineDepuisStack(e.stack)} · sql=${extraitSql(premierArgument)}`,
  )
}

// Enveloppe de `pool.query` : elle NE CHANGE NI le résultat, NI l'erreur levée (elle la relance
// telle quelle) — elle ne fait que la NOMMER et la JOURNALISER au passage. Aucune route n'est
// touchée, c'est tout l'intérêt.
if (premiereCopie) {
  type QueryBrut = (...args: unknown[]) => unknown
  const cible = pool as unknown as { query: QueryBrut }
  const brut = cible.query.bind(pool) as QueryBrut
  cible.query = function (...args: unknown[]): unknown {
    const resultat = brut(...args)
    // Forme à callback de `pg` (renvoie `undefined`) : rien à envelopper, et l'envelopper
    // casserait la signature. Aucun call-site du dépôt ne l'utilise ; le garde est là pour
    // celui qui l'écrirait demain.
    if (!resultat || typeof (resultat as { then?: unknown }).then !== 'function') return resultat
    return (resultat as Promise<unknown>).catch((err: unknown) => {
      journaliserCoupure(err, args[0])
      throw err
    })
  } as QueryBrut
}

/**
 * Garde-fou pool du re-fetch opt-in (story opt-in #3, AC6).
 *
 * Plafond `statement_timeout` PRUDENT (ms) appliqué aux requêtes filtrées du re-fetch opt-in des
 * fiches volumineuses. Le spike Phase 1 a mesuré le Chemin 2 (filtrage serveur agrégé) à 50–130 ms
 * — un plafond très au-dessus suffit donc à couper une requête pathologique sans jamais gêner le
 * cas nominal. Pas de `THRESHOLD_CEILING` ni de verrou de concurrence (le spike a montré que le
 * Chemin 2 est sûr à tout volume) : ce timeout est le seul garde-fou.
 */
export const OPTIN_REFETCH_STATEMENT_TIMEOUT_MS = 5000

/**
 * Ceinture des deux routes territoire qui lisent les observations en direct, la couche de
 * diffusion depuis la série `backlog-sensibilite` (`/api/territoires/points` et
 * `/api/territoires/calendar`), story A5,
 * `backlog-fix-pnr-points-calendar-500`, D5.
 *
 * ⚠️ **La ceinture ne remplace pas la garde de seuil, elle la double.**
 * `decideVolumeTerritoire` (`src/lib/territoireVolume.ts`) évite la requête coûteuse quand la
 * zone est connue pour être trop grosse ; cette ceinture borne **ce qui passe quand même** —
 * une zone que la VM ne connaît pas (`mailles`, VM absente), ou un tenant dont le proxy
 * `nb_obs` sous-estime le volume réel.
 *
 * ⛔ **Ce qui change par rapport au statu quo n'est pas qu'on coupe — c'est qu'on coupe PLUS TÔT
 * et qu'on SAIT QUOI RENDRE.** Avant A5 la coupure venait du serveur à 60 s et le visiteur
 * recevait un `500` ; ici elle vient à 30 s et la route rend le même état dégradé honnête que la
 * garde.
 *
 * **AC14 — lequel des plafonds mord, et pourquoi celui-là.** Quatre plafonds se superposent sur
 * ces routes, et l'ordre est **déterministe par construction** :
 *
 * | Plafond | Valeur | Qui coupe |
 * |---|---|---|
 * | **cette ceinture** | **30 s** | **le serveur, en premier — code `57014`** |
 * | `POOL_QUERY_TIMEOUT_MS` | 35 s | le client `pg` |
 * | `POOL_STATEMENT_TIMEOUT_MS` | 45 s | le serveur, défaut du pool (A3) |
 * | `statement_timeout` de l'instance | 60 s sur l'instance mesurée | le serveur, propriété de l'instance |
 * | `maxDuration` de la **plateforme** | 60 s déclarés par les 2 routes | l'hébergeur |
 *
 * ⇒ **C'est la ceinture de route qui mord**, toujours, et elle rend un `57014` que les deux
 * routes traitent en dégradé gracieux. Les autres plafonds ne sont jamais atteints sur ces
 * routes ; ils restent le filet des autres. Verrou : `src/lib/__tests__/db.poolHygiene.test.ts`,
 * qui compare les CONSTANTES et non des littéraux recopiés.
 *
 * ⚠️ **Le cinquième n'est pas du côté de la base, et ce tableau n'en comptait que quatre
 * jusqu'au 2026-09-14** (relevé en revue adverse) : la durée maximale d'exécution de la fonction
 * serverless. Inexistante sur Coolify (serveur Node ordinaire) ; **~10 s par défaut sur Netlify**,
 * l'un des deux hébergeurs documentés du produit, auquel cas elle mordrait AVANT toutes les autres
 * et la coupure honnête ne serait jamais rendue. Les deux routes gardées déclarent donc
 * `export const maxDuration = 60`. ⛔ Non vérifié sur Netlify : l'instance qui y est en service
 * porte cette garde, mais la coupure n'y a jamais été mesurée.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ **POURQUOI 30 s ET NON PLUS 20 — ET POURQUOI LA JUSTIFICATION D'ORIGINE ÉTAIT FAUSSE**
 * (story A8, `backlog-perf-ceinture-territoires-froid`, F2/AC4).
 *
 * La rédaction d'A5 calait ce plafond sur « EPCI 2 976 ms, PNR Avesnois 3 950 ms ». Ces valeurs
 * sont **CHAUDES** : le PNR Avesnois a été retrouvé à **2 164 ms au second appel** et à
 * **27 385 ms au premier**. ⛔ **La ceinture ne sert qu'à froid : elle avait été dimensionnée
 * dans le seul état où elle ne s'applique jamais.** Ce n'est pas une erreur de calcul, c'est une
 * erreur de RÉGIME — le piège n°7 du runbook 09 appliqué à un arbitrage produit.
 *
 * ⛔ **LE CAS QUI DÉCIDE EST LE PREMIER CONTACT ISOLÉ, et il est mesuré en STATEMENT.** C'est la
 * situation exacte du premier visiteur d'une journée creuse — celle que cette ceinture existe
 * pour arbitrer. Sur l'instance servie, **avant que le préchauffage n'existe** :
 *
 * | Zone | `nb_obs` | statement | TTFB correspondant |
 * |---|---|---|---|
 * | **PNR Avesnois** | 273 783 | **27 017 ms** | 27 385 ms |
 * | **CA Amiens Métropole** | 228 029 | **20 441 ms** | 20 895 ms |
 *
 * ⇒ **20 s coupe ces deux ouvertures ; 30 s ne les coupe pas.**
 * ⚠️ **Ce sont bien des STATEMENTS, pas des TTFB**, et la distinction n'est pas cosmétique : la
 * story d'origine ne citait que les TTFB, sur lesquels la comparaison au plafond est
 * illégitime (le TTFB porte en plus l'attente d'un client du pool et la sérialisation de la
 * réponse). Les deux durées ont été retrouvées dans le journal PostgreSQL le 2026-09-14
 * (07:43:51 et 07:50:37 UTC) en revue adverse : l'écart TTFB − statement vaut 368 et 454 ms.
 *
 * **Ce que la distribution du régime servi ajoute** — elle borne la QUEUE, elle ne décide pas :
 * `n = 659` exécutions de `/points` des 9 zones non gardées, durée du **statement** lue dans le
 * journal PostgreSQL de l'instance mesurée (`log_min_duration_statement = 1s`), 12 h, **préchauffage
 * étendu actif** (`mesures/2026-09-14-ceinture-froid/releve.md`) :
 *
 * | Ceinture | Coupures / 659 | Part | Zones touchées |
 * |---|---|---|---|
 * | 15 s | 87 | 13,2 % | 6 / 9 |
 * | **20 s** *(valeur d'A5)* | **33** | **5,0 %** | **6 / 9** |
 * | 25 s | 13 | 2,0 % | 5 / 9 |
 * | **30 s** *(retenue)* | **7** | **1,1 %** | **3 / 9** |
 *
 * p50 = 8,1 s · p90 = 16,6 s · **p95 = 20,0 s** · p99 = 30,3 s · max = 45,6 s.
 * ⇒ À 20 s la ceinture était posée **exactement sur le p95**. À 30 s elle est **juste sous le
 * p99** — 1,1 % des exécutions le dépassent encore.
 *
 * ⚠️ **CE TABLEAU EST UN MAJORANT, ET C'EST MESURÉ — ne pas le citer comme le vécu d'un
 * visiteur.** Ces exécutions sont, à deux ou trois près par zone, des appels du cron de
 * préchauffage, pris *pendant* son cycle, où **8 autres appels `/points`** viennent de brasser
 * le cache (ce n'est pas de la concurrence : le cron est séquentiel, et aucun cycle mesuré ne
 * dépasse 192 s sur les 600 disponibles). Une ouverture **isolée** de la même zone est **1,4 à
 * 2,2 fois plus rapide** — mesuré trois fois le 2026-09-14 sur **une seule zone**
 * (`30-d4-decroissance.txt`), ce qui borne la portée du facteur.
 *
 * ⚠️ **ET IL CENSURE SA PROPRE QUEUE.** Une exécution tuée par le `statement_timeout` de
 * l'instance est journalisée **sans ligne `duration:`** : elle n'entre dans aucune colonne
 * ci-dessus. Il y en a **une** dans la fenêtre (2026-09-14 11:21:39Z, ≥ 60 s, rendue en `500`).
 * Les décomptes sont donc des **minorants de la queue** — dans le sens qui joue CONTRE la valeur
 * la plus basse, jamais en sa faveur.
 *
 * ⛔ **Aucune valeur possible ne couvre le froid RÉEL, et il ne faut pas essayer.** La même
 * requête a été mesurée à **94 872 ms**, cache vide (325 783 lectures disque), le 2026-09-13 :
 * **1,6 fois le `statement_timeout` de l'instance** (60 s), et **3,2 fois la ceinture retenue**.
 * ⚠️ **Sur le PNR Baie de Somme — une zone GARDÉE** (509 447 obs), dont la requête lourde n'est
 * plus exécutée depuis A5 : la transposition de ce chiffre aux 9 zones de la bande est une
 * **extrapolation**, pas une mesure. Elle suffit néanmoins à la conclusion, qui ne dépend que de
 * l'ordre de grandeur. Le froid réel relève du lot B (rendre la requête moins chère), pas du
 * plafond.
 *
 * ⚠️ **CE QUE CES 10 s DE PLUS COÛTENT, et c'est le contrepoids à ne pas perdre.** Une requête
 * gardée tient **une connexion sur `POOL_MAX = 5`** pendant toute son exécution : la faire tenir
 * 30 s au lieu de 20 allonge de moitié la fenêtre pendant laquelle les 13 autres requêtes d'une
 * page territoire attendent leur tour, et rapproche la famine que `connectionTimeoutMillis`
 * (5 s) sanctionne. A7 a rendu cette famine **non fatale** (elle sort en dégradé nommé `'pool'`,
 * plus en `500`) — elle reste une dégradation. ⇒ **Condition de réévaluation** : si le motif
 * `'pool'` apparaît dans les journaux des deux routes gardées, c'est CE réglage-ci qu'il faut
 * rebaisser, ou `POOL_MAX` qu'il faut rouvrir — pas la classification qu'il faut retoucher.
 *
 * ⛔ **Et cette valeur se REBAISSE quand la requête baissera.** Comme `POOL_QUERY_TIMEOUT_MS`,
 * c'est une valeur de sécurité calée sur un défaut connu de l'instance d'AUJOURD'HUI. Une
 * protection qu'on oublie de rebaisser après avoir corrigé ce dont elle protégeait ne protège
 * plus de rien. Rappel porté par `docs/runbooks/08-mesurer-la-perf.md`, étape 3 — ⚠️ ce runbook
 * ne nommait QUE les deux plafonds du pool jusqu'au 2026-09-14 : le renvoi pointait vers un
 * rappel qui n'existait pas, c'est-à-dire exactement le mode de panne décrit ci-dessus.
 */
export const TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS = 30_000

/**
 * Exécute UNE requête avec un `statement_timeout` borné sur un client dédié (story opt-in #3, AC6).
 *
 * Checkout d'un client du pool, `SET statement_timeout`, requête, puis `RESET` en `finally` — le
 * réglage ne fuit JAMAIS sur une connexion réutilisée du pool (node-pg recycle les connexions). Une
 * requête qui dépasse le plafond est annulée par PostgreSQL (`57014`) → l'appelant la traite comme
 * une erreur (route → réponse non-200 → dégradé gracieux côté client, jamais d'écran rouge).
 *
 * Réservé au re-fetch opt-in filtré (Chemin 2) ; les chemins non filtrés gardent `pool.query`.
 *
 * ⚠️ 2026-09-13 (`backlog-perf-hygiene-pool-pg`, AC5) — **ce `RESET` est resté INCHANGÉ, et c'est
 * un choix, pas un oubli.** Depuis que le plafond par défaut du pool est posé par les `options` de
 * démarrage (voir `POOL_STATEMENT_TIMEOUT_MS`), `RESET` revient à CE plafond (45 s), pas à celui du
 * serveur. Vérifié sur la base réelle : `SET 5000` → 5s, puis `RESET` → **45s**. ⛔ Si quelqu'un
 * déplaçait un jour le plafond du pool vers `pool.on('connect', … SET …)`, ce `RESET` recommencerait
 * à rendre des connexions au plafond du serveur, **en silence** — d'où la garde de `options`.
 */
export async function queryWithTimeout<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[],
  timeoutMs: number = OPTIN_REFETCH_STATEMENT_TIMEOUT_MS,
): Promise<QueryResult<T>> {
  // ⛔ **A7/F3 — l'ACQUISITION est dans le try, et c'est le correctif.**
  //
  // `pool.connect()` vivait au-dessus de toute garde. Un échec d'acquisition
  // (`connectionTimeoutMillis`, la famine du pool) rejette avec `code === undefined` et le seul
  // message interne de `pg-pool` — il ne passait donc par `journaliserCoupure` NI pour être
  // baptisé, NI pour être journalisé. Les deux routes gardées d'A5 testant `code === '57014'`,
  // cette branche rendait un **500**, c'est-à-dire précisément ce qu'A5 existe pour supprimer.
  //
  // ⚠️ Et c'est la branche la PLUS PROBABLE depuis A5 : la ceinture fait désormais tenir les
  // clients 20 s au lieu de les voir mourir à 60, donc la file s'allonge. Mesuré le 2026-09-13
  // sur `bas-biodivhdf` : à huit requêtes concurrentes, une salve sur trois rend 2 × 500 à
  // 5,45 s — la signature exacte de `connectionTimeoutMillis: 5000`.
  //
  // ⛔ Le `try` est SÉPARÉ de celui du bas, et il le faut : sans client, il n'y a ni `RESET` ni
  // `release()` à faire, et un `finally` commun appellerait `client.release()` sur `undefined`
  // — une `TypeError` qui MASQUERAIT la famine, c'est-à-dire la seule erreur qui explique la panne.
  let client: PoolClient
  try {
    client = await pool.connect()
  } catch (err) {
    // Nomme (`DB_POOL_TIMEOUT`) et journalise, puis RELANCE telle quelle : on ne transforme pas.
    journaliserCoupure(err, text)
    throw err
  }
  try {
    // `timeoutMs` est une constante serveur (jamais une entrée HTTP) → interpolation sûre,
    // tronquée à l'entier par sécurité (statement_timeout attend un entier de millisecondes).
    await client.query(`SET statement_timeout = ${Math.trunc(timeoutMs)}`)
    try {
      return await client.query<T>(text, params)
    } catch (err) {
      // ⚠️ `client.query` NE PASSE PAS par l'enveloppe de `pool.query` : sans cet appel, le
      // chemin opt-in serait le SEUL de l'application à couper sans rien nommer — alors que
      // c'est celui qui coupe le PLUS SOUVENT (plafond 5 s contre 35/45 s ailleurs), et le seul
      // qui fabrique délibérément des `57014`. La branche `serveur` de `journaliserCoupure`
      // n'était donc atteignable par AUCUN chemin réel : elle n'était couverte que par un test
      // qui mocke `pool.query`. Relevé en revue adverse le 2026-09-13 (AC9/D4).
      // ⛔ L'erreur est RELANCÉE telle quelle : on la nomme, on ne la transforme pas.
      journaliserCoupure(err, text)
      throw err
    }
  } finally {
    try {
      await client.query('RESET statement_timeout')
    } catch {
      // Connexion cassée (timeout dur, perte réseau) → le release la retire du pool, rien à RESET.
      // ⚠️ Le `try/catch` est OBLIGATOIRE (AC6) : sans lui, l'échec du `RESET` sur une connexion
      // morte MASQUERAIT l'erreur d'origine, c'est-à-dire la seule qui explique la panne.
    }
    client.release()
  }
}

export default pool
