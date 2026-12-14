// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Service d'exécution de l'UNION cross-VM `/territoires` (story 15-5).
 *
 * Orchestration I/O partagée par les routes espèce et taxon supra (DRY — évite
 * de dupliquer ~40 lignes de fallback/seuil dans deux `route.ts`). La
 * construction SQL **pure** vit dans `territoiresQuery.ts` ; ce module ajoute
 * `pool.query` + le fallback 42P01 (AC3) + le garde-seuil `tooLarge` (AC7).
 *
 * Stratégie (deux phases) :
 *   1. **COUNT-first** (AC7) : compter les lignes agrégées sans les charger. Si
 *      `count > seuil` → marqueur `{ rows: [], tooLarge: true, count }`, on ne
 *      matérialise JAMAIS les 277-357k lignes.
 *   2. **FETCH** sinon : renvoyer la matière agrégée `{ rows }`.
 *
 * Fallback cross-VM (AC3) : l'UNION assemblée est tentée d'un bloc (cas nominal
 * `web` / AuRA complète). Si une VM `observatoire_{type}` est absente
 * (`42P01`/`42703`, instance `mdv` partielle), la requête d'ensemble échoue → on
 * bascule en exécution **par type**, chaque branche étant indépendamment
 * `try/catch` : un type absent sort de l'UNION (contribue `0`/`[]`), les types
 * présents sont servis. Toutes absentes → `count = 0` → `{ rows: [] }`. Jamais de
 * 500 sur VM manquante.
 */
import pool, { POOL_MAX } from '@/lib/db'
import { mapAvecConcurrence } from '@/lib/concurrence'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import {
  buildTerritoiresAggQuery,
  buildTerritoiresCountQuery,
  mapTerritoireRows,
  resolveBreakdownEntries,
  TERRITOIRES_TOO_LARGE_THRESHOLD,
  type BreakdownEntry,
  type TerritoireBreakdownDbRow,
  type TerritoiresBreakdownPayload,
} from './territoiresQuery'

/**
 * Concurrence du repli cross-VM — story `backlog-perf-concurrence-bornee-pool` (A4, D1).
 *
 * ⚠️ **Ce repli est le chemin NOMINAL des instances `mdv` partielles**, pas un chemin dégradé.
 * Une instance `mdv` partielle (`HEALTH_EXPECTED_VMS=com,epci,mailles`) y passe à CHAQUE appel des deux routes
 * `territoires`, puisque la requête d'ensemble y échoue toujours en `42P01`. Un `Promise.all`
 * sur les 7 types y lançait donc **7 requêtes simultanées sur un pool `max: 5`** : deux en file
 * d'attente, et les cinq autres monopolisant le pool pour TOUTE l'instance — c'est-à-dire pour
 * les autres pages en vol au même instant, qui n'ont rien demandé.
 *
 * Le `- 1` évite qu'**un** repli en vol n'absorbe le pool entier. ⛔ **Il ne promet rien au-delà** :
 * la borne est par APPEL, le pool est par PROCESS, donc deux replis concurrents prennent 8 clients
 * sur 5 (mesuré en revue de code, 2026-09-13). La concurrence entre requêtes HTTP est un autre
 * sujet, ouvert sous `A4-constat-3` — ne pas lire cette borne comme son remède.
 *
 * ⛔ `POOL_MAX` est IMPORTÉ, jamais recopié : un `4` en littéral ici serait une seconde vérité,
 * et le jour où `max` bougera — le commentaire de `db.ts` dit qu'il bougera, avec `waitingCount`
 * sous les yeux — la borne ne suivrait pas, sans un mot.
 *
 * ⛔ **Ce n'est PAS un gain de temps** : 7 éléments à 4 en vol font 4 puis 3. C'est borné, pas
 * accéléré, et ce chemin n'a jamais été mesuré sur aucune instance (§F1 de la story).
 */
const LIMITE_REPLI_CROSS_VM = POOL_MAX - 1

/** L'erreur PostgreSQL désigne-t-elle une VM/colonne absente (fallback cross-VM) ? */
function isUndefinedRelation(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code
  return code !== undefined && PG_UNDEFINED.has(code)
}

/** COUNT mono-type tolérant : VM absente → 0, sinon propage l'erreur. */
async function countOneType(
  entry: BreakdownEntry,
  whereCol: string,
  whereParam: string | number | number[]
): Promise<number> {
  try {
    const { sql, params } = buildTerritoiresCountQuery([entry], whereCol, whereParam)
    const r = await pool.query<{ count: string | number }>(sql, params)
    return Number(r.rows[0]?.count ?? 0)
  } catch (error) {
    if (isUndefinedRelation(error)) return 0
    throw error
  }
}

/** FETCH mono-type tolérant : VM absente → [], sinon propage l'erreur. */
async function fetchOneType(
  entry: BreakdownEntry,
  whereCol: string,
  whereParam: string | number | number[]
) {
  try {
    const { sql, params } = buildTerritoiresAggQuery([entry], whereCol, whereParam)
    const r = await pool.query<TerritoireBreakdownDbRow>(sql, params)
    return mapTerritoireRows(r.rows)
  } catch (error) {
    if (isUndefinedRelation(error)) return []
    throw error
  }
}

/** Compte les lignes agrégées (UNION d'un bloc ; fallback par type si VM absente). */
async function countBreakdown(
  entries: BreakdownEntry[],
  whereCol: string,
  whereParam: string | number | number[]
): Promise<number> {
  try {
    const { sql, params } = buildTerritoiresCountQuery(entries, whereCol, whereParam)
    const r = await pool.query<{ count: string | number }>(sql, params)
    return Number(r.rows[0]?.count ?? 0)
  } catch (error) {
    if (!isUndefinedRelation(error)) throw error
    const counts = await mapAvecConcurrence(entries, LIMITE_REPLI_CROSS_VM, (e) =>
      countOneType(e, whereCol, whereParam),
    )
    return counts.reduce((a, b) => a + b, 0)
  }
}

/** Récupère la matière agrégée (UNION d'un bloc ; fallback par type si VM absente). */
async function fetchBreakdownRows(
  entries: BreakdownEntry[],
  whereCol: string,
  whereParam: string | number | number[]
) {
  try {
    const { sql, params } = buildTerritoiresAggQuery(entries, whereCol, whereParam)
    const r = await pool.query<TerritoireBreakdownDbRow>(sql, params)
    return mapTerritoireRows(r.rows)
  } catch (error) {
    if (!isUndefinedRelation(error)) throw error
    const perType = await mapAvecConcurrence(entries, LIMITE_REPLI_CROSS_VM, (e) =>
      fetchOneType(e, whereCol, whereParam),
    )
    return perType.flat()
  }
}

/**
 * Point d'entrée unique des deux routes. `whereCol`/`whereParam` encapsulent la
 * seule différence espèce ↔ taxon :
 *   - espèce : `whereCol = 'cd_ref'`, `whereParam = cdRef` (entier)
 *   - taxon  : `whereCol = RANG_COL[rang]`, `whereParam = lbNom` (via `perimetreSupra`)
 */
export async function fetchTerritoiresBreakdown(
  whereCol: string,
  whereParam: string | number | number[]
): Promise<TerritoiresBreakdownPayload> {
  const entries = resolveBreakdownEntries()

  // Phase 1 — seuil sans charger les lignes (AC7).
  const count = await countBreakdown(entries, whereCol, whereParam)
  if (count > TERRITOIRES_TOO_LARGE_THRESHOLD) {
    return { rows: [], tooLarge: true, count }
  }

  // Phase 2 — matière agrégée.
  const rows = await fetchBreakdownRows(entries, whereCol, whereParam)
  return { rows }
}
