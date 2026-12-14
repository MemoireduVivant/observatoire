// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Répartition mondiale des taxons (GBIF) — helpers **purs** (story 13-2).
 *
 * Aucune dépendance `pg`, `fetch`, ni `process.env` : ce module est importé à la
 * fois par
 *   - les routes de serving `/api/especes/[cd_ref]/repartition` (SQL SELECT) et
 *     `/api/taxons/[rang]/[cd_ref]/repartition` (SQL agrégé) + mapping de lignes,
 *   - le script d'ingestion `scripts/ingest_taxon_repartition.ts` (parsing des
 *     réponses GBIF `species/match` + facette `country`, SQL d'upsert),
 *   - les tests unitaires (fixtures GBIF, sans appel réseau — AC6).
 *
 * Séparer la logique pure de l'I/O (réseau dans le script, `pool.query` dans les
 * routes) garde le tout testable hors réseau : le seed réel (T7) est opéré
 * séparément ; ici on verrouille le contrat de données.
 *
 * Source GBIF : donnée FACTUELLE non-protégeable — aucune licence à arbitrer,
 * aucun champ d'attribution requis (≠ photos iNaturalist, story 13-3). Le
 * `country_code` est l'ISO-2 natif GBIF (clé de jointure du GeoJSON monde, 13-4).
 */

import type { TaxonRangSupra } from './taxonRang'
import { catalogueRangCol } from './taxonRang'
import { GENERIC_PRODUCT_URL } from './productIdentity'

/** User-Agent explicite exigé par l'étiquette d'usage de l'API GBIF. */
export const GBIF_USER_AGENT =
  `obs-mdv/0.1 (${GENERIC_PRODUCT_URL}; répartition taxons) ingest-script`

/** Base de l'API GBIF v1. */
export const GBIF_API_BASE = 'https://api.gbif.org/v1'

/** Valeur `source` de base stockée en base (provenance, pas de licence). */
export const SOURCE_GBIF = 'gbif'

/**
 * matchType GBIF acceptés à l'ingestion (D2, spike 13-1). `EXACT` = fiable ;
 * `FUZZY` accepté mais flaggé (suffixe `:fuzzy` côté `source`). `HIGHERRANK` /
 * `NONE` sont **exclus** : un match à un rang supérieur renverrait l'`usageKey`
 * d'un taxon parent → pays de la mauvaise granularité (un compte de famille
 * entière serait trompeur). Voir aussi le spike `spike_traits_mapping.ts`.
 */
export const GBIF_MATCH_ACCEPTED: ReadonlySet<string> = new Set(['EXACT', 'FUZZY'])

// ──────────────────────────── Serving (routes) ─────────────────────────────

/** Un pays de présence (ISO-2 + nb d'occurrences). */
export interface RepartitionPays {
  country_code: string
  nb_occ: number
}

/**
 * Payload renvoyé par les routes de serving. `pays: []` / `nb_pays: 0` = aucune
 * ligne (ou table/catalogue absent) → l'UI (carte 13-4, bloc 13-5) dégrade
 * gracieusement.
 */
export interface RepartitionPayload {
  pays: RepartitionPays[]
  nb_pays: number
}

/** Réponse « aucune répartition » — partagée routes (absence + fallback 42P01). */
export const EMPTY_REPARTITION: RepartitionPayload = { pays: [], nb_pays: 0 }

/** Ligne brute renvoyée par `pg` pour les deux routes (`nb_occ` int → number). */
export interface RepartitionRow {
  country_code: string
  // int Postgres → number ; SUM()::int (route agrégée) idem. Tolère string par robustesse.
  nb_occ: string | number
}

/**
 * SQL de serving **espèce** (route /api/especes/[cd_ref]/repartition). `cd_ref`
 * ($1) est un **paramètre positionnel** (valeur) — jamais interpolé. `table` est
 * `vm('taxon_repartition')` (constante serveur résolue par `DB_SCHEMA`), donc sûr
 * en template literal. Trié `nb_occ DESC` (pays dominant en tête).
 */
export function buildRepartitionSelectSql(table: string): string {
  return `SELECT country_code, nb_occ
            FROM ${table}
           WHERE cd_ref = $1
           ORDER BY nb_occ DESC`
}

/**
 * SQL de serving **taxon supra** (route /api/taxons/[rang]/[cd_ref]/repartition,
 * D4/D6). Agrégation `SUM(nb_occ)` par `country_code` sur les espèces descendantes :
 * on filtre la VM catalogue (Epic 10-1) sur sa colonne `cd_ref_{rang}` (entier) et
 * on joint la table de répartition sur `cd_ref`.
 *
 * `cd_ref` ($1) = le **cd_ref entier** du taxon supra (= param de route `[id]`,
 * convention docs/routing-fiches.md), **jamais** un nom. La colonne `cd_ref_{rang}` est
 * whitelistée via `RANG_COL[rang]` (constante serveur) — `rang` est validé en
 * amont par `isTaxonRangSupra`, donc l'identifiant de colonne interpolé est sûr.
 * `catalogueTable` / `repartitionTable` sont des `vm(...)` (constantes serveur).
 *
 * Homonymie inter-règne déjà désambiguïsée au build de la VM catalogue
 * (`cd_ref_{rang}` = `MIN(cd_ref)` du taxon de référence). `SUM(...)::int` →
 * `pg` renvoie un number (pas un bigint string).
 */
export function buildRepartitionAggSql(
  catalogueTable: string,
  repartitionTable: string,
  rang: TaxonRangSupra
): string {
  // Périmètre catalogue partagé avec 13-3 (D7) — un seul point à
  // corriger si la stratégie change : src/lib/taxonRang.ts → catalogueRangCol.
  const col = catalogueRangCol(rang)
  return `SELECT r.country_code, SUM(r.nb_occ)::int AS nb_occ
            FROM ${catalogueTable} c
            JOIN ${repartitionTable} r ON r.cd_ref = c.cd_ref
           WHERE c.${col} = $1
           GROUP BY r.country_code
           ORDER BY nb_occ DESC`
}

/**
 * Mappe les lignes DB en payload. `nb_occ` (int / SUM::int) → `number` ; `nb_pays`
 * = nombre de pays. L'ordre `nb_occ DESC` est porté par le SQL (préservé ici).
 */
export function mapRepartitionRows(rows: RepartitionRow[]): RepartitionPayload {
  const pays = rows.map((r) => ({
    country_code: r.country_code,
    nb_occ: Number(r.nb_occ),
  }))
  return { pays, nb_pays: pays.length }
}

// ──────────────────────────── Ingestion (script) ───────────────────────────

/** Réponse GBIF `species/match` (sous-ensemble utilisé). */
export interface GbifMatchResponse {
  usageKey?: number
  matchType?: string
  confidence?: number
  /** Règne du taxon apparié (`Animalia`, `Plantae`, `Fungi`…). */
  kingdom?: string
}

/** Résultat retenu d'un match GBIF (usageKey transient + matchType pour le flag). */
export interface GbifMatch {
  usageKey: number
  /** `'EXACT'` ou `'FUZZY'` (les seuls retenus — cf. `GBIF_MATCH_ACCEPTED`). */
  matchType: string
}

/**
 * Parse une réponse GBIF `species/match`. Retourne `{ usageKey, matchType }`
 * **seulement** si `matchType ∈ {EXACT, FUZZY}` ET `usageKey` présent ; sinon
 * `null` (HIGHERRANK / NONE / réponse vide / usageKey absent) → l'appelant
 * **saute** le taxon et incrémente le compteur de skips (couverture auditable, D7).
 */
export function parseGbifMatch(
  json: GbifMatchResponse | null | undefined,
  regneAttendu?: string | null
): GbifMatch | null {
  if (!json) return null
  if (gbifRegneIncoherent(json, regneAttendu)) return null
  const { usageKey, matchType } = json
  if (typeof usageKey !== 'number' || !Number.isInteger(usageKey) || usageKey <= 0) return null
  if (typeof matchType !== 'string' || !GBIF_MATCH_ACCEPTED.has(matchType)) return null
  return { usageKey, matchType }
}

/**
 * Story backlog-instances-gbif-6 (D-A6-9) : `true` si GBIF a apparié un taxon d'un AUTRE
 * règne que celui du catalogue. Précédent du 2026-09-24 (`26173971`) : un homonyme
 * inter-règnes a fait d'un serpent un coléoptère dans le pont d'import ; ici, le même
 * accident produirait la carte monde d'un autre organisme, sans un message.
 *
 * Contrôle possible seulement si les DEUX règnes sont connus (sinon `false`, accepté).
 * ⚠️ Comparaison EXACTE, sans normalisation : si un nom de règne TaxRef différait de celui
 * de GBIF, le taxon doit tomber en saut COMPTÉ (« règne incohérent »), jamais en
 * appariement accepté.
 */
export function gbifRegneIncoherent(
  json: GbifMatchResponse | null | undefined,
  regneAttendu: string | null | undefined
): boolean {
  const attendu = regneAttendu?.trim()
  const obtenu = typeof json?.kingdom === 'string' ? json.kingdom.trim() : ''
  if (!attendu || !obtenu) return false
  return attendu !== obtenu
}

/** Une facette GBIF `country` : `{ name: ISO-2, count }`. */
interface GbifFacetCount {
  name?: string
  count?: number
}

/** Réponse GBIF `occurrence/search?facet=country` (sous-ensemble utilisé). */
export interface GbifOccurrenceResponse {
  facets?: Array<{ field?: string; counts?: GbifFacetCount[] }>
}

/**
 * Parse la facette `country` d'une réponse GBIF `occurrence/search`. Renvoie la
 * liste `{ country_code, nb_occ }` des pays de présence — aucun seuil au stockage
 * (D3, tous les pays `nb_occ ≥ 1`). Robuste : comparaison du champ de facette
 * insensible à la casse (GBIF renvoie `COUNTRY` en majuscules), pays sans code ou
 * `count ≤ 0` ignorés (impossible à joindre au GeoJSON). Trié `nb_occ DESC` pour
 * un upsert déterministe et des logs lisibles.
 */
export function parseCountryFacet(
  json: GbifOccurrenceResponse | null | undefined
): RepartitionPays[] {
  if (!json?.facets) return []
  const facet = json.facets.find((f) => f.field?.toUpperCase() === 'COUNTRY')
  if (!facet?.counts) return []
  const out: RepartitionPays[] = []
  for (const c of facet.counts) {
    const code = typeof c.name === 'string' ? c.name.trim() : ''
    const nb = typeof c.count === 'number' ? c.count : Number(c.count)
    if (!code || !Number.isFinite(nb) || nb <= 0) continue
    out.push({ country_code: code, nb_occ: nb })
  }
  out.sort((a, b) => b.nb_occ - a.nb_occ)
  return out
}

/**
 * Valeur `source` stockée pour un upsert, dérivée du matchType GBIF (D5) :
 * `'gbif'` pour un match EXACT, `'gbif:fuzzy'` pour un match FUZZY (traçabilité).
 */
export function buildRepartitionSource(matchType: string): string {
  return matchType === 'FUZZY' ? `${SOURCE_GBIF}:fuzzy` : SOURCE_GBIF
}

/** Une ligne prête à upserter (alignée sur les paramètres positionnels du SQL). */
export interface RepartitionUpsert {
  cdRef: number
  countryCode: string
  nbOcc: number
  source: string
}

/**
 * SQL d'upsert idempotent. `table` = `vm('taxon_repartition')`. `derniere_maj`
 * = `now()` à chaque écriture. ON CONFLICT (cd_ref, country_code) → ré-exécuter le
 * script met à jour `nb_occ`/`source` sans détruire ni dupliquer (AC2). Paramètres
 * positionnels $1..$4.
 */
export function buildUpsertSql(table: string): string {
  return `INSERT INTO ${table} (cd_ref, country_code, nb_occ, source, derniere_maj)
  VALUES ($1, $2, $3, $4, now())
  ON CONFLICT (cd_ref, country_code) DO UPDATE SET
    nb_occ       = EXCLUDED.nb_occ,
    source       = EXCLUDED.source,
    derniere_maj = now()`
}

/** Aplati un `RepartitionUpsert` en tableau de paramètres positionnels $1..$4. */
export function upsertParams(u: RepartitionUpsert): unknown[] {
  return [u.cdRef, u.countryCode, u.nbOcc, u.source]
}

/**
 * URL GBIF `species/match` pour un nom scientifique (clé de requête). Le règne du
 * catalogue, quand il est connu, part en indice `kingdom=` (D-A6-9) : GBIF s'en sert pour
 * départager les homonymes inter-règnes. Ce n'est qu'un indice : le contrôle qui décide
 * est `gbifRegneIncoherent` sur la réponse.
 */
export function buildGbifMatchUrl(name: string, regne?: string | null): string {
  const base = `${GBIF_API_BASE}/species/match?name=${encodeURIComponent(name)}`
  const r = regne?.trim()
  return r ? `${base}&kingdom=${encodeURIComponent(r)}` : base
}

/**
 * URL GBIF `occurrence/search` facettée par pays pour un `usageKey`. `limit=0`
 * (aucune occurrence détaillée, on ne veut que les facettes), `facetLimit=300`
 * (largement au-dessus du nombre de pays ISO-2 ≈ 250).
 */
export function buildGbifOccurrenceUrl(usageKey: number): string {
  return `${GBIF_API_BASE}/occurrence/search?taxonKey=${usageKey}&limit=0&facet=country&facetLimit=300`
}
