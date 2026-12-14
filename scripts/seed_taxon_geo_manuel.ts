// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Seed MANUEL des dates géologiques d'apparition (story prep-postepic10-15).
 *
 * Usage : npx tsx scripts/seed_taxon_geo_manuel.ts
 *
 * Pourquoi : certains ordres d'insectes ULTRA-COURANTS d'un observatoire naturaliste
 * n'ont **aucun** P523 dans Wikidata — leur période d'apparition vit dans la **taxobox
 * Wikipédia** (champ `fossil_range`), pas dans Wikidata. Mesuré en session SPARQL
 * (2026-06-08) : sur 12 ordres, 8 ont un P523 mais 4 ordres d'insectes courants en sont
 * dépourvus (Orthoptera, Hymenoptera, Odonata, Hemiptera). L'ingestion Wikidata
 * (`ingest_taxon_descriptions.ts`) ne peut donc PAS les allumer → on saisit la période
 * à la main, ici, une fois (données Wikipédia mutualisées logiquement entre instances).
 *
 * Décision (V3) : **PAS** de parsing de la taxobox Wikipédia (rejeté à
 * l'unanimité — wikitext format libre, fragile × N tenants). Saisie manuelle + 0 parser.
 *
 * Garanties (story 10-15) :
 *   - D1=A : upsert DIRECT dans `taxon_descriptions` via `buildGeoUpsertSql` — ON CONFLICT
 *     ne touche QUE `date_geo_label` + `source` (préserve une éventuelle intro Wikipédia
 *     + son `source_url` déjà ingérés pour ce taxon). Pas de table dédiée.
 *   - Validation STRICTE : chaque libellé passe `isValidGeoLabel` (vocabulaire géologique
 *     reconnu) AVANT écriture — jamais de chaîne brute non contrôlée affichée.
 *   - D3 : le re-seed Wikidata ne null-écrase PAS ces libellés (COALESCE dans
 *     `buildUpsertSql`) → ce seed survit à un refresh `ingest_taxon_descriptions.ts`.
 *
 * Prérequis : variables DB_* (+ DB_SCHEMA) dans .env.local (sous VPN), table créée
 * (`create_web_taxon_descriptions.sql`). Idempotent — relançable à volonté.
 *
 * Libellés : période d'apparition vérifiée sur la taxobox Wikipédia FR/EN
 * (fossil_range) + table des temps géologiques (ICS) :
 *   - Orthoptera   → Carbonifère supérieur (confirmé, cas déclencheur)
 *   - Hymenoptera  → Trias               (taxobox EN « Triassic », ~235 Ma)
 *   - Odonata      → Carbonifère supérieur (taxobox FR ~314,6 Ma → Pennsylvanien)
 *   - Hemiptera    → Carbonifère supérieur (taxobox FR ~321,3 Ma → Pennsylvanien)
 */
import { Pool } from 'pg'
import * as fs from 'fs'
import * as path from 'path'
import { RANG_ID, type TaxonRangSupra } from '../src/lib/taxonRang'
import {
  SOURCE_MANUAL,
  isValidGeoLabel,
  buildGeoUpsertSql,
  geoUpsertParams,
  lookupGeoMa,
} from '../src/lib/taxonDescriptions'

// ─── Chargement manuel de .env.local (dotenv non présent — cf. ingest_*) ─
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

const DB_SCHEMA = process.env.DB_SCHEMA ?? 'web'
const TABLE = `${DB_SCHEMA}.taxon_descriptions`

/**
 * Liste VERSIONNÉE des ordres-stars sans P523 à seeder (story 10-15, D2 = « les 4 »).
 * Extensible à la demande : ajouter une ligne (nom scientifique TaxRef + rang + libellé
 * géologique valide `isValidGeoLabel`). Identique pour toutes les instances.
 */
const SEED: ReadonlyArray<{ nom: string; rang: TaxonRangSupra; dateGeoLabel: string }> = [
  { nom: 'Orthoptera', rang: 'ordre', dateGeoLabel: 'Carbonifère supérieur' },
  { nom: 'Hymenoptera', rang: 'ordre', dateGeoLabel: 'Trias' },
  { nom: 'Odonata', rang: 'ordre', dateGeoLabel: 'Carbonifère supérieur' },
  { nom: 'Hemiptera', rang: 'ordre', dateGeoLabel: 'Carbonifère supérieur' },
]

const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT ?? '5432', 10),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  max: 3,
})

pool.on('error', (err) => {
  console.warn('[pool] client inactif en erreur (ignoré, reconnexion auto):', err.message)
})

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

/**
 * Résout le cd_ref du taxon de référence d'un (nom, rang) — même stratégie que la
 * passe supra de l'ingestion (taxref lb_nom + id_rang, cd_nom = cd_ref pour le taxon
 * valide, MIN déterministe si homonymie).
 */
async function resolveCdRef(nom: string, rang: TaxonRangSupra): Promise<number | null> {
  const res = await pool.query<{ cd_ref: number }>(
    `SELECT MIN(cd_ref) AS cd_ref
       FROM taxonomie.taxref
      WHERE lb_nom = $1 AND cd_nom = cd_ref AND id_rang = $2`,
    [nom, RANG_ID[rang]]
  )
  return res.rows[0]?.cd_ref ?? null
}

async function main() {
  console.log(`Seed manuel dates géologiques → ${TABLE}`)
  await assertTableExists()

  let written = 0
  let skipped = 0
  const unresolvedGeoLabels = new Set<string>()
  for (const entry of SEED) {
    // Validation STRICTE du libellé AVANT toute écriture (AC2).
    if (!isValidGeoLabel(entry.dateGeoLabel)) {
      console.warn(`[skip] ${entry.nom} : libellé géo invalide « ${entry.dateGeoLabel} » (rejeté)`)
      skipped++
      continue
    }
    const cdRef = await resolveCdRef(entry.nom, entry.rang)
    if (cdRef === null) {
      console.warn(`[skip] ${entry.nom} (${entry.rang}) : cd_ref non résolu en TaxRef`)
      skipped++
      continue
    }
    // Plage chiffrée (story prep-postepic10-16) : résolution du libellé en bornes Ma via la
    // référence ICS. Non résolu (alias manquant) → Ma null (fallback label-seul) + log (AC4).
    const geo = lookupGeoMa(entry.dateGeoLabel)
    if (!geo) unresolvedGeoLabels.add(entry.dateGeoLabel)
    await pool.query(
      buildGeoUpsertSql(TABLE),
      geoUpsertParams({
        cdRef,
        rang: entry.rang,
        dateGeoLabel: entry.dateGeoLabel,
        source: SOURCE_MANUAL,
        dateGeoMa: geo?.maStart ?? null,
        dateGeoMaEnd: geo?.maEnd ?? null,
      })
    )
    written++
    const plage = geo ? ` (-${geo.maStart} à -${geo.maEnd} Ma)` : ' (Ma non résolu)'
    console.log(`[ok] ${entry.nom} (cd_ref ${cdRef}) → « ${entry.dateGeoLabel} »${plage}`)
  }

  console.log(`\n📊 Seed manuel terminé : ${written} écrits, ${skipped} ignorés (sur ${SEED.length}).`)
  if (unresolvedGeoLabels.size > 0) {
    console.warn(
      `⚠️  ${unresolvedGeoLabels.size} libellé(s) géo seedé(s) mais NON résolu(s) en Ma ` +
        `(fallback label-seul) — candidats alias GEO_ALIASES : ` +
        [...unresolvedGeoLabels].map((l) => `« ${l} »`).join(', ')
    )
  }
}

main()
  .catch((err) => {
    console.error('Erreur fatale :', err)
    process.exitCode = 1
  })
  .finally(() => {
    pool.end()
  })
