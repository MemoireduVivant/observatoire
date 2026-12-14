// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Référentiel de descriptions de taxons — helpers **purs** (story prep-postepic10-11).
 *
 * Aucune dépendance `pg`, `fetch`, ni `process.env` : ce module est importé à la
 * fois par
 *   - la route de serving `/api/taxons/[rang]/[cd_ref]/description` (SQL SELECT +
 *     mapping de ligne),
 *   - le script d'ingestion `scripts/ingest_taxon_descriptions.ts` (construction
 *     des requêtes SPARQL, parsing des réponses Wikidata/Wikipédia, SQL d'upsert),
 *   - les tests unitaires (fixtures, sans appel réseau — AC6).
 *
 * Séparer la logique pure de l'I/O (réseau dans le script, `pool.query` dans la
 * route) garde le tout testable hors VPN : le seed réel (T6) est opéré
 * séparément ; ici on verrouille le contrat de données.
 *
 * Sources & licences :
 *   - espèces → Wikidata P3186 (TaxRef ID = cd_ref) → sitelink frwiki → intro
 *     **complète** Wikipédia via l'API Action `prop=extracts&exintro&explaintext`
 *     (story prep-postepic10-14 : remplace l'ancien endpoint REST `page/summary`
 *     qui ne renvoyait que le lead court — cause racine du 2e paragraphe absent).
 *   - supra   → Wikidata P225 (nom scientifique) → sitelink frwiki + P523 (date
 *     géologique, supra-only) ; le cd_ref est résolu À L'INGESTION (D3=A) côté
 *     script via `taxonomie.taxref`.
 *   Texte sous licence CC-BY-SA → `source` + `source_url` stockés pour attribution.
 */

import { GEO_TIMESCALE } from '../../scripts/data/geo_timescale'
import { GENERIC_PRODUCT_URL } from './productIdentity'

/** User-Agent explicite exigé par l'étiquette d'usage de l'API Wikidata/Wikimedia. */
export const WIKIDATA_USER_AGENT =
  `obs-mdv/0.1 (${GENERIC_PRODUCT_URL}; descriptions taxons) ingest-script`

/** Endpoint SPARQL Wikidata Query Service. */
export const WIKIDATA_SPARQL_ENDPOINT = 'https://query.wikidata.org/sparql'

/** Valeurs `source` stockées en base (provenance / attribution CC-BY-SA). */
export const SOURCE_WIKIPEDIA_FR = 'wikipedia_fr'

/**
 * Provenance des lignes de date géologique saisies **à la main** (story
 * prep-postepic10-15) : les ordres-stars sans P523 dans Wikidata (Orthoptera,
 * Hymenoptera…) dont la période vit dans la taxobox Wikipédia, pas dans Wikidata.
 */
export const SOURCE_MANUAL = 'manuel'

// ───────────────────────────── Serving (route) ─────────────────────────────

/**
 * Payload renvoyé par la route de serving. `description: null` = aucune ligne
 * (ou table absente) → l'UI (panneau Description, 10-12) dégrade gracieusement.
 */
export interface TaxonDescriptionPayload {
  description: string | null
  source?: string | null
  source_url?: string | null
  nom_scientifique?: string | null
  wikidata_qid?: string | null
  date_geo_ma?: number | null
  /** Borne RÉCENTE (fin de période), Ma — story prep-postepic10-16 (plage chiffrée). */
  date_geo_ma_end?: number | null
  date_geo_label?: string | null
}

/** Réponse « aucune description » — partagée route (absence + fallback 42P01). */
export const EMPTY_DESCRIPTION: TaxonDescriptionPayload = { description: null }

/** Ligne brute de la table `taxon_descriptions` (telle que renvoyée par `pg`). */
export interface TaxonDescriptionRow {
  description: string | null
  source: string | null
  source_url: string | null
  nom_scientifique: string | null
  wikidata_qid: string | null
  // `numeric` Postgres → node-postgres renvoie une string ; converti au mapping.
  date_geo_ma: string | number | null
  date_geo_ma_end: string | number | null
  date_geo_label: string | null
}

/**
 * SQL de serving lazy. `cd_ref` ($1) et `rang` ($2) sont des **paramètres
 * positionnels** (valeurs) — jamais interpolés. `table` est `vm('taxon_descriptions')`
 * (constante serveur résolue par `DB_SCHEMA`), donc sûr en template literal.
 */
export function buildDescriptionSelectSql(table: string): string {
  return `SELECT description, source, source_url, nom_scientifique, wikidata_qid, date_geo_ma, date_geo_ma_end, date_geo_label
            FROM ${table}
           WHERE cd_ref = $1 AND rang = $2
           LIMIT 1`
}

/**
 * Découpe une description en paragraphes pour le rendu (story prep-postepic10-14).
 * L'ingestion `prop=extracts&explaintext` sépare les paragraphes par un saut de
 * ligne `\n` SIMPLE ou multiple (story 18-27 : le corpus stocke majoritairement du
 * `\n` simple — 849 lignes ; le splitter doit donc couper sur tout run de `\n`).
 * Le rendu (panneau « À propos » + fiche) mappe chaque paragraphe en un `<p>`
 * distinct. Pure (testable) : split sur ≥1 retour à la ligne, `trim`, filtre les
 * vides. Texte mono-paragraphe → tableau à un élément ; `null`/vide → `[]`.
 */
export function splitDescriptionParagraphs(text: string | null | undefined): string[] {
  if (!text) return []
  return text
    .split(/\s*\n+\s*/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
}

/** Convertit une ligne DB en payload (numeric `date_geo_ma` → number | null). */
export function mapDescriptionRow(row: TaxonDescriptionRow): TaxonDescriptionPayload {
  return {
    description: row.description,
    source: row.source,
    source_url: row.source_url,
    nom_scientifique: row.nom_scientifique,
    wikidata_qid: row.wikidata_qid,
    date_geo_ma: row.date_geo_ma == null ? null : Number(row.date_geo_ma),
    date_geo_ma_end: row.date_geo_ma_end == null ? null : Number(row.date_geo_ma_end),
    date_geo_label: row.date_geo_label,
  }
}

/**
 * Formate la date géologique d'apparition pour l'UI (panneau « À propos » /especes +
 * fiche /espece·/taxon), story prep-postepic10-16 (V3/V5). Pure — partagée par les DEUX
 * surfaces (ferme l'asymétrie deferred de 10-15). Présentation seule, aucun React.
 *
 * - **Plage chiffrée** si `date_geo_ma` ET `date_geo_ma_end` sont peuplés (et la borne
 *   ancienne arrondie > 0) : « Apparu {article}{label} (-{début} à -{fin} millions
 *   d'années) ». Unité **en toutes lettres** (« millions d'années », pas « Ma » jargon) ;
 *   élision « à l' » devant voyelle. Borne récente nulle (présent) → « 0 » sans signe.
 *   La PLAGE est la réponse honnête (une période EST un intervalle, pas une date pile —
 *   « magie honnête »).
 * - Sinon (un seul Ma, ou aucun) → **fallback dégradé propre** : libellé seul « Apparu
 *   {article}{label} » (jamais de plage tronquée). Aucune donnée → `null`.
 */
export function formatGeoDate(
  payload: Pick<TaxonDescriptionPayload, 'date_geo_ma' | 'date_geo_ma_end' | 'date_geo_label'>
): string | null {
  const maStart = payload.date_geo_ma
  const maEnd = payload.date_geo_ma_end
  const label = payload.date_geo_label?.trim() || null
  const hasPlage =
    maStart != null &&
    Number.isFinite(maStart) &&
    maEnd != null &&
    Number.isFinite(maEnd) &&
    maStart > maEnd &&
    Math.round(maStart) > 0
  if (hasPlage) {
    const start = Math.round(maStart as number)
    const endRounded = Math.round(maEnd as number)
    const endStr = endRounded === 0 ? '0' : `-${endRounded}`
    return label
      ? `Apparu ${geoArticle(label)} (-${start} à ${endStr} millions d'années)`
      : `Apparu il y a ${start} à ${endRounded} millions d'années`
  }
  if (label) return `Apparu ${geoArticle(label)}`
  return null
}

/** « à l' » devant voyelle (Éocène, Oligocène…), « au » sinon (story 10-15, geoArticle). */
function geoArticle(label: string): string {
  return /^[aeiouyéèêëàâîïôùûü]/i.test(label) ? `à l'${label}` : `au ${label}`
}

// ──────────────────────────── Ingestion (script) ───────────────────────────

/** Découpe un tableau en lots de `size` (batch SPARQL pour tenir le timeout 60 s). */
export function chunk<T>(arr: readonly T[], size: number): T[][] {
  if (size <= 0) throw new Error('chunk: size doit être > 0')
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

/**
 * Échappe une chaîne pour un littéral SPARQL entre guillemets doubles.
 * Les noms scientifiques sont des données catalogue (déjà en base), mais on
 * échappe par robustesse (apostrophes, guillemets, antislashs).
 */
export function escapeSparqlString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')
}

/**
 * Requête SPARQL « passe espèces » : pour un lot de `cd_ref`, récupère l'item
 * Wikidata (via P3186 = TaxRef ID) et, si présent, le sitelink article frwiki.
 * `?taxrefid` est typé string (P3186 stocke l'ID en chaîne).
 */
export function buildSparqlSpeciesQuery(cdRefs: readonly number[]): string {
  const values = cdRefs.map((c) => `"${c}"`).join(' ')
  return `SELECT ?taxrefid ?item ?article WHERE {
  VALUES ?taxrefid { ${values} }
  ?item wdt:P3186 ?taxrefid .
  OPTIONAL {
    ?article schema:about ?item ;
             schema:isPartOf <https://fr.wikipedia.org/> .
  }
}`
}

/**
 * Requête SPARQL « passe supra » : pour un lot de noms scientifiques, récupère
 * l'item (via P225 = taxon name), le sitelink frwiki, et la date géologique de
 * début (P523, supra-only) avec son libellé français si disponible.
 */
export function buildSparqlSupraQuery(names: readonly string[]): string {
  const values = names.map((n) => `"${escapeSparqlString(n)}"`).join(' ')
  return `SELECT ?name ?item ?article ?geo ?geoLabel WHERE {
  VALUES ?name { ${values} }
  ?item wdt:P225 ?name .
  OPTIONAL {
    ?article schema:about ?item ;
             schema:isPartOf <https://fr.wikipedia.org/> .
  }
  OPTIONAL {
    ?item wdt:P523 ?geo .
    OPTIONAL { ?geo rdfs:label ?geoLabel . FILTER(LANG(?geoLabel) = "fr") }
  }
}`
}

/** `http://www.wikidata.org/entity/Q42` → `Q42` (null si non reconnu). */
export function qidFromEntityUri(uri: string | undefined | null): string | null {
  if (!uri) return null
  const m = uri.match(/\/(Q\d+)$/)
  return m ? m[1] : null
}

/**
 * Extrait le titre d'article depuis une URL de sitelink frwiki
 * (`https://fr.wikipedia.org/wiki/Panthera_leo` → `Panthera leo`). Le titre est
 * décodé (percent-encoding) et les underscores deviennent des espaces, prêt pour
 * l'API Action (`titles=`). Retourne null si l'URL n'est pas un article frwiki.
 */
export function titleFromSitelink(url: string | undefined | null): string | null {
  if (!url) return null
  const m = url.match(/\/wiki\/(.+)$/)
  if (!m) return null
  try {
    return decodeURIComponent(m[1]).replace(/_/g, ' ')
  } catch {
    return m[1].replace(/_/g, ' ')
  }
}

/**
 * URL de l'**API Action MediaWiki** frwiki pour l'intro **complète** d'un article
 * (story prep-postepic10-14, décision V1).
 *
 * `prop=extracts` (extension TextExtracts, stable) + `exintro=1` (tout le chapeau
 * avant le 1er titre H2) + `explaintext=1` (texte brut, `\n\n` entre paragraphes —
 * indispensable au rendu paragraphé). `pageprops` détecte les pages d'homonymie ;
 * `info&inprop=url` fournit l'URL canonique (`fullurl`) pour l'attribution ;
 * `redirects=1` suit les redirections (titre catalogue ≠ titre d'article).
 *
 * Remplace l'ancien `buildWikipediaSummaryUrl` (endpoint REST `page/summary`, lead
 * court only — cause racine du 2e paragraphe absent).
 */
export function buildWikipediaExtractUrl(title: string): string {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    redirects: '1',
    prop: 'extracts|pageprops|info',
    inprop: 'url',
    exintro: '1',
    explaintext: '1',
    titles: title,
  })
  return `https://fr.wikipedia.org/w/api.php?${params.toString()}`
}

/** Résultat d'une ligne SPARQL « passe espèces ». */
export interface SparqlSpeciesHit {
  cdRef: number
  qid: string | null
  /** Titre d'article frwiki (null si pas de sitelink FR → pas de description). */
  frTitle: string | null
  /** URL brute du sitelink (source_url candidate). */
  articleUrl: string | null
}

/** Résultat d'une ligne SPARQL « passe supra ». */
export interface SparqlSupraHit {
  nomScientifique: string
  qid: string | null
  frTitle: string | null
  articleUrl: string | null
  dateGeoLabel: string | null
}

interface SparqlBindingValue {
  type: string
  value: string
  'xml:lang'?: string
}

interface SparqlResponse {
  results?: { bindings?: Record<string, SparqlBindingValue>[] }
}

/**
 * Parse la réponse SPARQL « passe espèces ». Déduplique par cd_ref en préférant
 * la ligne porteuse d'un article frwiki (un item peut apparaître plusieurs fois
 * via OPTIONAL si plusieurs sitelinks — on ne garde que le frwiki).
 */
export function parseSparqlSpeciesBindings(json: SparqlResponse): SparqlSpeciesHit[] {
  const bindings = json.results?.bindings ?? []
  const byCdRef = new Map<number, SparqlSpeciesHit>()
  for (const b of bindings) {
    const cdRef = Number(b.taxrefid?.value)
    if (!Number.isInteger(cdRef) || cdRef <= 0) continue
    const articleUrl = b.article?.value ?? null
    const hit: SparqlSpeciesHit = {
      cdRef,
      qid: qidFromEntityUri(b.item?.value),
      frTitle: titleFromSitelink(articleUrl),
      articleUrl,
    }
    const prev = byCdRef.get(cdRef)
    // Conserver la ligne avec article si une variante sans article existe déjà.
    if (!prev || (!prev.frTitle && hit.frTitle)) byCdRef.set(cdRef, hit)
  }
  return [...byCdRef.values()]
}

/** Parse la réponse SPARQL « passe supra ». Déduplique par nom scientifique. */
export function parseSparqlSupraBindings(json: SparqlResponse): SparqlSupraHit[] {
  const bindings = json.results?.bindings ?? []
  const byName = new Map<string, SparqlSupraHit>()
  for (const b of bindings) {
    const nomScientifique = b.name?.value
    if (!nomScientifique) continue
    const articleUrl = b.article?.value ?? null
    const hit: SparqlSupraHit = {
      nomScientifique,
      qid: qidFromEntityUri(b.item?.value),
      frTitle: titleFromSitelink(articleUrl),
      articleUrl,
      dateGeoLabel: b.geoLabel?.value ?? null,
    }
    const prev = byName.get(nomScientifique)
    if (!prev || (!prev.frTitle && hit.frTitle) || (!prev.dateGeoLabel && hit.dateGeoLabel)) {
      byName.set(nomScientifique, { ...(prev ?? hit), ...hit, dateGeoLabel: hit.dateGeoLabel ?? prev?.dateGeoLabel ?? null })
    }
  }
  return [...byName.values()]
}

/** Une page de la réponse API Action `query.pages` (sous-ensemble utilisé). */
export interface WikipediaExtractPage {
  pageid?: number
  title?: string
  /** Intro brute (`explaintext`), `\n\n` entre paragraphes. */
  extract?: string
  /** URL canonique de l'article (`inprop=url`) — attribution CC-BY-SA. */
  fullurl?: string
  /** Propriétés de page : présence de la clé `disambiguation` = page d'homonymie. */
  pageprops?: Record<string, unknown>
  /** Clé présente (chaîne vide) si l'article n'existe pas. */
  missing?: string
}

/** Réponse de l'API Action MediaWiki `action=query&prop=extracts` (sous-ensemble). */
export interface WikipediaExtractResponse {
  query?: { pages?: Record<string, WikipediaExtractPage> }
}

/**
 * Mappe une réponse API Action `prop=extracts` Wikipédia en (description, source_url).
 * Story prep-postepic10-14 (V1) — remplace `mapWikipediaSummary`.
 *
 * - intro **complète** : `page.extract` brut, `\n\n` préservés (le rendu paragraphe
 *   via `splitDescriptionParagraphs`) ; on `trim` seulement les bords (D3).
 * - page absente (`missing`), d'homonymie (`pageprops.disambiguation`) ou extrait
 *   vide → description null (contrat 10-11 inchangé : pas de ligne trompeuse).
 * - source_url = `fullurl` canonique (fallback : URL d'article sitelink fournie).
 */
export function mapWikipediaExtract(
  json: WikipediaExtractResponse,
  fallbackUrl: string | null
): { description: string | null; sourceUrl: string | null } {
  const pages = json.query?.pages
  if (!pages) return { description: null, sourceUrl: null }
  // L'API renvoie un objet indexé par pageid (ou « -1 » si manquante) — on prend
  // la première page (un seul titre interrogé par appel).
  const page = Object.values(pages)[0] as WikipediaExtractPage | undefined
  if (!page || page.missing !== undefined) return { description: null, sourceUrl: null }
  if (page.pageprops && 'disambiguation' in page.pageprops) {
    return { description: null, sourceUrl: null }
  }
  const extract = page.extract?.trim()
  if (!extract) return { description: null, sourceUrl: null }
  const sourceUrl = page.fullurl ?? fallbackUrl
  return { description: extract, sourceUrl: sourceUrl ?? null }
}

/** Une ligne prête à upserter (alignée sur les paramètres positionnels du SQL). */
export interface DescriptionUpsert {
  cdRef: number
  rang: string
  description: string
  source: string
  sourceUrl: string | null
  nomScientifique: string | null
  wikidataQid: string | null
  dateGeoMa: number | null
  /** Borne récente (fin), Ma — story prep-postepic10-16. */
  dateGeoMaEnd: number | null
  dateGeoLabel: string | null
}

/**
 * SQL d'upsert idempotent. `table` = `vm('taxon_descriptions')`. `derniere_maj`
 * = `now()` à chaque écriture. ON CONFLICT (cd_ref, rang) → ré-exécuter le script
 * met à jour sans détruire (AC2). Paramètres positionnels $1..$9.
 *
 * Protection re-seed (story prep-postepic10-15, D3 ; étendue à `date_geo_ma_end` en
 * 10-16, V6) : `date_geo_ma`/`date_geo_ma_end`/`date_geo_label` sont mis à jour via
 * `COALESCE(EXCLUDED.x, ${table}.x)` → un re-seed Wikidata qui ne trouve **pas** de P523
 * (valeur null) ne **null-écrase pas** un libellé/Ma saisis manuellement (seed manuel des
 * ordres-stars sans P523). Une nouvelle valeur non-null gagne toujours ; seul le null
 * laisse l'existant en place. Paramètres positionnels $1..$10.
 */
export function buildUpsertSql(table: string): string {
  return `INSERT INTO ${table}
    (cd_ref, rang, description, source, source_url, nom_scientifique, wikidata_qid, date_geo_ma, date_geo_ma_end, date_geo_label, derniere_maj)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
  ON CONFLICT (cd_ref, rang) DO UPDATE SET
    description      = EXCLUDED.description,
    source           = EXCLUDED.source,
    source_url       = EXCLUDED.source_url,
    nom_scientifique = EXCLUDED.nom_scientifique,
    wikidata_qid     = EXCLUDED.wikidata_qid,
    date_geo_ma      = COALESCE(EXCLUDED.date_geo_ma, ${table}.date_geo_ma),
    date_geo_ma_end  = COALESCE(EXCLUDED.date_geo_ma_end, ${table}.date_geo_ma_end),
    date_geo_label   = COALESCE(EXCLUDED.date_geo_label, ${table}.date_geo_label),
    derniere_maj     = now()`
}

/** Aplati un `DescriptionUpsert` en tableau de paramètres positionnels $1..$10. */
export function upsertParams(u: DescriptionUpsert): unknown[] {
  return [
    u.cdRef,
    u.rang,
    u.description,
    u.source,
    u.sourceUrl,
    u.nomScientifique,
    u.wikidataQid,
    u.dateGeoMa,
    u.dateGeoMaEnd,
    u.dateGeoLabel,
  ]
}

// ──────────── Référence ICS — résolution libellé → bornes Ma (10-16) ────────────

/** Intervalle temporel résolu : bornes ancienne (début) et récente (fin), en Ma. */
export interface GeoMaRange {
  /** Borne ancienne (début) en millions d'années. */
  maStart: number
  /** Borne récente (fin) en millions d'années. */
  maEnd: number
}

/**
 * Normalise un libellé géologique pour la résolution (story prep-postepic10-16) :
 * décompose les accents (NFD) + retire les diacritiques + minuscules + trim + espaces
 * internes compactés. « Crétacé Supérieur », « cretace  superieur » → même clé. Pure.
 */
export function normalizeGeoLabel(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
}

/** Index normalisé de la charte ICS (libellé canonique normalisé → bornes). */
const GEO_INDEX: ReadonlyMap<string, GeoMaRange> = new Map(
  GEO_TIMESCALE.map((u) => [normalizeGeoLabel(u.name), { maStart: u.maStart, maEnd: u.maEnd }])
)

/**
 * Couche ALIAS (univers OUVERT, incrémentale — story prep-postepic10-16, V2). Mappe un
 * libellé libre (Wikidata P523 / taxobox, normalisé) qui n'est PAS le nom canonique ICS
 * vers, soit le nom canonique d'une unité de la référence (string), soit des bornes
 * explicites (cas sans unité ICS unique). Amorcée par le SELECT DISTINCT d'une base réelle
 * (2026-06-08) ; les libellés non résolus sont LOGGÉS au seed (AC4) puis ajoutés ici au
 * fil de l'eau (multi-tenant : AuRA fera surgir d'autres formes).
 *
 * Les 5 formes qualifiées « X supérieur/inférieur/moyen » dont la série ICS porte ce nom
 * (Crétacé supérieur/inférieur, Jurassique supérieur, Trias moyen/supérieur) se résolvent
 * DIRECTEMENT par la référence — aucun alias requis. Restent ici :
 *   - « Carbonifère supérieur » ⇔ « Pennsylvanien » : le Carbonifère supérieur n'est PAS
 *     une unité ICS (la série supérieure du Carbonifère s'appelle Pennsylvanien). Cas réel
 *     mesuré en base (3 lignes manuel + 1 ligne wikipedia_fr « Pennsylvanien » désignent
 *     le même intervalle ~323,2→298,9 Ma) → l'alias les unifie (sinon deux taxons « même
 *     époque » afficheraient deux libellés ET deux plages).
 *   - « Éocène moyen » : pas de série « Éocène moyen » dans la charte standard (l'Éocène
 *     est subdivisé directement en étages) → bornes explicites Lutétien base (47,8) →
 *     Bartonien sommet (37,71).
 */
const GEO_ALIASES: ReadonlyMap<string, string | GeoMaRange> = new Map<string, string | GeoMaRange>([
  ['carbonifere superieur', 'Pennsylvanien'],
  ['eocene moyen', { maStart: 47.8, maEnd: 37.71 }],
])

/**
 * Résout un libellé de date géologique en bornes `{ maStart, maEnd }` (Ma), ou `null`.
 * Pure et testable hors VPN (AC2/AC6). Pipeline : normalise → table d'alias (synonyme →
 * unité canonique OU bornes explicites) → index de la référence ICS. Un libellé non
 * résolu retourne `null` (jamais de chiffre fabriqué) → le seed laisse les Ma à null
 * (fallback label-seul) et logue le non-résolu (AC4).
 */
export function lookupGeoMa(label: string | null | undefined): GeoMaRange | null {
  if (!label) return null
  const key = normalizeGeoLabel(label)
  if (!key) return null
  const alias = GEO_ALIASES.get(key)
  if (alias !== undefined) {
    if (typeof alias === 'string') return GEO_INDEX.get(normalizeGeoLabel(alias)) ?? null
    return alias
  }
  return GEO_INDEX.get(key) ?? null
}

// ───────────────────── Seed manuel date géologique (10-15) ──────────────────

/**
 * Vocabulaire géologique reconnu (story prep-postepic10-15) — éons/ères/périodes/
 * époques/sous-systèmes + quelques étages renvoyés par P523 (mesurés en session :
 * Pennsylvanien, Lopingien, Yprésien…). Sert de **whitelist de validation stricte**
 * du seed manuel : on n'affiche JAMAIS une chaîne brute non contrôlée.
 */
const GEO_PERIOD_TERMS: ReadonlySet<string> = new Set([
  // Périodes / systèmes
  'Précambrien', 'Cambrien', 'Ordovicien', 'Silurien', 'Dévonien', 'Carbonifère',
  'Permien', 'Trias', 'Jurassique', 'Crétacé', 'Paléogène', 'Néogène', 'Quaternaire',
  // Sous-systèmes du Carbonifère
  'Mississippien', 'Pennsylvanien',
  // Époques du Cénozoïque
  'Paléocène', 'Éocène', 'Oligocène', 'Miocène', 'Pliocène', 'Pléistocène', 'Holocène',
  // Étages / séries couramment renvoyés par P523 (échantillon session 10-15)
  'Lopingien', 'Yprésien',
])

/** Qualificateurs de sous-division autorisés après un terme géologique. */
const GEO_QUALIFIERS = new Set(['supérieur', 'inférieur', 'moyen'])

/**
 * Valide un libellé de date géologique destiné au seed manuel (story
 * prep-postepic10-15, AC2 ; **union douce** D2 de 10-16). Reconnu si :
 *   (a) `lookupGeoMa(label) !== null` — la référence ICS complète + alias est désormais
 *       la source RICHE (capte Aptien/Albien/Maastrichtien… absents de GEO_PERIOD_TERMS,
 *       finding 10-15) ; OU
 *   (b) présence dans `GEO_PERIOD_TERMS` (+ qualificateur optionnel) — conservé en
 *       TRANSITION pour les termes informels hors charte ICS formelle (« Précambrien »,
 *       super-éon non ratifié par l'ICS, donc absent de la référence).
 * Tout le reste est rejeté → jamais de chaîne brute non contrôlée écrite ni affichée.
 * À terme la référence ICS devient la source unique et GEO_PERIOD_TERMS sera retiré.
 * Exemples valides : « Carbonifère supérieur », « Trias », « Éocène », « Maastrichtien »,
 * « Précambrien ». Rejetés : « », « pizza », « Trias récent ».
 */
export function isValidGeoLabel(label: string | null | undefined): boolean {
  if (!label) return false
  const trimmed = label.trim()
  if (!trimmed) return false
  if (lookupGeoMa(trimmed) !== null) return true
  const parts = trimmed.split(/\s+/)
  if (parts.length === 1) return GEO_PERIOD_TERMS.has(parts[0])
  if (parts.length === 2) return GEO_PERIOD_TERMS.has(parts[0]) && GEO_QUALIFIERS.has(parts[1])
  return false
}

/**
 * Une ligne de seed manuel de date géologique. Depuis 10-16, porte aussi les bornes Ma
 * (résolues par `lookupGeoMa(dateGeoLabel)` côté script ; `null` si non résolu → fallback
 * label-seul). `dateGeoMa` = borne ancienne (début), `dateGeoMaEnd` = borne récente (fin).
 */
export interface GeoLabelUpsert {
  cdRef: number
  rang: string
  dateGeoLabel: string
  source: string
  dateGeoMa: number | null
  dateGeoMaEnd: number | null
}

/**
 * SQL d'upsert **ciblé date géologique** (story prep-postepic10-15, D1=A ; étendu 10-16).
 * Réutilise la table `taxon_descriptions` (`table` = `vm('taxon_descriptions')`) — pas de
 * table dédiée. ON CONFLICT (cd_ref, rang) ne met à jour QUE les champs géo (`date_geo_label`
 * + `date_geo_ma` + `date_geo_ma_end` + `source` + `derniere_maj`) : il **ne touche PAS**
 * `description`/`source_url`/etc. → un ordre déjà porteur d'une intro Wikipédia (passe supra)
 * reçoit sa date géo sans perdre son texte ni son attribution (`source_url` intact →
 * l'UI affiche toujours « Source : Wikipédia »).
 *
 * Les Ma (10-16) sont écrits via `COALESCE(EXCLUDED.x, ${table}.x)` : si `lookupGeoMa` ne
 * résout pas le libellé (null), on ne null-écrase pas un Ma déjà calculé. Le libellé,
 * lui, reste autoritatif (EXCLUDED direct — le seed manuel est la source de vérité du
 * libellé pour ces ordres). Idempotent, multi-tenant-safe. Paramètres positionnels $1..$6.
 */
export function buildGeoUpsertSql(table: string): string {
  return `INSERT INTO ${table}
    (cd_ref, rang, date_geo_label, source, date_geo_ma, date_geo_ma_end, derniere_maj)
  VALUES ($1, $2, $3, $4, $5, $6, now())
  ON CONFLICT (cd_ref, rang) DO UPDATE SET
    date_geo_label  = EXCLUDED.date_geo_label,
    source          = EXCLUDED.source,
    date_geo_ma     = COALESCE(EXCLUDED.date_geo_ma, ${table}.date_geo_ma),
    date_geo_ma_end = COALESCE(EXCLUDED.date_geo_ma_end, ${table}.date_geo_ma_end),
    derniere_maj    = now()`
}

/** Aplati un `GeoLabelUpsert` en paramètres positionnels $1..$6. */
export function geoUpsertParams(u: GeoLabelUpsert): unknown[] {
  return [u.cdRef, u.rang, u.dateGeoLabel, u.source, u.dateGeoMa, u.dateGeoMaEnd]
}

// ──────────────── Reprise des erreurs transitoires WDQS (story A6) ────────────────

/**
 * Nombre de reprises d'une requête SPARQL après une erreur transitoire. Mesuré le
 * 2026-09-24 en validation PNR (story backlog-instances-gbif-6) : un 502 puis un 429 de
 * WDQS ont chacun fait perdre un lot ENTIER (150 taxons), sortie 0, sans autre trace
 * qu'une ligne d'avertissement. Sur un seed de ~70 lots, c'est la certitude de trous.
 */
export const SPARQL_REPRISES_MAX = 4

/**
 * Plafond d'un `Retry-After` honoré (ms). Revue A6 (2026-09-25) : sans lui, un
 * `Retry-After: 3600` endormait le script une heure par tentative, sans autre message
 * qu'un délai, et le seed paraissait figé.
 */
export const SPARQL_RETRY_AFTER_MAX_MS = 120_000

/**
 * Délai avant reprise (ms), ou `null` pour abandonner. `status` null = erreur réseau.
 * Repris : 429, 5xx, réseau. Jamais repris : les autres 4xx (requête fautive, la répéter
 * ne change rien). `Retry-After` honoré sur 429 ET 503 (les deux statuts où la RFC 9110
 * le prévoit), en secondes ou en date HTTP, borné par `SPARQL_RETRY_AFTER_MAX_MS`. Sinon
 * backoff exponentiel (5 s, 10 s, 20 s, 40 s), borné par `SPARQL_REPRISES_MAX`.
 * `maintenant` est injectable pour les tests (date HTTP).
 */
export function delaiRepriseSparql(
  status: number | null,
  retryAfter: string | null,
  tentative: number,
  maintenant: number = Date.now()
): number | null {
  if (tentative >= SPARQL_REPRISES_MAX) return null
  const transitoire = status === null || status === 429 || status >= 500
  if (!transitoire) return null
  if ((status === 429 || status === 503) && retryAfter) {
    const brut = retryAfter.trim()
    let ms: number | null = null
    if (/^\d+$/.test(brut)) ms = Number(brut) * 1000
    else {
      const date = Date.parse(brut)
      if (Number.isFinite(date)) ms = date - maintenant
    }
    if (ms !== null && ms > 0) return Math.min(ms, SPARQL_RETRY_AFTER_MAX_MS)
  }
  return 5000 * 2 ** tentative
}
