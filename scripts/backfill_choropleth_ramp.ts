// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Backfill de la colonne `ramp` de `choropleth_config` (story backlog-choropleth-e, E2).
 *
 * Usage : npx tsx scripts/backfill_choropleth_ramp.ts
 *
 * Pourquoi : la migration `create_web_choropleth_config.sql` ajoute `ramp jsonb NOT NULL
 * DEFAULT '[]'` — mais les hex ne s'interpolent pas proprement en SQL pur. Ce script
 * transforme chaque `[color_start, color_end]` legacy des lignes existantes en une rampe
 * 5 stops, via le MÊME interpolateur que `RampPicker` mode « Personnalisé »
 * (`generateColorRamp(5, [start, end])`), puis UPSERT `WHERE ramp = '[]'`.
 *
 * Idempotent : ne touche QUE les lignes dont `ramp` est encore vide (`'[]'`). Rejouable.
 * Multi-tenant : cible `${DB_SCHEMA}.choropleth_config` (défaut `web`). Mirror obligatoire
 * du concept côté mdv-pipeline pour AuRA (AC5).
 *
 * Prérequis : variables DB_* (+ DB_SCHEMA) dans `.env.local`, migration appliquée.
 */
import { Pool } from 'pg'
import * as fs from 'fs'
import * as path from 'path'
import { generateColorRamp } from '../src/utils/colors'

/**
 * Fonction PURE — interpole une rampe 5 stops entre deux endpoints legacy.
 * Byte-identique à `RampPicker` mode « Personnalisé » et à `generateColorRamp(5, …)`.
 */
export function rampFromEndpoints(colorStart: string, colorEnd: string): string[] {
  return generateColorRamp(5, [colorStart, colorEnd])
}

// ─── Chargement manuel de .env.local (dotenv non présent — cf. ingest_*/seed_*) ─
function loadEnvLocal(): void {
  const envPath = path.join(__dirname, '..', '.env.local')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx === -1) continue
    const key = trimmed.slice(0, idx).trim()
    const value = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '')
    if (key && !(key in process.env)) process.env[key] = value
  }
}

async function main(): Promise<void> {
  loadEnvLocal()
  const schema = process.env.DB_SCHEMA ?? 'web'
  const table = `${schema}.choropleth_config`

  const pool = new Pool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 5432,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    max: 2,
  })

  try {
    // Ne backfille QUE les lignes non encore migrées (ramp vide). Idempotent.
    const { rows } = await pool.query(
      `SELECT metric, color_start, color_end FROM ${table} WHERE ramp = '[]'::jsonb`,
    )
    if (rows.length === 0) {
      console.log(`[backfill_choropleth_ramp] ${table} : rien à backfiller (ramp déjà peuplée).`)
      return
    }
    for (const row of rows) {
      const ramp = rampFromEndpoints(row.color_start, row.color_end)
      await pool.query(
        `UPDATE ${table} SET ramp = $1::jsonb, updated_at = NOW() WHERE metric = $2 AND ramp = '[]'::jsonb`,
        [JSON.stringify(ramp), row.metric],
      )
      console.log(`[backfill_choropleth_ramp] ${row.metric} → ${ramp.join(', ')}`)
    }
    console.log(`[backfill_choropleth_ramp] ${rows.length} ligne(s) backfillée(s).`)
  } finally {
    await pool.end()
  }
}

// Run-guard : l'import (tests unitaires) ne doit JAMAIS ouvrir de pool.
if (require.main === module) {
  main().catch((e) => {
    console.error('[backfill_choropleth_ramp] échec :', e)
    process.exit(1)
  })
}
