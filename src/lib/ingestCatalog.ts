// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Périmètre des scripts d'ingestion enrichissement — helpers **purs** (story 18-25).
 *
 * Aucune dépendance `pg`, `fetch`, ni `process.env` (au-delà du `process.argv` par
 * défaut du parseur de flag) : la construction du SQL de catalogue et la détection du
 * mode delta sont isolées ici pour être testées hors réseau/DB (TDD rouge→vert).
 *
 * **Mode `--only-missing` (delta / réconciliation).** Les deux scripts
 * (`ingest_taxon_media.ts`, `ingest_taxon_repartition.ts`) itèrent par défaut sur le
 * catalogue COMPLET de l'instance. Le flag `--only-missing` borne ce périmètre aux
 * `cd_ref` **absents** de la table cible (`${DB_SCHEMA}.taxon_media` /
 * `taxon_repartition`) via un anti-join `WHERE NOT EXISTS` — re-run rapide après ajout
 * d'espèces, sans re-fetcher l'API tierce pour ce qui est déjà seedé. Modèle mental :
 * le catalogue est la **cible**, la table enrichie l'**état courant**, `--only-missing`
 * comble le **delta**.
 *
 * Le flag ne change QUE le périmètre LU. La sémantique d'écriture des scripts
 * (DELETE+upsert media, ON CONFLICT répartition) est inchangée — idempotence préservée.
 *
 * Multi-tenant : `schema` / `targetTable` sont résolus depuis `DB_SCHEMA` côté script
 * (constantes serveur, jamais une entrée HTTP) — sûrs en template literal. `cd_ref`
 * reste un identifiant de jointure, pas une valeur utilisateur interpolée.
 *
 * Story backlog-instances-gbif-6 (A6) :
 *   - **Ordre `nb_obs DESC`, tie-break `cd_ref`** (D-A6-2), par DÉFAUT. Sur un seed complet
 *     l'ordre ne change rien à ce qui est écrit ; il ne compte que sous `--limit N` et après
 *     une interruption, et dans les deux cas « les plus observées d'abord » est la seule
 *     réponse utile. Le tie-break garde l'ordre déterministe.
 *   - **`--regne <nom>`** (D-A6-5) : filtre en PARAMÈTRE POSITIONNEL `$1`, jamais interpolé
 *     (la valeur vient de la CLI). Aucun règne n'est codé en dur ici (règle n° 14).
 *   - **Prédicat d'anti-jointure optionnel** (D-A6-4) : `taxon_descriptions` a pour clé
 *     `(cd_ref, rang)`, l'anti-jointure de la passe espèces doit donc ignorer les lignes
 *     supra. Constante serveur (`ANTI_JOIN_RANG_ESPECE`), jamais une entrée CLI.
 *   - Le SELECT porte `regne` et `cd_ref_sp` pour la ventilation finale (D-A6-8).
 *
 * Les trois scripts d'ingestion passent par ici : c'est le point de passage UNIQUE du
 * catalogue lu. Ne pas écrire une quatrième requête de catalogue dans un script.
 */

/**
 * Détecte le mode delta. `--only-missing` présent dans `argv` → `true`. Le mode full
 * (défaut) re-traite tout le catalogue ; `--refresh` est un **alias explicite** de ce
 * mode full (lisibilité runbook) et ne force donc PAS `only-missing`. Composable avec
 * `--limit` (garde-fou de validation borné).
 */
export function parseOnlyMissingFlag(argv: string[] = process.argv): boolean {
  return argv.includes('--only-missing')
}

/**
 * Valeur d'un flag CLI, sous les deux formes `--flag valeur` et `--flag=valeur`.
 * `undefined` = flag absent ; `''` = flag présent sans valeur exploitable (ou suivi d'un
 * autre flag). Sans la forme `=`, `--limit=20` valait « flag absent », donc un seed de masse.
 */
function valeurFlag(argv: string[], flag: string): string | undefined {
  const egal = argv.find((a) => a.startsWith(`${flag}=`))
  if (egal !== undefined) return egal.slice(flag.length + 1).trim()
  const i = argv.indexOf(flag)
  if (i === -1) return undefined
  const v = (argv[i + 1] ?? '').trim()
  return v.startsWith('--') ? '' : v
}

/**
 * Flag `--limit N` : borne le nombre de `cd_ref` traités (seed de validation). Absent ⇒
 * `null` (catalogue complet). Présent avec une valeur qui n'est pas un entier > 0 ⇒
 * **erreur**, jamais `null` : même raison que `--regne`, un `--limit abc` ou `--limit 0`
 * qui retomberait sur le catalogue complet lancerait un seed de masse (des heures de
 * réseau) là où l'opérateur voulait une validation. Revue adverse A6, 2026-09-25.
 */
export function parseLimitFlag(argv: string[] = process.argv): number | null {
  const v = valeurFlag(argv, '--limit')
  if (v === undefined) return null
  if (!/^\d+$/.test(v) || Number(v) <= 0) {
    throw new Error(`--limit attend un entier strictement positif (ex. \`--limit 20\`), reçu « ${v} ».`)
  }
  return Number(v)
}

/**
 * Flag `--regne <nom>` (D-A6-5). Absent ⇒ `null` (aucun filtre). Présent SANS valeur
 * exploitable ⇒ **erreur**, jamais `null` : retomber sur « tous règnes » lancerait un seed
 * de masse là où l'opérateur voulait une validation bornée à un règne.
 * La valeur n'est pas validée contre une liste : la liste des règnes vit dans la base du
 * tenant, pas dans le code (règle n° 14). Un règne inconnu donne simplement 0 ligne
 * (les scripts le signalent).
 */
export function parseRegneFlag(argv: string[] = process.argv): string | null {
  const v = valeurFlag(argv, '--regne')
  if (v === undefined) return null
  if (!v) {
    throw new Error('--regne attend un nom de règne (ex. `--regne Fungi`), tel qu’écrit dans le catalogue.')
  }
  return v
}

/**
 * Prédicat d'anti-jointure de la passe espèces de `taxon_descriptions` (clé `(cd_ref, rang)`) :
 * sans lui, un `cd_ref` qui n'a qu'une ligne SUPRA (un genre décrit comme genre) serait
 * compté « déjà seedé » pour la passe espèces.
 */
export const ANTI_JOIN_RANG_ESPECE = "m.rang = 'espece'"

/** Paramètres de construction du SQL de catalogue, partagés par les deux branches. */
export interface CatalogSqlParams {
  /** Schéma résolu depuis `DB_SCHEMA` (ex. `'web'` / `'mdv'`). */
  schema: string
  /** Référence complète de la table cible de l'anti-join (ex. `'web.taxon_media'`). */
  targetTable: string
  /** Expression SQL du nom dans la branche VM catalogue (stratégie propre au script). */
  nomExpr: string
  /** Expression SQL du nom dans la branche fallback agrégée (variante `MAX(...)`). */
  nomExprAgg: string
  /** Mode delta : ajoute l'anti-join `WHERE NOT EXISTS` quand `true`. */
  onlyMissing: boolean
  /** Filtre de règne (CLI) — passé en `$1`, jamais interpolé. `null`/absent = aucun filtre. */
  regne?: string | null
  /**
   * Condition supplémentaire DANS le sous-select de l'anti-join (alias `m`). ⛔ Constante
   * serveur uniquement (`ANTI_JOIN_RANG_ESPECE`), jamais une entrée CLI : elle est interpolée.
   */
  antiJoinExtra?: string
}

/** Requête paramétrée prête pour `pool.query(text, values)`. */
export interface CatalogQuery {
  text: string
  values: unknown[]
}

/**
 * Clause `WHERE` du périmètre lu (alias `c` sur la table catalogue, alias `m` sur la table
 * cible). Vide en mode full sans règne. S'applique AVANT un éventuel `GROUP BY`.
 */
function whereClause(p: CatalogSqlParams): CatalogQuery {
  const conds: string[] = []
  const values: unknown[] = []
  if (p.onlyMissing) {
    const extra = p.antiJoinExtra ? ` AND ${p.antiJoinExtra}` : ''
    conds.push(`NOT EXISTS (SELECT 1 FROM ${p.targetTable} m WHERE m.cd_ref = c.cd_ref${extra})`)
  }
  if (p.regne) {
    values.push(p.regne)
    conds.push(`c.regne = $${values.length}`)
  }
  return { text: conds.length ? `WHERE ${conds.join(' AND ')}` : '', values }
}

/**
 * SQL de la branche VM `observatoire_especes_catalogue` (1 ligne/`cd_ref`). Ordre
 * `nb_obs DESC NULLS LAST, cd_ref` (D-A6-2).
 */
export function buildCatalogVmSql(p: CatalogSqlParams): CatalogQuery {
  const where = whereClause(p)
  return {
    text: `SELECT c.cd_ref, ${p.nomExpr} AS nom, c.regne, c.cd_ref_sp
            FROM ${p.schema}.observatoire_especes_catalogue c
            ${where.text}
           ORDER BY c.nb_obs DESC NULLS LAST, c.cd_ref`,
    values: where.values,
  }
}

/**
 * SQL de la branche fallback `observatoire_commune` agrégé (instance sans la VM
 * catalogue). Le filtre s'applique au périmètre lu, AVANT le `GROUP BY cd_ref` — sinon
 * une instance mdv sans la VM catalogue ignorerait le mode delta. `regne` et `cd_ref_sp`
 * sont fonctionnellement dépendants de `cd_ref` ⇒ `MAX` neutre.
 */
export function buildCatalogFallbackSql(p: CatalogSqlParams): CatalogQuery {
  const where = whereClause(p)
  return {
    text: `SELECT c.cd_ref, ${p.nomExprAgg} AS nom, MAX(c.regne) AS regne, MAX(c.cd_ref_sp) AS cd_ref_sp
            FROM ${p.schema}.observatoire_commune c
            ${where.text}
           GROUP BY c.cd_ref
           ORDER BY SUM(c.nb_obs) DESC NULLS LAST, c.cd_ref`,
    values: where.values,
  }
}
