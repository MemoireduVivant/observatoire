// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lib SQL **pure** (aucun I/O) — construction de l'UNION cross-VM `observatoire_*`
 * pour la ventilation des observations d'un taxon par territoire × année × mois.
 *
 * Story 15-5 (couche data, Epic 15 — fiches explorables). Source = UNION ALL des
 * VMs `observatoire_{type}` (Option B du spike 15-0), JAMAIS les observations en direct.
 * Même grain `(code_zone × an_obs × mois_obs × cd_ref)` pour toutes les VMs ;
 * `cd_ref` est **sommé** (non exposé) → la matière rendue est pré-agrégée
 * server-side au grain `(type_territoire × code_zone × nom_zone × an_obs × mois_obs)`.
 *
 * Garanties de sécurité SQL (AC4, `docs/sql-geonature.md`, `src/lib/dbSchema.ts`) :
 *   - **Aucune concaténation de valeur** : `cd_ref`/`lb_nom` ($1, partagé entre
 *     toutes les branches de l'UNION), `type_territoire` et `type_zone`
 *     (pnr/rnn) passent tous en **paramètres positionnels** `$N`.
 *   - Seuls des **identifiants whitelistés** (constantes serveur) sont interpolés :
 *     `config.vm` (résolu par `vm()` → jamais `web.*` hardcodé), `config.codeCol`,
 *     `config.nomCol`, `config.typeCol`, et `whereCol` (issu de `RANG_COL` via
 *     `perimetreSupra` pour le taxon, ou la constante `'cd_ref'` pour l'espèce).
 *     PostgreSQL ne paramétrant pas les noms de colonnes, l'interpolation de ces
 *     constantes serveur est légitime.
 *   - La liste des types vient **toujours** de `getTerritoireConfig` (whitelist),
 *     jamais du paramètre HTTP `?type=`.
 *
 * Pureté : ce module n'importe ni `pool`/`pg` ni `process.env`. Il est consommé
 * par le service d'exécution (`territoiresService.ts`, qui porte le fallback
 * 42P01 et le garde-seuil) et par les tests unitaires.
 */
import { predicatPerimetre } from '../taxonStatsQueries'
import {
  getTerritoireConfig,
  TERRITOIRE_ORDER,
  type TerritoireConfig,
} from '../territoireConfig'

/**
 * Ligne de ventilation territoriale **pré-agrégée** rendue par la route. Une
 * ligne par `(type_territoire × code_zone × nom_zone × an_obs × mois_obs)` ;
 * `nb_obs` = somme des observations sur tous les `cd_ref` du taxon (D6 : les
 * années/mois disponibles en dérivent — source de vérité temporelle unique).
 */
export interface TerritoireBreakdownRow {
  /** Clé de type whitelistée (`com`/`epci`/`znieff`/`ens`/`pnr`/`rnn`/`mailles`). */
  type_territoire: string
  code_zone: string
  nom_zone: string
  an_obs: number
  mois_obs: number
  nb_obs: number
}

/**
 * Payload des routes `/territoires`. Cas nominal : `{ rows }`. Cas dégradé
 * honnête (D8/AC7) : `{ rows: [], tooLarge: true, count }` quand l'UNION agrégée
 * dépasse le seuil — l'UI (15-9/15-10) désactive alors le cross-filtering
 * territorial avec un message éditorial, **sans** charger 277-357k lignes.
 */
export interface TerritoiresBreakdownPayload {
  rows: TerritoireBreakdownRow[]
  tooLarge?: boolean
  count?: number
}

/**
 * Seuil de dégradation honnête (D8/AC7, repère figé du spike 15-0). Au-delà de ce
 * nombre de lignes agrégées, la route renvoie le marqueur `tooLarge` au lieu de
 * servir la matière. Repères spike (base réelle, warm) : Paridae ≈ 78k (servi),
 * Aves ≈ 277k / règne ≈ 357k (> SLO ~1 s → dégradés). Pas de troncature
 * silencieuse, pas de VM Plan C bis en V1.
 */
export const TERRITOIRES_TOO_LARGE_THRESHOLD = 100_000

/** Couple (clé de type whitelistée, config VM résolue) d'une branche d'UNION. */
export interface BreakdownEntry {
  type: string
  config: TerritoireConfig
}

/**
 * Résout la liste des types parcourus (D1) — **toujours** depuis la whitelist
 * `getTerritoireConfig`, dans l'ordre canonique `TERRITOIRE_ORDER`. Un type sans
 * config (désactivé) est omis. Aucune entrée HTTP n'intervient.
 */
export function resolveBreakdownEntries(): BreakdownEntry[] {
  return TERRITOIRE_ORDER
    .map((type) => {
      const config = getTerritoireConfig(type)
      return config ? { type, config } : null
    })
    .filter((e): e is BreakdownEntry => e !== null)
}

/**
 * Construit le SQL agrégé d'UNION ALL cross-VM `{ sql, params }`.
 *
 * `whereParam` (cd_ref espèce ou lb_nom taxon) est **partagé** par toutes les
 * branches en `$1` ; `type_territoire` et `type_zone` (pnr/rnn) sont ajoutés en
 * positionnels successifs. Chaque branche agrège déjà au grain cible
 * (`GROUP BY codeCol, an_obs, mois_obs`, `SUM(nb_obs)`) ; l'enveloppe externe
 * refait `GROUP BY (type_territoire, code_zone, nom_zone, an_obs, mois_obs)` +
 * `SUM(nb_obs)` (D8, no-op sur le volume mais shape canonique fidèle au spike).
 *
 * Appelée avec **une seule** entrée, elle produit la requête mono-type
 * réutilisée par le fallback 42P01 (un type absent sort de l'UNION).
 *
 * @param entries   branches à assembler (≥ 1) — issues de `resolveBreakdownEntries`
 * @param whereCol  colonne de périmètre whitelistée (`'cd_ref'` ou `RANG_COL[rang]`)
 * @param whereParam valeur de périmètre (cd_ref entier ou lb_nom) → toujours `$1`
 */
export function buildTerritoiresAggQuery(
  entries: BreakdownEntry[],
  whereCol: string,
  whereParam: string | number
): { sql: string; params: (string | number)[] }
export function buildTerritoiresAggQuery(
  entries: BreakdownEntry[],
  whereCol: string,
  whereParam: string | number | number[]
): { sql: string; params: (string | number | number[])[] }
export function buildTerritoiresAggQuery(
  entries: BreakdownEntry[],
  whereCol: string,
  whereParam: string | number | number[]
): { sql: string; params: (string | number | number[])[] } {
  const params: (string | number | number[])[] = [whereParam]
  // Story `backlog-fiche-espece-perimetre-sous-especes` : un TABLEAU de `cd_ref` est le groupe
  // d'une espèce et de ses sous-espèces : `cd_ref = ANY($1::int[])`. Scalaire ⇒ SQL inchangé.
  const perimetre = predicatPerimetre(whereCol, Array.isArray(whereParam))

  const branches = entries.map(({ type, config }) => {
    const typeIdx = params.push(type) // index 1-based du type (valeur positionnelle)
    let typeFilter = ''
    if (config.typeCol && config.typeVal) {
      const tvIdx = params.push(config.typeVal)
      typeFilter = ` AND ${config.typeCol} = $${tvIdx}`
    }
    return `      SELECT
        $${typeIdx}::text        AS type_territoire,
        ${config.codeCol}::text  AS code_zone,
        MAX(${config.nomCol})    AS nom_zone,
        an_obs,
        mois_obs,
        SUM(nb_obs)::bigint      AS nb_obs
      FROM ${config.vm}
      WHERE ${perimetre}${typeFilter}
      GROUP BY ${config.codeCol}, an_obs, mois_obs`
  })

  const inner = branches.join('\n      UNION ALL\n')

  const sql = `
    SELECT
      type_territoire,
      code_zone,
      nom_zone,
      an_obs,
      mois_obs,
      SUM(nb_obs)::bigint AS nb_obs
    FROM (
${inner}
    ) u
    GROUP BY type_territoire, code_zone, nom_zone, an_obs, mois_obs`

  return { sql, params }
}

/**
 * Enveloppe `buildTerritoiresAggQuery` dans un `COUNT(*)` — compte le nombre de
 * lignes **agrégées** sans les matérialiser côté Node (AC7 : « sans charger les
 * 277-357k lignes »). PostgreSQL exécute l'agrégation server-side mais ne
 * renvoie qu'un entier.
 */
export function buildTerritoiresCountQuery(
  entries: BreakdownEntry[],
  whereCol: string,
  whereParam: string | number
): { sql: string; params: (string | number)[] }
export function buildTerritoiresCountQuery(
  entries: BreakdownEntry[],
  whereCol: string,
  whereParam: string | number | number[]
): { sql: string; params: (string | number | number[])[] }
export function buildTerritoiresCountQuery(
  entries: BreakdownEntry[],
  whereCol: string,
  whereParam: string | number | number[]
): { sql: string; params: (string | number | number[])[] } {
  const { sql, params } = buildTerritoiresAggQuery(entries, whereCol, whereParam)
  return { sql: `SELECT COUNT(*)::bigint AS count FROM (${sql}) c`, params }
}

/** Ligne brute renvoyée par PostgreSQL (bigint → string ; entiers → number). */
export interface TerritoireBreakdownDbRow {
  type_territoire: string
  code_zone: string
  nom_zone: string | null
  an_obs: number | string | null
  mois_obs: number | string | null
  nb_obs: number | string | null
}

/** Convertit une valeur PostgreSQL en `number` (0 par défaut si null/NaN). */
function toNum(value: number | string | null | undefined): number {
  if (value === null || value === undefined) return 0
  const n = typeof value === 'string' ? Number(value) : value
  return Number.isFinite(n) ? n : 0
}

/** Mappe les lignes brutes vers la shape publique `TerritoireBreakdownRow[]`. */
export function mapTerritoireRows(rows: TerritoireBreakdownDbRow[]): TerritoireBreakdownRow[] {
  return rows.map((row) => ({
    type_territoire: row.type_territoire,
    code_zone: row.code_zone,
    nom_zone: row.nom_zone ?? '',
    an_obs: toNum(row.an_obs),
    mois_obs: toNum(row.mois_obs),
    nb_obs: toNum(row.nb_obs),
  }))
}
