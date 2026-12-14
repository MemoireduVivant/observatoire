// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Contrôle de dérive du schéma minimal de la fixture F-diff (story `backlog-sensibilite-2`, AC6).
 *
 *   npx tsx scripts/sensibilite/derive_schema_min.ts [--env .env.local] [--schema fixture-calc/schema_calc.sql]
 *
 * `--schema` (chemin relatif à `scripts/sensibilite/`) contrôle un autre schéma minimal, celui de
 * la fixture F-calc (story `backlog-sensibilite-0`) ; défaut : `fixture/schema_min.sql`.
 *
 * Chaque colonne de `fixture/schema_min.sql` doit exister sur la base visée avec le même type
 * (`pg_attribute`, `format_type`) ; pour une géométrie, le SRID est relu par `Find_SRID`. Sinon la
 * fixture teste une couche contre un GeoNature qui n'existe pas.
 *
 * LECTURE SEULE : transaction en `read only`, `jit = off` (code compilé de PostGIS parfois cassé). Aucune
 * écriture, aucun DDL. Se lance contre la base de démo, tunnel SSH ouvert.
 *
 * ⚠️ N'utilise pas `scripts/db.sh` (plante sur un mot de passe à caractères spéciaux).
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { Client } from 'pg'
import { FICHIER_SCHEMA_MIN, lireSchemaMin, normaliserType } from './schemaMin'

const iSchema = process.argv.indexOf('--schema')
const FICHIER = iSchema > 0 ? path.resolve(__dirname, process.argv[iSchema + 1]) : FICHIER_SCHEMA_MIN
const colonnesDeclarees = () => lireSchemaMin(readFileSync(FICHIER, 'utf8'))

function lireEnv(chemin: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const brute of readFileSync(chemin, 'utf8').split('\n')) {
    const l = brute.trim()
    if (!l || l.startsWith('#')) continue
    const eq = l.indexOf('=')
    if (eq <= 0) continue
    let v = l.slice(eq + 1).trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    out[l.slice(0, eq).trim()] = v
  }
  return out
}

async function principal(): Promise<void> {
  const i = process.argv.indexOf('--env')
  const env = lireEnv(i > 0 ? process.argv[i + 1] : '.env.local')
  const client = new Client({
    host: env.DB_HOST,
    port: Number(env.DB_PORT),
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
  })
  await client.connect()
  let ecarts = 0
  try {
    await client.query('SET jit = off')
    await client.query('BEGIN READ ONLY')
    const base = (await client.query('SELECT current_database() AS b, version() AS v')).rows[0]
    console.log(`Base : ${base.b}\n${base.v}\n`)

    console.log(`Schéma contrôlé : ${path.relative(process.cwd(), FICHIER)}\n`)
    for (const c of colonnesDeclarees()) {
      const qualifie = `${c.schema}.${c.table}.${c.colonne}`
      const r = await client.query(
        `SELECT format_type(a.atttypid, a.atttypmod) AS type
           FROM pg_attribute a
          WHERE a.attrelid = to_regclass($1) AND a.attname = $2 AND a.attnum > 0 AND NOT a.attisdropped`,
        [`${c.schema}.${c.table}`, c.colonne],
      )
      if (r.rowCount === 0) {
        ecarts++
        console.log(`✗ ${qualifie} : absente de la base`)
        continue
      }
      const reel = normaliserType(r.rows[0].type)
      let srid = ''
      if (reel.startsWith('geometry')) {
        const s = await client.query('SELECT Find_SRID($1, $2, $3) AS srid', [c.schema, c.table, c.colonne])
        srid = ` (Find_SRID ${s.rows[0].srid})`
        const attendu = c.type.match(/,(\d+)\)$/)?.[1]
        if (attendu && String(s.rows[0].srid) !== attendu) {
          ecarts++
          console.log(`✗ ${qualifie} : SRID ${s.rows[0].srid} en base, ${attendu} dans la fixture`)
          continue
        }
      }
      if (reel !== c.type) {
        ecarts++
        console.log(`✗ ${qualifie} : « ${reel} » en base, « ${c.type} » dans la fixture`)
      } else {
        console.log(`✓ ${qualifie} ${reel}${srid}`)
      }
    }
    await client.query('ROLLBACK')
  } finally {
    await client.end()
  }
  const total = colonnesDeclarees().length
  if (total === 0) throw new Error(`${path.basename(FICHIER)} : aucune colonne lue, le parseur a ignoré toutes les tables (CRLF, IF NOT EXISTS, guillemets ?).`)
  console.log(`\n${total - ecarts}/${total} colonnes conformes, ${ecarts} écart(s).`)
  process.exit(ecarts === 0 ? 0 : 1)
}

principal().catch((e) => {
  console.error(e)
  process.exit(2)
})
