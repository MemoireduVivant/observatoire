// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Script de génération de src/lib/territoireSlugs.ts
 *
 * Usage : npx tsx scripts/generate_slugs.ts
 *
 * Prérequis : variables d'environnement DB_* dans .env.local
 */

import { Pool } from 'pg'
import * as fs from 'fs'
import * as path from 'path'
import { TERRITOIRE_CONFIG, TERRITOIRE_ORDER } from '../src/lib/territoireConfig'
import { normalizeToSlug } from '../src/lib/normalizeToSlug'

// Chargement manuel de .env.local (dotenv non présent dans ce projet)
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
    if (key && !(key in process.env)) {
      process.env[key] = value
    }
  }
}

const pool = new Pool({
  host:     process.env.DB_HOST,
  port:     parseInt(process.env.DB_PORT ?? '5432', 10),
  database: process.env.DB_NAME,
  user:     process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  max:      3,
})

async function generateSlugs() {
  const slugMap: Record<string, { type: string; code: string }> = {}
  let totalAdded = 0
  let totalConflicts = 0

  for (const type of TERRITOIRE_ORDER) {
    const config = TERRITOIRE_CONFIG[type]
    if (!config) continue

    // typeVal passe en paramètre positionnel $1 — jamais interpolé dans la requête
    const queryParams: string[] = []
    const whereClause = config.typeCol && config.typeVal
      ? (queryParams.push(config.typeVal), `WHERE ${config.typeCol} = $1`)
      : ''

    const sql = `SELECT DISTINCT ${config.codeCol} AS code, ${config.nomCol} AS nom
                 FROM ${config.vm} ${whereClause}
                 ORDER BY ${config.nomCol}`

    try {
      const result = await pool.query(sql, queryParams)
      let typeAdded = 0

      for (const row of result.rows) {
        if (!row.nom) {
          console.warn(`⚠️  Zone sans nom ignorée (${type}/${row.code ?? '?'})`)
          continue
        }

        const slug = normalizeToSlug(row.nom as string)
        const code = row.code as string

        if (!slug) continue

        if (slug in slugMap) {
          // Conflit : ajouter suffixe -type sur le nouvel entrant
          const conflictSlug = `${slug}-${type}`
          if (conflictSlug in slugMap) {
            // Conflit de second niveau : zone ignorée plutôt qu'écrasement silencieux
            console.warn(`⚠️  Conflit de second niveau "${conflictSlug}" — zone ignorée (${type}/${code})`)
            totalConflicts++
            continue
          }
          console.warn(`⚠️  Conflit slug "${slug}" (${type}/${code}) → renommé "${conflictSlug}"`)
          slugMap[conflictSlug] = { type, code }
          totalConflicts++
        } else {
          slugMap[slug] = { type, code }
        }
        typeAdded++
        totalAdded++
      }

      console.log(`✅ ${type} : ${typeAdded} zones`)
    } catch (err) {
      console.error(`❌ Erreur pour le type "${type}" :`, err)
    }
  }

  // Générer le contenu TypeScript — TERRITOIRE_SLUGS uniquement
  // normalizeToSlug est définie dans ./normalizeToSlug.ts (non générée, non écrasée)
  const entries = Object.entries(slugMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([slug, { type, code }]) => `  '${slug}': { type: '${type}', code: '${code}' },`)
    .join('\n')

  const now = new Date().toISOString()
  const content = `// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// ⚠️ FICHIER GÉNÉRÉ — ne pas modifier manuellement
// Régénérer avec : npx tsx scripts/generate_slugs.ts
// Dernière génération : ${now}

export { normalizeToSlug } from './normalizeToSlug'

export const TERRITOIRE_SLUGS: Record<string, { type: string; code: string }> = {
${entries}
}
`

  const outPath = path.join(__dirname, '..', 'src', 'lib', 'territoireSlugs.ts')
  fs.writeFileSync(outPath, content, 'utf8')

  console.log(`\n📝 Fichier généré : ${outPath}`)
  console.log(`📊 Résumé : ${totalAdded} zones ajoutées, ${totalConflicts} conflits résolus`)
}

generateSlugs()
  .catch((err) => {
    console.error('Erreur fatale :', err)
    throw err
  })
  .finally(() => {
    pool.end()
  })
