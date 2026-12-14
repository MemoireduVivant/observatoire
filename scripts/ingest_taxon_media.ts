// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ingestion des photos de taxons depuis iNaturalist (story 13-3).
 *
 * Usage : npx tsx scripts/ingest_taxon_media.ts                  (catalogue complet — défaut ; alias --refresh)
 *         npx tsx scripts/ingest_taxon_media.ts --only-missing    (delta : seulement les cd_ref ABSENTS de la table — re-run rapide après ajout d'espèces)
 *         npx tsx scripts/ingest_taxon_media.ts --limit 20        (seed de validation, garde-fou ; composable : --only-missing --limit 20)
 *         npx tsx scripts/ingest_taxon_media.ts --regne Fungi --limit 20  (validation bornée à un règne, cf. A6)
 *
 * Ordre (A6, D-A6-2) : `nb_obs` décroissant puis `cd_ref` — `--limit 20` prend les 20 plus
 * observées, et une interruption laisse seedé ce qui se voit le plus.
 * ⚠️ Lire la ligne `[cible]` AVANT de laisser tourner : une variable exportée l'emporte sur
 * `.env.local` (qui pointe peut-être sur une autre base), en silence.
 *
 * Modes (story 18-25) :
 *   - full (défaut, alias --refresh) : itère sur le catalogue COMPLET (rafraîchit aussi
 *     les espèces déjà seedées — utile pour les photos périmées / licences révisées).
 *   - --only-missing : borne le catalogue aux cd_ref absents de ${DB_SCHEMA}.taxon_media
 *     (anti-join WHERE NOT EXISTS). Réconciliation : catalogue = cible, table = état courant,
 *     delta = ce qui manque. Ne change QUE le périmètre LU — le DELETE+upsert est inchangé.
 *
 * Prérequis :
 *   - Variables DB_* (+ DB_SCHEMA) dans .env.local — accès DB selon l'instance.
 *   - Table créée AU PRÉALABLE : psql -f scripts/create_web_taxon_media.sql
 *   - Réseau sortant vers api.inaturalist.org.
 *
 * Boucle (D7/D8) : la clé d'entrée est le `cd_ref` du catalogue {cd_ref, nom}
 * (patron `loadSpeciesCatalog`). Pour chaque cd_ref :
 *   1. GET taxa?q=<nom>&rank=species → match unique espèce (results.length===1 OU
 *      results[0].name===nom) → taxon_id (transient), sinon (0/ambigu) **skip** +
 *      compteur (couverture auditable). `cd_ref` ne vient JAMAIS d'iNat.
 *   2. GET taxa/{id} → default_photo (rang 0) + taxon_photos (rang 1..N borné). Pour
 *      chaque photo : filtre licence à l'ingestion (D1, rejet ARR/null/hors
 *      whitelist), URL medium (original si *-nd, D6), licence/attribution/auteur/
 *      source_url.
 *   3. DELETE WHERE cd_ref=$1 (D9, re-seed propre sans URLs S3 mortes) puis upsert.
 *
 * Idempotent : DELETE+reinsert par taxon + ON CONFLICT (cd_ref, url) DO UPDATE. Un
 * taxon qui timeout/erreur est sauté, le run continue sans crash (exit 0). Toute la
 * logique pure (parsing iNat, filtre licence, SQL) vit dans src/lib/taxonMedia.ts
 * (testée par fixtures) ; ce script n'orchestre que l'I/O réseau + DB.
 */
import { Pool } from 'pg'
import * as fs from 'fs'
import * as path from 'path'
import {
  INAT_USER_AGENT,
  parseInatMatch,
  parseInatTaxon,
  buildInatSearchUrl,
  buildInatTaxonUrl,
  buildDeleteSql,
  buildUpsertSql,
  upsertParams,
  type InatSearchResponse,
  type InatTaxonResponse,
  type MediaUpsert,
} from '../src/lib/taxonMedia'
import {
  parseOnlyMissingFlag,
  parseLimitFlag,
  parseRegneFlag,
  buildCatalogVmSql,
  buildCatalogFallbackSql,
} from '../src/lib/ingestCatalog'
import {
  formatCibleIngestion,
  creerVentilation,
  noterVentilation,
  formatVentilation,
} from '../src/lib/ingestRapport'

// ─── Chargement manuel de .env.local (dotenv non présent — cf. ingest_taxon_repartition) ─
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
const TABLE = `${DB_SCHEMA}.taxon_media`

const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT ?? '5432', 10),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  max: 3,
})

// node-postgres : un client INACTIF du pool peut émettre 'error' sur un blip réseau
// (ETIMEDOUT/ECONNRESET) — sans handler, Node tue le process sur un run long.
pool.on('error', (err) => {
  console.warn('[pool] client inactif en erreur (ignoré, reconnexion auto):', err.message)
})

// ─── Réglages de politesse réseau (étiquette iNaturalist) ────────────────────
const THROTTLE_MS = 500 // iNat recommande ≤ 1 req/s ; on reste large
const REQUEST_TIMEOUT_MS = 15000
const MAX_RETRIES = 2
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * GET JSON avec timeout (AbortController), retry borné et backoff. Renvoie `null`
 * sur échec définitif — l'appelant saute alors le taxon et POURSUIT (jamais de
 * crash). Un 429 (rate limit) déclenche un backoff plus long. Patron 13-2.
 */
async function fetchJson(url: string): Promise<unknown | null> {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS)
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': INAT_USER_AGENT, Accept: 'application/json' },
        signal: ctrl.signal,
      })
      clearTimeout(timer)
      if (res.status === 429) {
        await sleep(THROTTLE_MS * (attempt + 1) * 5) // backoff long sur rate limit
        continue
      }
      if (!res.ok) {
        if (res.status >= 500 && attempt < MAX_RETRIES) {
          await sleep(THROTTLE_MS * (attempt + 1))
          continue
        }
        return null
      }
      return await res.json()
    } catch {
      clearTimeout(timer)
      if (attempt < MAX_RETRIES) {
        await sleep(THROTTLE_MS * (attempt + 1))
        continue
      }
      return null // timeout / réseau → null, on saute le taxon
    }
  }
  return null
}

/** Garde : la table doit exister (DDL prérequis). */
async function assertTableExists(): Promise<void> {
  try {
    await pool.query(`SELECT 1 FROM ${TABLE} LIMIT 1`)
  } catch (err) {
    if ((err as { code?: string }).code === '42P01') {
      throw new Error(
        `Table ${TABLE} absente. Exécuter d'abord : psql -f scripts/create_web_taxon_media.sql`
      )
    }
    throw err
  }
}

interface CatalogRow {
  cd_ref: number
  nom: string | null
  regne: string | null
  cd_ref_sp: number | null
}

/**
 * Liste des taxons à ingérer (catalogue VM, fallback observatoire_commune agrégé).
 * `nom` = **`nom_valide`** (binôme scientifique PROPRE) — clé de requête `taxa?q=`,
 * ajustée à T8a : `nom_complet` (« Genus species (Auteur, année) ») renvoie 0
 * résultat sur l'autocomplete iNat, contrairement à GBIF `species/match` (13-2).
 * Fallback `nom_complet` si `nom_valide` vide. Patron `loadSpeciesCatalog`.
 */
async function loadCatalog(onlyMissing: boolean, regne: string | null): Promise<CatalogRow[]> {
  // nom_valide d'abord (binôme propre, clé taxa?q= iNat — ≠ nom_complet-first GBIF, 13-2).
  // En mode onlyMissing, l'anti-join borne le périmètre aux cd_ref absents de la table
  // (delta) — dans LES DEUX branches (sinon une instance sans la VM ignorerait le mode).
  const sqlParams = {
    schema: DB_SCHEMA,
    targetTable: TABLE,
    nomExpr: "COALESCE(NULLIF(nom_valide, ''), nom_complet)",
    nomExprAgg: "COALESCE(NULLIF(MAX(nom_valide), ''), MAX(nom_complet))",
    onlyMissing,
    regne,
  }
  try {
    const q = buildCatalogVmSql(sqlParams)
    const res = await pool.query<CatalogRow>(q.text, q.values)
    return res.rows
  } catch (err) {
    if ((err as { code?: string }).code !== '42P01') throw err
    // Instance sans la VM catalogue → fallback grain commun.
    const q = buildCatalogFallbackSql(sqlParams)
    const res = await pool.query<CatalogRow>(q.text, q.values)
    return res.rows
  }
}

/** DELETE + upsert des photos d'un cd_ref (D9 : re-seed propre, idempotent). */
async function writePhotos(cdRef: number, photos: MediaUpsert[]): Promise<void> {
  await pool.query(buildDeleteSql(TABLE), [cdRef])
  const sql = buildUpsertSql(TABLE)
  for (const p of photos) {
    await pool.query(sql, upsertParams(p))
  }
}

async function main() {
  console.log(`Ingestion photos iNaturalist → ${TABLE}`)
  console.log(formatCibleIngestion(process.env, DB_SCHEMA, TABLE))
  await assertTableExists()

  const limit = parseLimitFlag()
  const onlyMissing = parseOnlyMissingFlag()
  const regne = parseRegneFlag()
  const catalog = await loadCatalog(onlyMissing, regne)
  const todo = limit ? catalog.slice(0, limit) : catalog
  const mode = onlyMissing
    ? `delta only-missing : ${catalog.length} cd_ref absents de ${TABLE}`
    : `catalogue complet : ${catalog.length} cd_ref`
  console.log(
    `[catalogue] ${mode}` +
      (regne ? ` — règne ${regne}` : '') +
      (limit ? ` — borné à ${todo.length} (--limit ${limit}, seed de validation)` : '')
  )

  if (regne && catalog.length === 0) {
    console.warn(`⚠️  --regne ${regne} : 0 taxon. Règne absent de ce catalogue, ou faute de frappe/casse (la valeur est comparée telle quelle, ex. \`Fungi\`).`)
  }

  const ventilation = creerVentilation() // règne × espèces/non-espèces (A6, D-A6-3)
  let skipped = 0 // match ambigu / aucun / nom vide (couverture auditable)
  let covered = 0 // cd_ref avec ≥ 1 photo utilisable stockée
  let photosTotal = 0 // nb total de photos upsertées
  const byLicense: Record<string, number> = {} // ventilation licence (DoD T8a)
  const usableCounts: number[] = [] // nb photos/espèce après filtre (médiane T8a)

  for (const [i, row] of todo.entries()) {
    const nom = row.nom?.trim()
    process.stdout.write(`[${i + 1}/${todo.length}] cd_ref=${row.cd_ref} « ${nom ?? '—'} » … `)
    noterVentilation(ventilation, row, 'traites')
    if (!nom) {
      skipped++
      console.log('skip (nom vide)')
      continue
    }

    // 1. taxa?q= → taxon_id si match unique espèce, sinon skip.
    const searchJson = (await fetchJson(buildInatSearchUrl(nom))) as InatSearchResponse | null
    const taxonId = parseInatMatch(searchJson, nom)
    if (taxonId === null) {
      skipped++
      console.log(`skip (match ambigu/aucun, ${searchJson?.results?.length ?? 0} résultats)`)
      await sleep(THROTTLE_MS)
      continue
    }

    // 2. taxa/{id} → default_photo + taxon_photos, filtre licence à l'ingestion.
    await sleep(THROTTLE_MS)
    const taxonJson = (await fetchJson(buildInatTaxonUrl(taxonId))) as InatTaxonResponse | null
    const photos = parseInatTaxon(taxonJson, row.cd_ref)
    if (photos.length === 0) {
      console.log(`0 photo utilisable (après filtre licence)`)
      await sleep(THROTTLE_MS)
      continue
    }

    // 3. DELETE + upsert (D9).
    try {
      await writePhotos(row.cd_ref, photos)
      covered++
      noterVentilation(ventilation, row, 'apparies')
      photosTotal += photos.length
      usableCounts.push(photos.length)
      for (const p of photos) {
        byLicense[p.license] = (byLicense[p.license] ?? 0) + 1
      }
      console.log(`${photos.length} photo(s) [${photos.map((p) => p.license).join(', ')}]`)
    } catch (err) {
      console.warn(`upsert échoué :`, (err as Error).message)
    }
    await sleep(THROTTLE_MS)
  }

  // ─── Synthèse de couverture (journaliser pour la DoD / T8a) ────────────────
  const pct = todo.length > 0 ? Math.round((covered / todo.length) * 100) : 0
  const sorted = [...usableCounts].sort((a, b) => a - b)
  const median =
    sorted.length === 0
      ? 0
      : sorted.length % 2 === 1
        ? sorted[(sorted.length - 1) / 2]
        : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
  console.log('\n📊 Couverture photos iNaturalist :')
  console.log(`   cd_ref scannés      : ${todo.length}`)
  console.log(`   avec ≥ 1 photo      : ${covered} (${pct}%)`)
  console.log(`   sautés (match ambigu/aucun/nom vide) : ${skipped}`)
  console.log(`   photos upsertées    : ${photosTotal}`)
  console.log(`   médiane photos utilisables/espèce (après filtre licence, T8a) : ${median}`)
  console.log(`   ventilation licence : ${JSON.stringify(byLicense)}`)
  console.log('\n📊 Avec ≥ 1 photo, par règne × nature (appariés/traités) :')
  for (const l of formatVentilation(ventilation)) console.log(l)
}

main()
  .catch((err) => {
    console.error('Erreur fatale :', err)
    process.exitCode = 1
  })
  .finally(() => {
    pool.end()
  })
