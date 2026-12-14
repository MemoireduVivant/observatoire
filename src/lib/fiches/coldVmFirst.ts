// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Helper VM-first → live pour le chemin FROID des feeds de fiche taxon supra
 * (story backlog-perf-fiche-taxon, T1/T2). Généralise le pattern de `fetchTaxonKpi`
 * (Plan C KPI) : on tente d'abord la VM agrégat précalculée (rapide sur les gros
 * taxa), et on FALLBACK GRACIEUSEMENT vers la requête live si :
 *   - la VM est absente (42P01/42703 ∈ PG_UNDEFINED — instance mdv sans la VM), OU
 *   - la VM ne renvoie AUCUNE ligne (taxon absent / refresh en retard).
 *
 * ⚠️ `coldVmFirstRows` est RÉSERVÉ au chemin NON FILTRÉ (cube de montage / cold load). Le chemin
 * filtré SANS LIEU a son pendant, {@link distinctFiltreRows} (story comptage 3, D4) ; le chemin
 * filtré AVEC lieu reste sur les builders live (une somme bornée à une zone est exacte).
 *
 * Toute autre erreur SQL est relancée (un vrai bug ne doit jamais être masqué).
 */
import type { QueryResult, QueryResultRow } from 'pg'
import pool from '@/lib/db'
import { PG_UNDEFINED } from '@/lib/pgErrors'

/** Une requête paramétrée prête à exécuter (SQL + params positionnels). */
export interface PreparedQuery {
  sql: string
  params: unknown[]
}

/**
 * Exécute `vmQuery` (VM précalculée) ; retombe sur `liveQuery` (scan live) si la VM
 * est absente OU renvoie 0 ligne. Renvoie toujours les `rows` (jamais `undefined`).
 */
export async function coldVmFirstRows<T extends QueryResultRow>(
  vmQuery: PreparedQuery,
  liveQuery: PreparedQuery,
): Promise<T[]> {
  try {
    const vmResult = await pool.query<T>(vmQuery.sql, vmQuery.params)
    if (vmResult.rows.length > 0) return vmResult.rows
    // VM présente mais taxon absent (refresh en retard) → live ci-dessous.
  } catch (error) {
    // INV-005 (énoncé canonique: docs/invariants/README.md)
    // @invariant:INV-005
    const code = (error as { code?: string } | null)?.code
    if (!code || !PG_UNDEFINED.has(code)) throw error
    // VM absente (mdv) → fallback live.
  }
  const liveResult: QueryResult<T> = await pool.query<T>(liveQuery.sql, liveQuery.params)
  return liveResult.rows
}

/**
 * Variante **gracieuse par clé** de {@link coldVmFirstRows} : VM-first → fallback live,
 * puis si le live échoue AUSSI sur `PG_UNDEFINED` (relation/colonne absente — instance
 * mdv minimale / schéma non migré, ex. `cd_ref_sp` absent → `42703`) → renvoie `[]`
 * plutôt que de propager (jamais 500). Conserve le contrat de robustesse par clé des
 * feeds `annuel`/`decouvertes`/`anMois` (stories 16-1 / 18-58, ex-`gracefulRows`) sur le
 * chemin froid VM-first. Toute autre erreur (bug réel) est relancée.
 */
export async function coldVmFirstRowsGraceful<T extends QueryResultRow>(
  vmQuery: PreparedQuery,
  liveQuery: PreparedQuery,
): Promise<T[]> {
  try {
    return await coldVmFirstRows<T>(vmQuery, liveQuery)
  } catch (error) {
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) return []
    throw error
  }
}

/**
 * Chemin FILTRÉ SANS LIEU (story `backlog-comptage-obs-distinctes-3-fiches-filtrees`, D4) : la
 * requête distincte (`comptageObsDistinctes.ts`), puis le REPLI d'avant la story si l'objet manque.
 *
 * ⚠️ Deux différences voulues avec {@link coldVmFirstRows} :
 *  - l'exécuteur est INJECTÉ (`queryWithTimeout` sur le re-fetch opt-in de la fiche taxon) ;
 *  - un objet absent (`42P01` / `42703`) est DIT : `console.error` nomme la surface et le code, parce
 *    qu'une instance servie par le repli affiche un compte gonflé et que personne ne le verrait.
 * 0 ligne ⇒ repli aussi : sous un filtre, c'est soit « rien ne passe » (le repli rend 0 ligne lui
 *   aussi), soit une VM en retard (le repli rend la somme de zone). ⛔ Jamais un 0 inventé.
 * Toute autre erreur est relancée.
 */
export async function distinctFiltreRows<T extends QueryResultRow>(
  distinctQuery: PreparedQuery,
  repli: () => Promise<T[]>,
  etiquette: string,
  exec: (sql: string, params: unknown[]) => Promise<QueryResult<T>> = (sql, params) => pool.query<T>(sql, params),
): Promise<T[]> {
  try {
    const r = await exec(distinctQuery.sql, distinctQuery.params)
    if (r.rows.length > 0) return r.rows
  } catch (error) {
    // INV-005 (énoncé canonique: docs/invariants/README.md)
    // @invariant-unchanged:INV-005
    const code = (error as { code?: string } | null)?.code
    if (!code || !PG_UNDEFINED.has(code)) throw error
    console.error(`${etiquette} : VM de comptage distinct ou catalogue absent (${code}) — repli sur la somme de zone`)
  }
  return repli()
}
