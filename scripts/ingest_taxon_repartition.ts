// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ingestion de la répartition mondiale des taxons depuis GBIF (story 13-2).
 *
 * Usage : npx tsx scripts/ingest_taxon_repartition.ts                  (catalogue complet — défaut ; alias --refresh)
 *         npx tsx scripts/ingest_taxon_repartition.ts --only-missing    (delta : seulement les cd_ref ABSENTS de la table — re-run rapide après ajout d'espèces)
 *         npx tsx scripts/ingest_taxon_repartition.ts --limit 20        (seed de validation, garde-fou ; composable : --only-missing --limit 20)
 *         npx tsx scripts/ingest_taxon_repartition.ts --regne Plantae --limit 20  (validation bornée à un règne, cf. A6)
 *
 * Ordre (A6, D-A6-2) : `nb_obs` décroissant puis `cd_ref`.
 * Règne (A6, D-A6-9) : le règne du catalogue part en indice `kingdom=` et un appariement
 * GBIF d'un AUTRE règne est rejeté, compté à part (« règne incohérent »), jamais confondu
 * avec « non trouvé », et une répartition déjà en base pour ce cd_ref est retirée.
 * ⚠️ Lire la ligne `[cible]` AVANT de laisser tourner : une variable exportée l'emporte sur
 * `.env.local` (qui pointe peut-être sur une autre base), en silence.
 *
 * Modes (story 18-25) :
 *   - full (défaut, alias --refresh) : itère sur le catalogue COMPLET (rafraîchit aussi
 *     les espèces déjà seedées — utile pour les répartitions périmées).
 *   - --only-missing : borne le catalogue aux cd_ref absents de ${DB_SCHEMA}.taxon_repartition
 *     (anti-join WHERE NOT EXISTS). Réconciliation : catalogue = cible, table = état courant,
 *     delta = ce qui manque. Ne change QUE le périmètre LU — l'upsert idempotent est inchangé.
 *
 * Prérequis :
 *   - Variables DB_* (+ DB_SCHEMA) dans .env.local — accès DB selon l'instance.
 *   - Table créée AU PRÉALABLE : psql -f scripts/create_web_taxon_repartition.sql
 *   - Réseau sortant vers api.gbif.org.
 *
 * Boucle (D7) : la clé d'entrée est le `cd_ref` du catalogue {cd_ref, nom} (patron
 * `loadSpeciesCatalog` de ingest_taxon_descriptions.ts). Pour chaque cd_ref :
 *   1. GET species/match?name=<nom> → si matchType ∈ {EXACT, FUZZY} on retient
 *      l'`usageKey` (transient), sinon (HIGHERRANK / NONE / vide) on **saute** et on
 *      incrémente un compteur (couverture auditable). `cd_ref` ne vient JAMAIS de GBIF.
 *   2. GET occurrence/search?taxonKey=<usageKey>&limit=0&facet=country&facetLimit=300
 *      → pour chaque facette {name=ISO-2, count} : upsert sous le `cd_ref` d'entrée.
 *
 * Idempotent : ON CONFLICT (cd_ref, country_code) DO UPDATE (cf. buildUpsertSql). Un
 * taxon qui timeout/erreur est sauté, le run continue sans crash (exit 0). Toute la
 * logique pure (parsing GBIF, SQL) vit dans src/lib/taxonRepartition.ts (testée par
 * fixtures) ; ce script n'orchestre que l'I/O réseau + DB.
 */
import { Pool } from 'pg'
import * as fs from 'fs'
import * as path from 'path'
import {
  GBIF_USER_AGENT,
  parseGbifMatch,
  parseCountryFacet,
  buildRepartitionSource,
  buildUpsertSql,
  upsertParams,
  buildGbifMatchUrl,
  buildGbifOccurrenceUrl,
  gbifRegneIncoherent,
  type GbifMatchResponse,
  type GbifOccurrenceResponse,
} from '../src/lib/taxonRepartition'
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

// ─── Chargement manuel de .env.local (dotenv non présent — cf. ingest_taxon_descriptions) ─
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

// Schéma résolu APRÈS le chargement .env (évite le piège d'éval module de vm() :
// import statique = DB_SCHEMA figé avant .env).
const DB_SCHEMA = process.env.DB_SCHEMA ?? 'web'
const TABLE = `${DB_SCHEMA}.taxon_repartition`

const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT ?? '5432', 10),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  max: 3,
})

// node-postgres : un client INACTIF du pool peut émettre 'error' sur un blip réseau
// (ETIMEDOUT/ECONNRESET) — sans handler, Node tue le process sur un run long. On log
// et on laisse le pool recréer la connexion au prochain query (cf. ingest_taxon_descriptions).
pool.on('error', (err) => {
  console.warn('[pool] client inactif en erreur (ignoré, reconnexion auto):', err.message)
})

// ─── Réglages de politesse réseau (étiquette GBIF) ───────────────────────────
const THROTTLE_MS = 300 // pause de politesse entre appels réseau
const REQUEST_TIMEOUT_MS = 15000
const MAX_RETRIES = 2
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * GET JSON avec timeout (AbortController), retry borné et backoff. Renvoie `null`
 * sur échec définitif (timeout / réseau / 4xx-5xx épuisé) — l'appelant saute alors
 * le taxon et POURSUIT (jamais de crash). Un 429 (rate limit) déclenche un backoff
 * plus long. Patron repris de spike_traits_mapping.ts.
 */
async function fetchJson(url: string): Promise<unknown | null> {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS)
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': GBIF_USER_AGENT, Accept: 'application/json' },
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
        `Table ${TABLE} absente. Exécuter d'abord : psql -f scripts/create_web_taxon_repartition.sql`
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
 * `nom` = `nom_complet` (clé de requête species/match, D7). Patron `loadSpeciesCatalog`.
 * En mode `onlyMissing`, l'anti-join borne le périmètre aux cd_ref absents de la table
 * (delta) — dans LES DEUX branches (sinon une instance sans la VM ignorerait le mode).
 */
async function loadCatalog(onlyMissing: boolean, regne: string | null): Promise<CatalogRow[]> {
  // nom_complet d'abord (clé species/match GBIF, ≠ nom_valide-first d'iNat — 13-3).
  const sqlParams = {
    schema: DB_SCHEMA,
    targetTable: TABLE,
    nomExpr: "COALESCE(NULLIF(nom_complet, ''), nom_valide)",
    nomExprAgg: "COALESCE(NULLIF(MAX(nom_complet), ''), MAX(nom_valide))",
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

/** Upsert d'un lot de pays pour un cd_ref (idempotent). */
async function upsertPays(
  cdRef: number,
  pays: { country_code: string; nb_occ: number }[],
  source: string
): Promise<void> {
  const sql = buildUpsertSql(TABLE)
  for (const p of pays) {
    await pool.query(sql, upsertParams({ cdRef, countryCode: p.country_code, nbOcc: p.nb_occ, source }))
  }
}

async function main() {
  console.log(`Ingestion répartition GBIF → ${TABLE}`)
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
  const regnesObtenus = new Map<string, number>() // `attendu → obtenu` des rejets (vérif D-A6-9)
  let skipped = 0 // matchType HIGHERRANK / NONE / pas de usageKey (couverture auditable)
  let regneIncoherent = 0 // appariement GBIF d'un autre règne (A6, D-A6-9), ≠ « non trouvé »
  let purgees = 0 // lignes antérieures retirées pour ces cd_ref (seed d'avant D-A6-9)
  let covered = 0 // cd_ref avec ≥ 1 pays upserté
  let paysTotal = 0 // nb total de lignes (cd_ref × pays) upsertées
  const unjoinable = new Set<string>() // country_code distincts (input GeoJSON 13-4, T7a)

  for (const [i, row] of todo.entries()) {
    const nom = row.nom?.trim()
    process.stdout.write(`[${i + 1}/${todo.length}] cd_ref=${row.cd_ref} « ${nom ?? '—'} » … `)
    noterVentilation(ventilation, row, 'traites')
    if (!nom) {
      skipped++
      console.log('skip (nom vide)')
      continue
    }

    // 1. species/match (règne en indice) → usageKey si EXACT/FUZZY ET même règne, sinon skip.
    const matchJson = (await fetchJson(buildGbifMatchUrl(nom, row.regne))) as GbifMatchResponse | null
    // « Règne incohérent » = GBIF AURAIT apparié (EXACT/FUZZY, usageKey valide) un taxon
    // d'un autre règne. Un HIGHERRANK/NONE d'un autre règne n'est qu'un « non trouvé » :
    // le compter ici faussait le signal que D-A6-9 veut isoler (revue A6, 2026-09-25).
    if (parseGbifMatch(matchJson) && gbifRegneIncoherent(matchJson, row.regne)) {
      regneIncoherent++
      noterVentilation(ventilation, row, 'rejets')
      const cle = `${row.regne} → ${matchJson?.kingdom}`
      regnesObtenus.set(cle, (regnesObtenus.get(cle) ?? 0) + 1)
      // Une carte déjà en base pour ce cd_ref vient d'un seed antérieur à D-A6-9, apparié
      // par le NOM seul : le même homonyme. L'upsert ne la remplacerait jamais (rien n'est
      // écrit ici) et `--only-missing` ne la reverrait jamais (le cd_ref a des lignes).
      // Une répartition fausse est crue, une absente n'est qu'absente : on la retire.
      const purge = await pool.query(`DELETE FROM ${TABLE} WHERE cd_ref = $1`, [row.cd_ref])
      purgees += purge.rowCount ?? 0
      console.log(
        `skip (règne incohérent : catalogue ${row.regne}, GBIF ${matchJson?.kingdom})` +
          (purge.rowCount ? ` — ${purge.rowCount} ligne(s) antérieure(s) retirée(s)` : '')
      )
      await sleep(THROTTLE_MS)
      continue
    }
    const match = parseGbifMatch(matchJson, row.regne)
    if (!match) {
      skipped++
      console.log(`skip (${matchJson?.matchType ?? 'NONE'})`)
      await sleep(THROTTLE_MS)
      continue
    }

    // 2. occurrence/search facette country.
    await sleep(THROTTLE_MS)
    const occJson = (await fetchJson(buildGbifOccurrenceUrl(match.usageKey))) as GbifOccurrenceResponse | null
    const pays = parseCountryFacet(occJson)
    if (pays.length === 0) {
      console.log(`${match.matchType} — 0 pays`)
      await sleep(THROTTLE_MS)
      continue
    }

    const source = buildRepartitionSource(match.matchType)
    try {
      await upsertPays(row.cd_ref, pays, source)
      covered++
      noterVentilation(ventilation, row, 'apparies')
      paysTotal += pays.length
      for (const p of pays) unjoinable.add(p.country_code)
      console.log(`${match.matchType} — ${pays.length} pays upsertés [${source}]`)
    } catch (err) {
      // Une erreur DB sur un taxon → on saute, run continue (AC2).
      console.warn(`upsert échoué :`, (err as Error).message)
    }
    await sleep(THROTTLE_MS)
  }

  // Synthèse de couverture (journaliser pour la DoD / T7a).
  const pct = todo.length > 0 ? Math.round((covered / todo.length) * 100) : 0
  console.log('\n📊 Couverture répartition GBIF :')
  console.log(`   cd_ref scannés      : ${todo.length}`)
  console.log(`   avec ≥ 1 pays       : ${covered} (${pct}%)`)
  console.log(`   sautés (HIGHERRANK/NONE/nom vide) : ${skipped}`)
  console.log(`   rejetés (règne incohérent)        : ${regneIncoherent}`)
  if (purgees > 0) console.log(`      lignes antérieures retirées     : ${purgees}`)
  for (const [cle, n] of regnesObtenus) console.log(`      ${cle} : ${n}`)
  console.log(`   lignes (cd_ref × pays) upsertées : ${paysTotal}`)
  console.log(`   country_code distincts observés  : ${unjoinable.size}`)
  // Set des codes pays = input pour la jointure GeoJSON 13-4 (vérifier les non-joints).
  if (unjoinable.size > 0) {
    console.log(`   codes : ${[...unjoinable].sort().join(', ')}`)
  }
  console.log('\n📊 Avec ≥ 1 pays, par règne × nature (appariés/traités) :')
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
