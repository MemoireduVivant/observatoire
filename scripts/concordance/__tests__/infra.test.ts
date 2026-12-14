// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC8 et AC12 : pool dédié, réglages par le paquet de démarrage, lecture seule, et le pool
 * applicatif de `src/lib/db.ts` jamais atteint, même transitivement.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { exigerLecture, optionsDemarrage, SONDE_POOL_MAX, SONDE_STATEMENT_TIMEOUT_MS } from '../infra'

const RACINE = path.join(__dirname, '..', '..', '..')
const DOSSIER = path.join(__dirname, '..')

describe('AC8 : le pool de la sonde', () => {
  it('a deux connexions au plus, jamais le max: 5 du pool applicatif', () => {
    expect(SONDE_POOL_MAX).toBe(2)
  })

  it('pose jit=off, statement_timeout=30000 et la lecture seule par le paquet de démarrage', () => {
    const o = optionsDemarrage(undefined)
    expect(o).toContain('-c jit=off')
    expect(o).toContain(`-c statement_timeout=${SONDE_STATEMENT_TIMEOUT_MS}`)
    expect(SONDE_STATEMENT_TIMEOUT_MS).toBe(30_000)
    expect(o).toContain('-c default_transaction_read_only=on')
  })

  it('préserve PGOPTIONS en le plaçant AVANT : nos réglages gagnent à clé égale', () => {
    const o = optionsDemarrage('-c jit=on -c work_mem=64MB')
    expect(o.indexOf('-c jit=on')).toBeLessThan(o.indexOf('-c jit=off'))
    expect(o).toContain('work_mem=64MB')
  })

  it('aucun fichier de la sonde ne règle une connexion par pool.on(\'connect\')', () => {
    for (const f of fichiersTs(DOSSIER)) {
      const code = fs.readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
      expect(code, f).not.toMatch(/\.on\(\s*['"]connect['"]/)
    }
  })

  it('⛔ le graphe d’imports de la sonde n’atteint JAMAIS src/lib/db.ts', () => {
    const atteints = grapheImports(fichiersTs(DOSSIER))
    const db = path.join(RACINE, 'src', 'lib', 'db.ts')
    const chemin = atteints.get(db)
    expect(chemin, chemin ? `db.ts atteint par : ${chemin}` : '').toBeUndefined()
    // Anti-tautologie : le graphe voit bien les modules du produit qu'on importe exprès.
    expect(atteints.has(path.join(RACINE, 'src', 'lib', 'especeComptable.ts'))).toBe(true)
    expect(atteints.has(path.join(RACINE, 'src', 'lib', 'territoireConfig.ts'))).toBe(true)
  })

  it('anti-tautologie : le même parcours, lancé sur une route API, atteint bien db.ts', () => {
    const route = path.join(RACINE, 'src', 'app', 'api', 'territoires', 'stats', 'route.ts')
    expect(grapheImports([route]).has(path.join(RACINE, 'src', 'lib', 'db.ts'))).toBe(true)
  })
})

describe('AC12 : la sonde ne fait que lire', () => {
  it('SELECT et WITH passent', () => {
    expect(() => exigerLecture('SELECT 1')).not.toThrow()
    expect(() => exigerLecture('  -- note\n with x as (select 1) select * from x')).not.toThrow()
  })

  it.each(['INSERT INTO t VALUES (1)', 'UPDATE t SET a = 1', 'DELETE FROM t', 'REFRESH MATERIALIZED VIEW v', 'CREATE INDEX i ON t(a)', 'DROP TABLE t'])(
    'refuse « %s » avant l’envoi',
    (sql) => expect(() => exigerLecture(sql)).toThrow(/ne lit que/)
  )

  it('aucun fichier de la sonde ne contient d’instruction d’écriture ou de DDL dans une chaîne SQL', () => {
    for (const f of fichiersTs(DOSSIER)) {
      const code = fs.readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
      const chaines = [...code.matchAll(/`[^`]*`|'[^'\n]*'/g)].map((m) => m[0])
      for (const c of chaines) {
        expect(c, `${path.basename(f)} : ${c}`).not.toMatch(/\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+(TABLE|INDEX|MATERIALIZED)|DROP\s+|ALTER\s+|TRUNCATE\s|REFRESH\s+MATERIALIZED)\b/i)
      }
    }
  })
})

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== '__tests__') fichiersTs(p, acc)
    } else if (e.name.endsWith('.ts')) acc.push(p)
  }
  return acc
}

/** Parcours des imports de VALEUR (les `import type` sont effacés à l'exécution). */
function grapheImports(entrees: string[]): Map<string, string> {
  const vus = new Map<string, string>()
  const file = entrees.map((f) => [f, path.relative(RACINE, f)] as const)
  while (file.length > 0) {
    const [f, via] = file.shift()!
    if (vus.has(f)) continue
    vus.set(f, via)
    const src = fs.readFileSync(f, 'utf8')
    for (const m of src.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm)) {
      const cible = resoudre(m[1], f)
      if (cible && !vus.has(cible)) file.push([cible, `${via} → ${path.relative(RACINE, cible)}`])
    }
  }
  return vus
}

function resoudre(spec: string, depuis: string): string | null {
  let base: string
  if (spec.startsWith('@/')) base = path.join(RACINE, 'src', spec.slice(2))
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(depuis), spec)
  else return null
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
  }
  return null
}
