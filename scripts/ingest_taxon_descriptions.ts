// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ingestion du référentiel de descriptions de taxons (story prep-postepic10-11).
 *
 * Usage : npx tsx scripts/ingest_taxon_descriptions.ts                    (deux passes, catalogue complet)
 *         npx tsx scripts/ingest_taxon_descriptions.ts --species-only     (passe espèces seule)
 *         npx tsx scripts/ingest_taxon_descriptions.ts --supra-only       (passe supra seule)
 *         npx tsx scripts/ingest_taxon_descriptions.ts --species-only --limit 20 --regne Fungi
 *         npx tsx scripts/ingest_taxon_descriptions.ts --species-only --only-missing
 *
 * Flags de la passe ESPÈCES (story backlog-instances-gbif-6, D-A6-4 / D-A6-5) :
 *   --limit N       les N premières du catalogue, ordre `nb_obs` décroissant puis `cd_ref`
 *   --only-missing  seulement les cd_ref sans ligne `rang = 'espece'` (anti-jointure bornée
 *                   au rang : la clé de la table est `(cd_ref, rang)`)
 *   --regne <nom>   seulement ce règne (paramètre positionnel, aucun règne codé en dur)
 * La passe SUPRA ignore ces flags (elle ne relève pas de l'ordre `nb_obs`) ; `--limit` ou
 * `--regne` sans `--species-only` NE LANCE PAS la passe supra (validation bornée, revue A6).
 * ⚠️ Lire la ligne `[cible]` AVANT de laisser tourner : une variable exportée l'emporte sur
 * `.env.local` (qui pointe peut-être sur une autre base), en silence.
 *
 * Prérequis :
 *   - Variables DB_* (+ DB_SCHEMA) dans .env.local — accès DB sous VPN.
 *   - Table créée AU PRÉALABLE : psql -f scripts/create_web_taxon_descriptions.sql
 *   - Réseau sortant vers query.wikidata.org + fr.wikipedia.org.
 *
 * Deux passes (couverture mesurée par SPARQL sur une base réelle, 2026-06-07, go-ciblé) :
 *   1. Espèces : cd_ref du catalogue → Wikidata P3186 (TaxRef ID) → sitelink
 *      frwiki → intro complète Wikipédia (API Action prop=extracts&exintro&explaintext,
 *      story prep-postepic10-14) → upsert (rang='espece').
 *   2. Supra : noms scientifiques distincts (regne…famille) → Wikidata P225 →
 *      sitelink frwiki + P523 (date géo, supra-only) → cd_ref résolu À
 *      L'INGESTION via taxonomie.taxref → upsert (rang=<rang>).
 *
 * Idempotent : ON CONFLICT (cd_ref, rang) DO UPDATE (cf. buildUpsertSql). Les
 * taxons sans article FR ne sont PAS insérés (pas de ligne « vide » trompeuse).
 * Toute la logique pure (SPARQL, parsing, SQL) vit dans src/lib/taxonDescriptions.ts
 * (testée par fixtures) ; ce script n'orchestre que l'I/O réseau + DB.
 */
import { Pool } from 'pg'
import * as fs from 'fs'
import * as path from 'path'
import { TAXON_RANGS_SUPRA, RANG_ID, RANG_COL, type TaxonRangSupra } from '../src/lib/taxonRang'
import {
  WIKIDATA_USER_AGENT,
  WIKIDATA_SPARQL_ENDPOINT,
  SOURCE_WIKIPEDIA_FR,
  chunk,
  buildSparqlSpeciesQuery,
  buildSparqlSupraQuery,
  parseSparqlSpeciesBindings,
  parseSparqlSupraBindings,
  buildWikipediaExtractUrl,
  mapWikipediaExtract,
  buildUpsertSql,
  upsertParams,
  lookupGeoMa,
  delaiRepriseSparql,
  SPARQL_REPRISES_MAX,
  type WikipediaExtractResponse,
  type DescriptionUpsert,
} from '../src/lib/taxonDescriptions'
import {
  parseOnlyMissingFlag,
  parseLimitFlag,
  parseRegneFlag,
  buildCatalogVmSql,
  buildCatalogFallbackSql,
  ANTI_JOIN_RANG_ESPECE,
} from '../src/lib/ingestCatalog'
import {
  formatCibleIngestion,
  creerVentilation,
  noterVentilation,
  formatVentilation,
} from '../src/lib/ingestRapport'

// ─── Chargement manuel de .env.local (dotenv non présent — cf. generate_slugs) ─
const envPath = path.join(__dirname, '..', '.env.local')
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx === -1) continue
    const key = trimmed.slice(0, idx).trim()
    const value = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '')
    if (key && !(key in process.env)) process.env[key] = value
  }
}

// Schéma résolu APRÈS le chargement .env (évite le piège d'éval module de vm()).
const DB_SCHEMA = process.env.DB_SCHEMA ?? 'web'
const TABLE = `${DB_SCHEMA}.taxon_descriptions`

const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT ?? '5432', 10),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  max: 3,
})

// node-postgres : un client INACTIF du pool peut émettre 'error' sur un blip réseau
// (ETIMEDOUT/ECONNRESET) — sans handler, Node tue le process. Sur ce long run
// (~9 500 taxons, VPN), c'est exactement ce qui faisait crasher le seed avant la
// passe supra. On log et on laisse le pool recréer la connexion au prochain query.
pool.on('error', (err) => {
  console.warn('[pool] client inactif en erreur (ignoré, reconnexion auto):', err.message)
})

// Réglages de politesse réseau (étiquette Wikidata/Wikimedia).
const SPARQL_BATCH = 150 // taxons par requête SPARQL (tient le timeout 60 s)
const SLEEP_MS = 200 // pause entre appels réseau
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Timeout d'une requête WDQS (ms) : WDQS coupe lui-même à 60 s, on laisse une marge. */
const SPARQL_TIMEOUT_MS = 90_000

/**
 * POST SPARQL → JSON results. User-Agent explicite obligatoire (étiquette WDQS).
 * **POST** (et non GET) : un lot de 150 items génère une query qui, URL-encodée,
 * dépasse la limite d'URL de WDQS sur la passe supra (noms latins longs) → le GET
 * échouerait sur le lot familles. POST + body form-urlencoded est la méthode
 * recommandée pour les requêtes volumineuses.
 */
async function runSparql(query: string): Promise<unknown> {
  // Reprise bornée des erreurs transitoires (429/5xx/réseau) : sans elle, un seul 502 de
  // WDQS perdait un lot entier de 150 taxons (mesuré le 2026-09-24, story A6).
  // Revue A6 (2026-09-25) : le corps est lu DANS le try (`await res.json()`), sinon un 200
  // au corps tronqué échappait à la reprise ; et la requête a un timeout, sinon une socket
  // pendante ne levait jamais rien et la boucle n'était jamais atteinte.
  for (let tentative = 0; ; tentative++) {
    let status: number | null = null
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), SPARQL_TIMEOUT_MS)
    try {
      const res = await fetch(WIKIDATA_SPARQL_ENDPOINT, {
        method: 'POST',
        headers: {
          Accept: 'application/sparql-results+json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': WIKIDATA_USER_AGENT,
        },
        body: `query=${encodeURIComponent(query)}&format=json`,
        signal: ctrl.signal,
      })
      if (res.ok) return await res.json()
      status = res.status
      const delai = delaiRepriseSparql(status, res.headers.get('retry-after'), tentative)
      if (delai === null) throw new Error(`SPARQL ${res.status} ${res.statusText}`)
      console.warn(`[sparql] ${res.status}, reprise ${tentative + 1}/${SPARQL_REPRISES_MAX} dans ${delai / 1000} s`)
      await sleep(delai)
    } catch (err) {
      if (status !== null) throw err // erreur HTTP non reprenable, déjà décidée ci-dessus
      // Réseau, timeout ou corps illisible sur un 200 : traités comme transitoires.
      const delai = delaiRepriseSparql(null, null, tentative)
      if (delai === null) throw err
      console.warn(`[sparql] erreur réseau ou corps illisible (${(err as Error).message}), reprise ${tentative + 1}/${SPARQL_REPRISES_MAX} dans ${delai / 1000} s`)
      await sleep(delai)
    } finally {
      clearTimeout(timer)
    }
  }
}

/**
 * Récupère l'intro **complète** Wikipédia FR d'un titre d'article via l'API Action
 * `prop=extracts&exintro&explaintext` (null si absent/erreur). Story prep-postepic10-14 :
 * remplace `fetchSummary` (REST `page/summary`, lead court only).
 */
async function fetchExtract(title: string): Promise<WikipediaExtractResponse | null> {
  const res = await fetch(buildWikipediaExtractUrl(title), {
    headers: { 'User-Agent': WIKIDATA_USER_AGENT },
  })
  if (!res.ok) return null
  return (await res.json()) as WikipediaExtractResponse
}

/** Upsert d'une ligne description (idempotent). */
async function upsert(u: DescriptionUpsert): Promise<void> {
  await pool.query(buildUpsertSql(TABLE), upsertParams(u))
}

/** Garde : la table doit exister (DDL prérequis). */
async function assertTableExists(): Promise<void> {
  try {
    await pool.query(`SELECT 1 FROM ${TABLE} LIMIT 1`)
  } catch (err) {
    if ((err as { code?: string }).code === '42P01') {
      throw new Error(
        `Table ${TABLE} absente. Exécuter d'abord : psql -f scripts/create_web_taxon_descriptions.sql`
      )
    }
    throw err
  }
}

// ───────────────────────────── Passe espèces ────────────────────────────────

interface SpeceCatalogRow {
  cd_ref: number
  nom: string | null
  regne: string | null
  cd_ref_sp: number | null
}

interface SpeciesOptions {
  limit: number | null
  onlyMissing: boolean
  regne: string | null
}

/**
 * Liste des espèces à ingérer : catalogue VM, fallback observatoire_commune. Point de
 * passage UNIQUE `ingestCatalog.ts` (ordre `nb_obs`, anti-jointure, règne) — plus de
 * troisième requête de catalogue ici (A6, D-A6-4).
 */
async function loadSpeciesCatalog(o: SpeciesOptions): Promise<SpeceCatalogRow[]> {
  const sqlParams = {
    schema: DB_SCHEMA,
    targetTable: TABLE,
    nomExpr: 'nom_valide',
    nomExprAgg: 'MAX(nom_valide)',
    onlyMissing: o.onlyMissing,
    regne: o.regne,
    antiJoinExtra: ANTI_JOIN_RANG_ESPECE,
  }
  try {
    const q = buildCatalogVmSql(sqlParams)
    return (await pool.query<SpeceCatalogRow>(q.text, q.values)).rows
  } catch (err) {
    if ((err as { code?: string }).code !== '42P01') throw err
    // Instance sans la VM catalogue → fallback grain commun.
    const q = buildCatalogFallbackSql(sqlParams)
    return (await pool.query<SpeceCatalogRow>(q.text, q.values)).rows
  }
}

async function ingestSpecies(o: SpeciesOptions): Promise<{ scanned: number; written: number }> {
  const full = await loadSpeciesCatalog(o)
  const catalog = o.limit ? full.slice(0, o.limit) : full
  const rowByCdRef = new Map(catalog.map((r) => [r.cd_ref, r]))
  const cdRefs = catalog.map((r) => r.cd_ref)
  console.log(
    `[espèces] ${o.onlyMissing ? `delta only-missing : ${full.length} cd_ref sans description espèce` : `catalogue : ${full.length} cd_ref`}` +
      (o.regne ? ` — règne ${o.regne}` : '') +
      (o.limit ? ` — borné à ${cdRefs.length} (--limit ${o.limit})` : '') +
      ` — ${chunk(cdRefs, SPARQL_BATCH).length} lot(s)`
  )
  if (o.regne && full.length === 0) {
    console.warn(`⚠️  --regne ${o.regne} : 0 taxon. Règne absent de ce catalogue, ou faute de frappe/casse (la valeur est comparée telle quelle, ex. \`Fungi\`).`)
  }
  const ventilation = creerVentilation() // règne × espèces/non-espèces (A6, D-A6-3)
  for (const r of catalog) noterVentilation(ventilation, r, 'traites')

  let written = 0
  // Lots perdus après épuisement des reprises (revue A6) : sans ce compteur, leurs taxons
  // restaient « traités, non appariés » et un trou de RÉSEAU se lisait dans la ventilation
  // comme un manque de la SOURCE (« Fungi : 12/150 »).
  let lotsPerdus = 0
  let taxonsPerdus = 0
  for (const [i, batch] of chunk(cdRefs, SPARQL_BATCH).entries()) {
    let hits
    try {
      hits = parseSparqlSpeciesBindings((await runSparql(buildSparqlSpeciesQuery(batch))) as never)
    } catch (err) {
      lotsPerdus++
      taxonsPerdus += batch.length
      console.warn(`[espèces] lot ${i + 1} SPARQL échoué après reprises, ${batch.length} taxons NON traités :`, (err as Error).message)
      continue
    }
    for (const hit of hits) {
      if (!hit.frTitle) continue // pas d'article FR → non inséré (couverture partielle assumée)
      try {
        const extract = await fetchExtract(hit.frTitle)
        if (!extract) continue
        const { description, sourceUrl } = mapWikipediaExtract(extract, hit.articleUrl)
        if (!description) continue
        await upsert({
          cdRef: hit.cdRef,
          rang: 'espece',
          description,
          source: SOURCE_WIKIPEDIA_FR,
          sourceUrl,
          nomScientifique: rowByCdRef.get(hit.cdRef)?.nom ?? null,
          wikidataQid: hit.qid,
          dateGeoMa: null,
          dateGeoMaEnd: null,
          dateGeoLabel: null,
        })
        written++
        const row = rowByCdRef.get(hit.cdRef)
        if (row) noterVentilation(ventilation, row, 'apparies')
      } catch (err) {
        console.warn(`[espèces] cd_ref ${hit.cdRef} échoué :`, (err as Error).message)
      }
      await sleep(SLEEP_MS)
    }
    console.log(`[espèces] lot ${i + 1} traité — ${written} écrites cumulées`)
    await sleep(SLEEP_MS)
  }
  console.log('\n📊 Descriptions espèces écrites, par règne × nature (écrites/traitées) :')
  for (const l of formatVentilation(ventilation)) console.log(l)
  if (lotsPerdus > 0) {
    console.log(
      `   ⚠️  ${lotsPerdus} lot(s) perdu(s) sur panne WDQS, soit ${taxonsPerdus} taxons comptés « traités » sans avoir été interrogés : ` +
        'les taux ci-dessus sont MINORÉS par le réseau, pas par la source. Relancer avec --only-missing.'
    )
    process.exitCode = 1
  }
  return { scanned: cdRefs.length, written }
}

// ────────────────────────────── Passe supra ─────────────────────────────────

/** Noms scientifiques distincts d'un rang supra (chaîne vide exclue). */
async function loadSupraNames(rang: TaxonRangSupra): Promise<string[]> {
  const col = RANG_COL[rang]
  const res = await pool.query<{ nom: string }>(
    `SELECT DISTINCT NULLIF(${col}, '') AS nom
       FROM ${DB_SCHEMA}.observatoire_commune
      WHERE NULLIF(${col}, '') IS NOT NULL
      ORDER BY nom`
  )
  return res.rows.map((r) => r.nom)
}

/** Résout le cd_ref du taxon de référence d'un (nom, rang) — D3=A (à l'ingestion). */
async function resolveSupraCdRef(nom: string, rang: TaxonRangSupra): Promise<number | null> {
  const res = await pool.query<{ cd_ref: number }>(
    `SELECT MIN(cd_ref) AS cd_ref
       FROM taxonomie.taxref
      WHERE lb_nom = $1 AND cd_nom = cd_ref AND id_rang = $2`,
    [nom, RANG_ID[rang]]
  )
  return res.rows[0]?.cd_ref ?? null
}

async function ingestSupra(): Promise<{ scanned: number; written: number }> {
  let scanned = 0
  let written = 0
  // Couverture P523 par rang (story prep-postepic10-15, AC4/V4) : pour chaque rang on
  // compte les lignes écrites et, parmi elles, celles porteuses d'une date géo (P523).
  // Le ratio devient une métrique observable à CHAQUE refresh (détecte une dégradation
  // de la source AVANT l'utilisateur), multi-tenant inclus.
  const coverage = new Map<TaxonRangSupra, { written: number; withGeo: number }>()
  // Couverture du matching label→Ma (story prep-postepic10-16, AC4/V2) : un libellé P523
  // que `lookupGeoMa` ne résout PAS reste sans plage chiffrée (fallback label-seul). On
  // collecte les non-résolus distincts + un compteur résolus/total → métrique observable
  // à chaque seed (univers OUVERT, alias incrémental : un non-résolu = candidat alias).
  const unresolvedGeoLabels = new Set<string>()
  let geoLabelsTotal = 0
  let geoLabelsResolved = 0
  for (const rang of TAXON_RANGS_SUPRA) {
    const names = await loadSupraNames(rang)
    scanned += names.length
    console.log(`[${rang}] ${names.length} noms à scanner`)
    const cov = { written: 0, withGeo: 0 }
    coverage.set(rang, cov)
    for (const [i, batch] of chunk(names, SPARQL_BATCH).entries()) {
      let hits
      try {
        hits = parseSparqlSupraBindings((await runSparql(buildSparqlSupraQuery(batch))) as never)
      } catch (err) {
        console.warn(`[${rang}] lot ${i} SPARQL échoué, ignoré :`, (err as Error).message)
        continue
      }
      for (const hit of hits) {
        if (!hit.frTitle) continue
        try {
          const cdRef = await resolveSupraCdRef(hit.nomScientifique, rang)
          if (cdRef === null) continue // taxon supra non résolu en TaxRef → pas de ligne
          const extract = await fetchExtract(hit.frTitle)
          if (!extract) continue
          const { description, sourceUrl } = mapWikipediaExtract(extract, hit.articleUrl)
          if (!description) continue
          // Plage chiffrée (10-16) : le libellé P523 est résolu en bornes Ma via la
          // référence ICS. Non résolu → Ma null (fallback label-seul) + log (AC4).
          const geo = hit.dateGeoLabel ? lookupGeoMa(hit.dateGeoLabel) : null
          if (hit.dateGeoLabel) {
            geoLabelsTotal++
            if (geo) geoLabelsResolved++
            else unresolvedGeoLabels.add(hit.dateGeoLabel)
          }
          await upsert({
            cdRef,
            rang,
            description,
            source: SOURCE_WIKIPEDIA_FR,
            sourceUrl,
            nomScientifique: hit.nomScientifique,
            wikidataQid: hit.qid,
            dateGeoMa: geo?.maStart ?? null,
            dateGeoMaEnd: geo?.maEnd ?? null,
            dateGeoLabel: hit.dateGeoLabel,
          })
          written++
          cov.written++
          if (hit.dateGeoLabel) cov.withGeo++
        } catch (err) {
          console.warn(`[${rang}] ${hit.nomScientifique} échoué :`, (err as Error).message)
        }
        await sleep(SLEEP_MS)
      }
      await sleep(SLEEP_MS)
    }
    const pct = cov.written > 0 ? Math.round((cov.withGeo / cov.written) * 100) : 0
    console.log(
      `[${rang}] terminé — ${written} écrites cumulées (tous rangs) ; ` +
        `couverture P523 : ${cov.withGeo}/${cov.written} (${pct}%)`
    )
  }

  // Synthèse de couverture P523 par rang (V4) — le « trou » des ordres d'insectes
  // (Orthoptera/Hymenoptera/Odonata/Hemiptera sans P523) devient visible ici. Le seed
  // manuel (scripts/seed_taxon_geo_manuel.ts) le comble hors de cette passe Wikidata.
  console.log('\n📊 Couverture P523 par rang (date géologique) :')
  for (const rang of TAXON_RANGS_SUPRA) {
    const cov = coverage.get(rang)
    if (!cov || cov.written === 0) {
      console.log(`   ${rang.padEnd(8)} : 0/0`)
      continue
    }
    const pct = Math.round((cov.withGeo / cov.written) * 100)
    console.log(`   ${rang.padEnd(8)} : ${cov.withGeo}/${cov.written} (${pct}%)`)
  }

  // Couverture du matching label→Ma (story prep-postepic10-16, AC4). Un libellé P523 non
  // résolu par lookupGeoMa = candidat à ajouter à la couche alias (GEO_ALIASES).
  const geoPct = geoLabelsTotal > 0 ? Math.round((geoLabelsResolved / geoLabelsTotal) * 100) : 0
  console.log(
    `\n📊 Matching date géo → Ma (référence ICS) : ${geoLabelsResolved}/${geoLabelsTotal} (${geoPct}%)`
  )
  if (unresolvedGeoLabels.size > 0) {
    console.warn(
      `⚠️  ${unresolvedGeoLabels.size} libellé(s) géo NON résolu(s) par lookupGeoMa ` +
        `(fallback label-seul, aucune plage) — candidats alias :`
    )
    for (const label of [...unresolvedGeoLabels].sort()) console.warn(`      • « ${label} »`)
  }

  return { scanned, written }
}

// ────────────────────────────────── Main ────────────────────────────────────

async function main() {
  console.log(`Ingestion descriptions taxons → ${TABLE}`)
  console.log(formatCibleIngestion(process.env, DB_SCHEMA, TABLE))
  await assertTableExists()

  // Flags (idempotent ON CONFLICT — relançable, reprise après interruption réseau) :
  //   --supra-only   : ne traite que les rangs supra (saute la longue passe espèces)
  //   --species-only : ne traite que les espèces
  const supraOnly = process.argv.includes('--supra-only')
  const speciesOnly = process.argv.includes('--species-only')

  const speciesOptions: SpeciesOptions = {
    limit: parseLimitFlag(),
    onlyMissing: parseOnlyMissingFlag(),
    regne: parseRegneFlag(),
  }
  if (supraOnly && (speciesOptions.limit || speciesOptions.onlyMissing || speciesOptions.regne)) {
    console.warn('⚠️  --limit / --only-missing / --regne ne s’appliquent qu’à la passe espèces : ignorés sous --supra-only.')
  }
  // Revue A6 (2026-09-25) : `--limit` / `--regne` expriment une validation BORNÉE. Les deux
  // autres scripts s'arrêtent là ; ici, sans `--species-only`, la passe supra (la plus
  // lourde, non bornable) partait ensuite en entier, sans un mot. On ne la lance donc pas.
  const validationBornee = !supraOnly && !speciesOnly && (speciesOptions.limit !== null || speciesOptions.regne !== null)
  if (validationBornee) {
    console.warn('⚠️  --limit / --regne : validation bornée, passe SUPRA NON lancée (la lancer seule avec --supra-only).')
  }

  const species = supraOnly ? null : await ingestSpecies(speciesOptions)
  const supra = speciesOnly || validationBornee ? null : await ingestSupra()

  console.log('\n📊 Couverture obtenue (journaliser pour T6) :')
  if (species) console.log(`   espèces : ${species.written} / ${species.scanned} scannées`)
  if (supra) console.log(`   supra   : ${supra.written} / ${supra.scanned} scannés`)
}

main()
  .catch((err) => {
    console.error('Erreur fatale :', err)
    process.exitCode = 1
  })
  .finally(() => {
    pool.end()
  })
