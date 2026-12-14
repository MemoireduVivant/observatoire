// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Infrastructure de la sonde : le pool DÉDIÉ et la fabrique de `Contexte` (D-C0-6, AC8, AC12).
 * Aucun effet de bord à l'import : `run.ts` décide quand ouvrir quoi.
 *
 * ⛔ Le pool applicatif de `src/lib/db.ts` n'est JAMAIS importé, même transitivement (garde :
 * `__tests__/infra.test.ts`). Il a `max: 5`, et le dépôt y a déjà mesuré une famine à 5,45 s :
 * la sonde affamerait les visiteurs de l'instance qu'elle vérifie.
 */
import { Pool } from 'pg'
import { Indetermine, type Contexte, type DateIso, type ReponseHttp } from './types'
import { entetesBadge, estRefusBarriere, MESSAGE_BARRIERE } from '../badgeAcces'

/** Deux connexions : une tient le verrou consultatif de session, l'autre mesure. */
export const SONDE_POOL_MAX = 2
/** La sonde conclut ou se tait. ⚠️ Les scripts de build posent `0` : réglages opposés EXPRÈS. */
export const SONDE_STATEMENT_TIMEOUT_MS = 30_000
/** Plafond client : au-dessus du plafond serveur, pour que le serveur coupe d'abord (motif lisible). */
export const SONDE_QUERY_TIMEOUT_MS = 35_000
/** Une route qui ne répond pas en une minute rend INDÉTERMINÉ. */
export const SONDE_HTTP_TIMEOUT_MS = 60_000

/**
 * Réglages posés par le PAQUET DE DÉMARRAGE libpq, jamais par `pool.on('connect')` : la seconde
 * forme est muette quand une requête fait son propre `SET` puis `RESET` (le `RESET` revient à la
 * valeur de démarrage, pas à celle du `SET`). Même patron que `src/lib/db.ts`.
 *
 *   · `jit=off` : sur un serveur dont le bitcode PostGIS est cassé, un plan au-dessus de 500 000
 *     part en FATAL.
 *     Posé au pool applicatif, PAS aux scripts : la sonde le pose elle-même.
 *   · `statement_timeout=30000` : la sonde conclut ou se tait.
 *   · `default_transaction_read_only=on` : AC12 tenu par le serveur, pas seulement par la
 *     relecture du diff. Une écriture échouerait (`25006`) au lieu de passer.
 *
 * `PGOPTIONS` est préservé et placé AVANT : à clés égales libpq retient la dernière, donc nos
 * trois réglages ne peuvent pas être desserrés par l'environnement.
 */
export function optionsDemarrage(pgoptions: string | undefined = process.env.PGOPTIONS): string {
  return [
    pgoptions,
    '-c jit=off',
    `-c statement_timeout=${SONDE_STATEMENT_TIMEOUT_MS}`,
    '-c default_transaction_read_only=on',
  ]
    .filter(Boolean)
    .join(' ')
}

export function creerPoolSonde(): Pool {
  const pool = new Pool({
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    max: SONDE_POOL_MAX,
    application_name: 'obs-concordance',
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 10_000,
    query_timeout: SONDE_QUERY_TIMEOUT_MS,
    keepAlive: true,
    options: optionsDemarrage(),
  })
  // Un client INACTIF qui meurt (tunnel coupé) ne doit pas faire tomber le process. ⚠️ Cet écouteur
  // ne couvre pas un client EMPRUNTÉ (pg-pool retire le sien au checkout) : le client qui tient le
  // verrou porte donc son propre écouteur, posé par `run.ts`.
  pool.on('error', (err) => console.error('[concordance] client du pool en erreur :', err.message))
  return pool
}

/** Une requête de la sonde ne peut être qu'une lecture (AC12). Refus AVANT l'envoi. */
export function exigerLecture(texte: string): void {
  const sansCommentaires = texte.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').trim()
  if (!/^(select|with)\b/i.test(sansCommentaires)) {
    throw new Error(`la sonde ne lit que (SELECT/WITH) ; requête refusée : ${sansCommentaires.slice(0, 60)}`)
  }
  // Une seule instruction : sans paramètres, node-pg passe par le protocole simple, qui en
  // accepte plusieurs (`SELECT 1; DELETE …`). La lecture seule du serveur reste la défense finale.
  if (/;\s*\S/.test(sansCommentaires)) {
    throw new Error(`la sonde n’envoie qu’une instruction à la fois ; requête refusée : ${sansCommentaires.slice(0, 60)}`)
  }
  // Une CTE qui écrit (`WITH x AS (DELETE … RETURNING *) SELECT …`) commence bien par WITH.
  if (/\b(insert|update|delete|merge)\b/i.test(sansCommentaires) && /^with\b/i.test(sansCommentaires)) {
    throw new Error(`la sonde refuse une CTE qui écrit ; requête refusée : ${sansCommentaires.slice(0, 60)}`)
  }
}

export interface ParametresContexte {
  readonly serveur: string
  readonly schema: string
  readonly aujourdhui: DateIso
  readonly perimetre: { readonly regnes: readonly string[] }
  readonly budget: number
  readonly requeteSql: (texte: string, params: readonly unknown[]) => Promise<Record<string, unknown>[]>
  readonly get?: (url: string) => Promise<ReponseHttp>
  readonly memoPartage: Map<string, Promise<unknown>>
}

/** Fabrique un `Contexte` dont le budget se compte ici, pour UNE paire. */
export function fabriquerContexte(p: ParametresContexte): { contexte: Contexte; lignesLues: () => number } {
  let lignes = 0
  const get = p.get ?? getHttp
  const contexte: Contexte = {
    aujourdhui: p.aujourdhui,
    schema: p.schema,
    perimetre: p.perimetre,
    compter(n) {
      lignes += n
      if (lignes > p.budget) {
        throw new Indetermine(
          `budget de ${p.budget.toLocaleString('fr-FR')} lignes dépassé (${lignes.toLocaleString('fr-FR')} lues) : ` +
            'la paire est plus lourde que déclaré, la sonde s’arrête plutôt que de continuer à charger ' +
          '(overcommit strict). ⚠️ Le budget est compté APRÈS chaque lecture : il borne l’accumulation, ' +
          'pas la taille d’une réponse isolée'
        )
      }
    },
    async get(chemin) {
      return get(new URL(chemin, p.serveur).toString())
    },
    async sql<T extends Record<string, unknown>>(texte: string, params: readonly unknown[] = []) {
      exigerLecture(texte)
      const rows = await p.requeteSql(texte, params)
      contexte.compter(rows.length)
      return rows as T[]
    },
    memo<T>(cle: string, f: () => Promise<T>): Promise<T> {
      let v = p.memoPartage.get(cle)
      if (!v) {
        v = f()
        p.memoPartage.set(cle, v)
      }
      return v as Promise<T>
    },
  }
  return { contexte, lignesLues: () => lignes }
}

/**
 * GET à l'origine. `cache-control: no-cache` demande à tout intermédiaire de revalider ; il est
 * sans effet sur l'`unstable_cache` d'une route, qui est un cache serveur (voir P1, AC19 bis).
 * Un 5xx, un délai dépassé ou une erreur réseau ne sont pas des mesures : INDÉTERMINÉ.
 */
export async function getHttp(url: string): Promise<ReponseHttp> {
  const r = await fetch(url, {
    headers: {
      accept: 'application/json',
      'cache-control': 'no-cache',
      'user-agent': 'obs-concordance/0',
      // Barrière d'accès d'une instance privée (AC8) : le badge, si l'opérateur l'a posé.
      ...entetesBadge(),
    },
    signal: AbortSignal.timeout(SONDE_HTTP_TIMEOUT_MS),
  })
  if (r.status >= 500) throw new Indetermine(`${new URL(url).pathname} a répondu ${r.status}`)
  // AC8 : un refus de la barrière se NOMME. Il reste INDÉTERMINÉ (code de sortie 2), jamais une
  // absence qui concorderait avec une autre et rendrait VERT.
  if (await estRefusBarriere(r)) throw new Indetermine(`${new URL(url).pathname} : ${MESSAGE_BARRIERE}`)
  // Un 404 est une réponse du produit (la fiche n'existe pas) : la paire le lit comme une
  // absence. Tout autre 4xx (401/403 d'un site protégé, 429 d'une limite de débit…) dit
  // seulement que la sonde n'a pas pu lire : deux tels refus « concorderaient » comme deux
  // absences et rendraient VERT. D-C0-3 : dans le doute, INDÉTERMINÉ.
  if (r.status >= 400 && r.status !== 404) {
    throw new Indetermine(`${new URL(url).pathname} a répondu ${r.status} : la sonde n’a pas pu lire`)
  }
  const texte = await r.text()
  let corps: unknown = null
  try {
    corps = texte ? JSON.parse(texte) : null
  } catch {
    if (r.status === 200) throw new Indetermine(`${new URL(url).pathname} : réponse 200 qui n’est pas du JSON`)
  }
  return { statut: r.status, corps }
}
