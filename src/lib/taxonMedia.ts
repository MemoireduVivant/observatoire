// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Photos d'illustration des taxons (iNaturalist) — helpers **purs** (story 13-3).
 *
 * Aucune dépendance `pg`, `fetch`, ni `process.env` : ce module est importé à la
 * fois par
 *   - les routes de serving `/api/especes/[cd_ref]/media` (SQL SELECT espèce) et
 *     `/api/taxons/[rang]/[cd_ref]/media` (espèce représentative + SELECT) + le
 *     filtre licence par tenant,
 *   - le script d'ingestion `scripts/ingest_taxon_media.ts` (parsing des réponses
 *     iNat `taxa?q` + `taxa/{id}`, filtre licence à l'écriture, SQL delete+upsert),
 *   - les tests unitaires (fixtures iNat, sans appel réseau — AC6).
 *
 * Séparer la logique pure de l'I/O (réseau dans le script, `pool.query` dans les
 * routes) garde le tout testable hors réseau.
 *
 * ⚠️ LICENCE — filtre en deux temps :
 *   (1) à l'INGESTION : `classifyLicense` rejette `all-rights-reserved` / `null` /
 *       toute licence hors whitelist (D1) ; on stocke cc0 / cc-by / cc-by-sa (=
 *       commerciales, D2) + cc-by-nc / cc-by-nc-sa / cc-by-nc-nd (= NC).
 *   (2) au SERVING : `filterByTenant` masque les licences NC quand le flag tenant
 *       `photos_nc_allowed` est `false` (future instance payante). La même base
 *       seedée sert AuRA (NC visible) et une instance payante (NC masqué).
 *
 * Source iNaturalist : URL S3 `inaturalist-open-data` hotlinkée (PAS de
 * ré-hébergement, A.2). Chaque photo porte `license` + `attribution` + `author` +
 * `source_url` (page iNat) → attribution exposable par l'UI (13-5, exigence CC-BY*).
 */

import type { TaxonRangSupra } from './taxonRang'
import { catalogueRangCol } from './taxonRang'
import { GENERIC_PRODUCT_URL } from './productIdentity'

/** User-Agent explicite exigé par l'étiquette d'usage de l'API iNaturalist. */
export const INAT_USER_AGENT =
  `obs-mdv/0.1 (${GENERIC_PRODUCT_URL}; photos taxons) ingest-script`

/** Base de l'API iNaturalist v1. */
export const INAT_API_BASE = 'https://api.inaturalist.org/v1'

/** Valeur `source` stockée en base (provenance). */
export const SOURCE_INAT = 'inaturalist'

/** Nombre par défaut de `taxon_photos` retenus (en plus de la default_photo, D5). */
export const DEFAULT_MAX_TAXON_PHOTOS = 5

// ──────────────────────────── Licences (D1/D2) ─────────────────────────────

/**
 * Licences **commerciales** (D2) — exposées même quand le flag tenant masque le NC.
 * Valeurs `license_code` iNat normalisées en minuscules.
 */
export const LICENSES_COMMERCIAL: ReadonlySet<string> = new Set([
  'cc0',
  'cc-by',
  'cc-by-sa',
])

/**
 * Licences **non-commerciales** stockées (D1) — masquées quand le flag tenant
 * `photos_nc_allowed` est `false`. `cc-by-nc-nd` (no-derivatives) est stockée comme
 * NC : le hotlink de l'URL `original` sans transformation n'est pas un dérivé (D6).
 */
export const LICENSES_NC: ReadonlySet<string> = new Set([
  'cc-by-nc',
  'cc-by-nc-sa',
  'cc-by-nc-nd',
])

export type LicenseClass = 'commercial' | 'nc' | 'reject'

/**
 * Classe une licence iNat (D1/D2). `commercial` = stockée + toujours exposable ;
 * `nc` = stockée mais masquée si le tenant l'exige ; `reject` = NON stockée
 * (`all-rights-reserved`, `null`, ou toute licence hors whitelist — y compris
 * `cc-by-nd`, volontairement absente du set stocké D1 : non raisonnée pour ce MVP,
 * donc rejetée par défaut). Insensible à la casse, tolère `null`/`undefined`.
 */
export function classifyLicense(code: string | null | undefined): LicenseClass {
  if (typeof code !== 'string') return 'reject'
  const c = code.trim().toLowerCase()
  if (LICENSES_COMMERCIAL.has(c)) return 'commercial'
  if (LICENSES_NC.has(c)) return 'nc'
  return 'reject'
}

// ──────────────────────────── Serving (routes) ─────────────────────────────

/** Une photo exposée par les routes (sans `rang` : l'ordre est porté par le SQL). */
export interface MediaPhoto {
  url: string
  license: string | null
  attribution: string | null
  author: string | null
  source_url: string | null
}

/** Payload renvoyé par les routes de serving. `photos: []` = aucune photo (ou
 *  table/catalogue absent) → l'UI (carrousel 13-5) dégrade gracieusement. */
export interface MediaPayload {
  photos: MediaPhoto[]
}

/** Réponse « aucune photo » — partagée routes (absence + fallback 42P01). */
export const EMPTY_MEDIA: MediaPayload = { photos: [] }

/** Ligne brute renvoyée par `pg` (SELECT espèce, déjà triée `rang ASC`). */
export interface MediaRow {
  url: string
  license: string | null
  attribution: string | null
  author: string | null
  source_url: string | null
}

/**
 * SQL de serving **espèce** (route /api/especes/[cd_ref]/media). `cd_ref` ($1) est
 * un **paramètre positionnel** (valeur) — jamais interpolé. `table` est
 * `vm('taxon_media')` (constante serveur résolue par `DB_SCHEMA`). Trié `rang ASC`
 * (default_photo en tête, D5) ; `url ASC` départage à rang égal (déterministe). Le
 * filtre licence par tenant est appliqué APRÈS en JS (`filterByTenant`) — testable
 * dans la lib pure.
 */
export function buildMediaSelectSql(table: string): string {
  return `SELECT url, license, attribution, author, source_url
            FROM ${table}
           WHERE cd_ref = $1
           ORDER BY rang ASC, url ASC`
}

/**
 * SQL de résolution de l'**espèce représentative** d'un taxon supra (D4/D7) :
 * l'espèce la plus observée de la descendance. Filtre la VM catalogue (Epic 10-1)
 * sur sa colonne `cd_ref_{rang}` (périmètre partagé avec 13-2 via `catalogueRangCol`)
 * et prend `ORDER BY nb_obs DESC LIMIT 1`. `cd_ref` ($1) = cd_ref **entier** du
 * taxon supra (param de route `[id]`), jamais un nom. `cd_ref ASC` départage à
 * `nb_obs` égal (déterministe). La route enchaîne ensuite `buildMediaSelectSql`
 * sur le `cd_ref` renvoyé.
 */
export function buildRepresentativeSpeciesSql(
  catalogueTable: string,
  rang: TaxonRangSupra
): string {
  const col = catalogueRangCol(rang)
  return `SELECT cd_ref
            FROM ${catalogueTable}
           WHERE ${col} = $1
           ORDER BY nb_obs DESC, cd_ref ASC
           LIMIT 1`
}

/** Mappe les lignes DB en payload (l'ordre `rang ASC` est porté par le SQL). */
export function mapMediaRows(rows: MediaRow[]): MediaPayload {
  return {
    photos: rows.map((r) => ({
      url: r.url,
      license: r.license,
      attribution: r.attribution,
      author: r.author,
      source_url: r.source_url,
    })),
  }
}

/**
 * Filtre licence au **serving** selon le flag tenant (D2/D3). `ncAllowed = true`
 * (défaut AuRA) → toutes les photos stockées. `ncAllowed = false` (instance
 * payante) → seules les licences **commerciales** (cc0 / cc-by / cc-by-sa). Une
 * photo dont la licence n'est plus classable (donnée historique) est conservée
 * uniquement si commerciale.
 */
export function filterByTenant(photos: MediaPhoto[], ncAllowed: boolean): MediaPhoto[] {
  if (ncAllowed) return photos
  return photos.filter((p) => classifyLicense(p.license) === 'commercial')
}

// ──────────────────────────── Ingestion (script) ───────────────────────────

/** Photo iNat brute (sous-ensemble utilisé des endpoints `taxa`). */
export interface InatPhoto {
  id?: number
  license_code?: string | null
  attribution?: string | null
  /** Certaines réponses portent un nom d'auteur dédié. */
  attribution_name?: string | null
  /** URL `square` (toujours présente) — base de dérivation des autres tailles. */
  url?: string | null
  medium_url?: string | null
  large_url?: string | null
  original_url?: string | null
}

/** Réponse iNat `GET /v1/taxa/{id}` (sous-ensemble utilisé). */
export interface InatTaxonResponse {
  results?: Array<{
    id?: number
    default_photo?: InatPhoto | null
    taxon_photos?: Array<{ photo?: InatPhoto | null }> | null
  }>
}

/** Réponse iNat `GET /v1/taxa?q=&rank=species` (sous-ensemble utilisé). */
export interface InatSearchResponse {
  results?: Array<{ id?: number; name?: string; rank?: string }>
}

/** URL iNat `taxa?q=` (autocomplete, borné aux espèces) pour un nom scientifique. */
export function buildInatSearchUrl(name: string): string {
  return `${INAT_API_BASE}/taxa?q=${encodeURIComponent(name)}&rank=species`
}

/** URL iNat `taxa/{id}` (détail : default_photo + taxon_photos). */
export function buildInatTaxonUrl(taxonId: number): string {
  return `${INAT_API_BASE}/taxa/${taxonId}`
}

/** `id` iNat valide (entier strictement positif) ? */
function validInatId(id: unknown): id is number {
  return typeof id === 'number' && Number.isInteger(id) && id > 0
}

/**
 * Parse une réponse iNat `taxa?q=` et retourne le `taxon_id` retenu pour `nom`
 * (D8, ajusté au comportement réel mesuré en T8a).
 *
 * ⚠️ La clé de requête est le **nom scientifique propre** (`nom_valide`, sans
 * citation d'auteur) — `nom_complet` (« Bufo bufo (Linnaeus, 1758) ») renvoie 0
 * résultat sur l'autocomplete iNat (cf. boucle d'ingestion).
 *
 * Prédicat de match : l'endpoint `taxa?q=` est un autocomplete FUZZY dont le 1ᵉʳ
 * résultat n'est PAS toujours le match exact (ex. q=« Bufo bufo » → results[0]=
 * « Anaxyrus americanus », l'exact « Bufo bufo » en position 1). On retient donc le
 * **premier résultat dont le `name` est exactement égal à `nom`** (scientifique,
 * trim, sensible à la casse) — un nom binomial d'espèce est quasi-unique, ce match
 * est fiable. À défaut d'exact, on accepte un **résultat unique** (`length === 1`,
 * désambiguïsation triviale). Sinon (0 résultat, ou plusieurs sans exact) → `null`
 * → l'appelant saute le taxon et incrémente le compteur (couverture auditable).
 * `taxon_id` iNat est transient (jamais stocké) — la clé de stockage reste le
 * `cd_ref` d'entrée.
 */
export function parseInatMatch(
  json: InatSearchResponse | null | undefined,
  nom: string
): number | null {
  const results = json?.results ?? []
  if (results.length === 0) return null
  const wanted = nom.trim()
  // Match exact n'importe où dans la page (autocomplete fuzzy → ordre non fiable).
  const exact = results.find((r) => typeof r?.name === 'string' && r.name.trim() === wanted && validInatId(r.id))
  if (exact) return exact.id as number
  // À défaut d'exact, un résultat unique est une désambiguïsation triviale.
  if (results.length === 1 && validInatId(results[0].id)) return results[0].id as number
  return null
}

/**
 * Choisit la taille d'URL S3 à stocker (D6) : `medium` par défaut (compromis
 * poids/qualité carrousel), MAIS `original` pour les licences `*-nd` (no
 * derivatives — un redimensionnement serait un dérivé ; le hotlink de l'original
 * sans transformation n'en est pas un). Préfère une URL explicite fournie par iNat
 * (`medium_url` / `original_url`), sinon dérive de l'URL `square` en substituant le
 * jeton de taille. Retourne `null` si aucune URL exploitable.
 */
export function pickPhotoUrl(photo: InatPhoto, licenseCode: string | null | undefined): string | null {
  const wantOriginal = typeof licenseCode === 'string' && licenseCode.trim().toLowerCase().endsWith('-nd')
  const base = typeof photo.url === 'string' ? photo.url.trim() : ''
  if (wantOriginal) {
    if (photo.original_url) return photo.original_url
    const derived = deriveSizeUrl(base, 'original')
    if (derived) return derived
    return photo.medium_url ?? (base || null)
  }
  if (photo.medium_url) return photo.medium_url
  const derived = deriveSizeUrl(base, 'medium')
  if (derived) return derived
  return base || null
}

/**
 * Substitue le jeton de taille dans une URL de photo iNat S3
 * (`…/photos/123/square.jpg?…` → `…/photos/123/medium.jpg?…`). Retourne `null` si
 * l'URL ne contient pas de jeton de taille reconnu (on ne fabrique pas une URL
 * potentiellement invalide).
 */
function deriveSizeUrl(url: string, size: 'medium' | 'original' | 'large'): string | null {
  if (!url) return null
  const re = /\/(square|small|medium|large|original)\.(jpe?g|png|gif|webp)/i
  if (!re.test(url)) return null
  return url.replace(re, (_m, _token, ext) => `/${size}.${ext}`)
}

/**
 * Dérive l'auteur d'une photo : `attribution_name` si fourni, sinon extrait le nom
 * de la chaîne d'attribution iNat (« (c) John Doe, some rights reserved (CC-BY-NC) »
 * → « John Doe »), sinon `null`. Conservé séparément pour un crédit lisible en UI.
 */
export function extractAuthor(photo: InatPhoto): string | null {
  if (typeof photo.attribution_name === 'string' && photo.attribution_name.trim()) {
    return photo.attribution_name.trim()
  }
  const attr = typeof photo.attribution === 'string' ? photo.attribution : ''
  if (!attr) return null
  // « (c) NAME, … » ou « © NAME, … » → NAME (jusqu'à la première virgule).
  const m = attr.match(/(?:\(c\)|©|\(C\))\s*([^,]+?)\s*(?:,|$)/)
  if (m && m[1].trim()) return m[1].trim()
  return null
}

/** URL de la page iNat d'une photo (lien retour / attribution CC-BY*). */
export function buildPhotoSourceUrl(photo: InatPhoto): string | null {
  if (typeof photo.id !== 'number' || !Number.isInteger(photo.id) || photo.id <= 0) return null
  return `https://www.inaturalist.org/photos/${photo.id}`
}

/** Une ligne prête à upserter (alignée sur les paramètres positionnels du SQL). */
export interface MediaUpsert {
  cdRef: number
  url: string
  license: string
  attribution: string | null
  author: string | null
  source: string
  sourceUrl: string | null
  rang: number
}

/**
 * Parse une réponse iNat `taxa/{id}` en photos prêtes à stocker, pour un `cdRef`
 * d'entrée donné. Ordre/ rang (D5) : la `default_photo` reçoit `rang 0`, puis les
 * `taxon_photos` `rang 1..N` (dans l'ordre iNat, borné `maxTaxonPhotos`). Filtre
 * licence à l'ingestion (D1) : toute photo dont `classifyLicense === 'reject'`
 * (ARR / null / hors whitelist) est écartée. URL choisie selon D6 (medium / original
 * pour *-nd). Déduplication par URL finale (la PK est `(cd_ref, url)`) : la première
 * occurrence (rang le plus bas) gagne — évite que la default_photo, souvent
 * répétée dans `taxon_photos`, soit insérée deux fois.
 */
export function parseInatTaxon(
  json: InatTaxonResponse | null | undefined,
  cdRef: number,
  maxTaxonPhotos: number = DEFAULT_MAX_TAXON_PHOTOS
): MediaUpsert[] {
  const taxon = json?.results?.[0]
  if (!taxon) return []

  // Liste ordonnée (photo, rang) avant filtrage : default_photo puis taxon_photos.
  const sources: Array<{ photo: InatPhoto; rang: number }> = []
  if (taxon.default_photo) sources.push({ photo: taxon.default_photo, rang: 0 })
  const taxonPhotos = Array.isArray(taxon.taxon_photos) ? taxon.taxon_photos : []
  for (let i = 0; i < taxonPhotos.length && i < maxTaxonPhotos; i++) {
    const p = taxonPhotos[i]?.photo
    if (p) sources.push({ photo: p, rang: i + 1 })
  }

  const out: MediaUpsert[] = []
  const seen = new Set<string>()
  for (const { photo, rang } of sources) {
    const klass = classifyLicense(photo.license_code)
    if (klass === 'reject') continue
    const url = pickPhotoUrl(photo, photo.license_code)
    if (!url || seen.has(url)) continue
    seen.add(url)
    out.push({
      cdRef,
      url,
      license: photo.license_code!.trim().toLowerCase(),
      attribution: typeof photo.attribution === 'string' ? photo.attribution : null,
      author: extractAuthor(photo),
      source: SOURCE_INAT,
      sourceUrl: buildPhotoSourceUrl(photo),
      rang,
    })
  }
  return out
}

/**
 * SQL `DELETE` par taxon, exécuté AVANT le ré-insert à la ré-ingestion (D9) pour
 * ne pas accumuler d'URLs S3 mortes (un hotlink supprimé côté iNat → 404). `table`
 * = `vm('taxon_media')`. `cd_ref` ($1) en paramètre positionnel.
 */
export function buildDeleteSql(table: string): string {
  return `DELETE FROM ${table} WHERE cd_ref = $1`
}

/**
 * SQL d'upsert idempotent. `table` = `vm('taxon_media')`. `derniere_maj` = `now()`
 * à chaque écriture. ON CONFLICT (cd_ref, url) → ré-exécuter le script met à jour
 * sans dupliquer (AC2 ; filet en plus du DELETE D9). Paramètres positionnels $1..$8.
 */
export function buildUpsertSql(table: string): string {
  return `INSERT INTO ${table} (cd_ref, url, license, attribution, author, source, source_url, rang, derniere_maj)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
  ON CONFLICT (cd_ref, url) DO UPDATE SET
    license      = EXCLUDED.license,
    attribution  = EXCLUDED.attribution,
    author       = EXCLUDED.author,
    source       = EXCLUDED.source,
    source_url   = EXCLUDED.source_url,
    rang         = EXCLUDED.rang,
    derniere_maj = now()`
}

/** Aplati un `MediaUpsert` en tableau de paramètres positionnels $1..$8. */
export function upsertParams(u: MediaUpsert): unknown[] {
  return [u.cdRef, u.url, u.license, u.attribution, u.author, u.source, u.sourceUrl, u.rang]
}
