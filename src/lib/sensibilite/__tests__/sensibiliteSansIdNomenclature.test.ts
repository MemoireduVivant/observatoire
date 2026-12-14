// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde G4 (story `backlog-sensibilite-2`, AC2) : un niveau de sensibilité se lit par son
 * `cd_nomenclature` en texte, jamais par son `id_nomenclature`, jamais comme un nombre.
 *
 * Trois formes interdites, dans `scripts/**\/*.sql` et `src/**\/*.ts(x)` :
 *   1. `id_nomenclature_sensitivity` comparé à un littéral (`= 69`, `<> '67'`, `IN (68, 69)`) :
 *      l'identifiant change d'une base à l'autre ; sur la base d'à côté, `69` n'est plus la
 *      maille 10 km et rien ne rougit ;
 *   2. un cast entier d'un code de sensibilité (`cd_nomenclature::int`, `CAST(… AS integer)`,
 *      `parseInt(…sensi…)`, `Number(…sensi…)`) : `1b` le casse, ou pire, le lit comme `1` ;
 *   3. `COALESCE(…sensi…, 0)` : une sensibilité absente devient « non sensible », diffusée au
 *      point exact. Le repli prudent est `non_diffuse` (`grainPour(null)`).
 *
 * Garde simple, sans ancre d'invariant : l'invariant de série viendra en story 5b.
 *
 * Les commentaires sont exclus (SQL : `--` et `/* … *\/` hors chaîne ; TS : `stripComments`),
 * les tests aussi : ils citent les formes interdites pour les prouver.
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { describe, it, expect, afterAll } from 'vitest'
import { stripComments } from '@/test/stripComments'

const REPO_ROOT = path.resolve(__dirname, '../../../..')

interface Violation {
  file: string
  line: number
  forme: string
  extrait: string
}

/** Retire les commentaires SQL hors chaîne, en gardant les sauts de ligne à leur place. */
export function stripSqlComments(sql: string): string {
  let out = ''
  let i = 0
  let enChaine = false
  while (i < sql.length) {
    const c = sql[i]
    const n = sql[i + 1]
    if (enChaine) {
      out += c
      if (c === "'") enChaine = false
      i++
    } else if (c === "'") {
      enChaine = true
      out += c
      i++
    } else if (c === '-' && n === '-') {
      while (i < sql.length && sql[i] !== '\n') {
        out += ' '
        i++
      }
    } else if (c === '/' && n === '*') {
      const fin = sql.indexOf('*/', i + 2)
      const stop = fin === -1 ? sql.length : fin + 2
      for (; i < stop; i++) out += sql[i] === '\n' ? '\n' : ' '
    } else {
      out += c
      i++
    }
  }
  return out
}

const ENTIER = '(?:int|integer|int2|int4|int8|smallint|bigint|numeric)'
const CMP = '(?:===|!==|=|<>|!=|<=|>=|<|>)'

const FORMES: Array<{ forme: string; re: RegExp }> = [
  {
    forme: 'id_nomenclature_sensitivity comparé à un littéral',
    re: new RegExp(`id_nomenclature_sensitivity\\s*${CMP}\\s*'?\\d`, 'gi'),
  },
  {
    forme: 'littéral comparé à id_nomenclature_sensitivity',
    re: new RegExp(`\\b\\d+'?\\s*${CMP}\\s*(?:"?\\w+"?\\.)?"?id_nomenclature_sensitivity\\b`, 'gi'),
  },
  {
    forme: 'id_nomenclature_sensitivity dans une liste de littéraux',
    re: /id_nomenclature_sensitivity\s+(?:not\s+)?in\s*\(\s*'?\d/gi,
  },
  {
    forme: 'cast entier d’un code de sensibilité',
    re: new RegExp(`(?:\\w*sensi\\w*|cd_nomenclature)"?\\s*\\)?\\s*::\\s*${ENTIER}\\b`, 'gi'),
  },
  {
    forme: 'CAST(… AS entier) d’un code de sensibilité',
    re: new RegExp(`cast\\s*\\([^()]*(?:sensi|cd_nomenclature)[^()]*\\bas\\s+${ENTIER}\\b`, 'gi'),
  },
  {
    forme: 'conversion numérique JS d’un code de sensibilité',
    re: /\b(?:parseInt|parseFloat|Number)\s*\([^()]*sensi/gi,
  },
  {
    forme: 'COALESCE(…sensi…, 0)',
    re: /coalesce\s*\([^()]*sensi[^()]*,\s*'?0'?\s*\)/gi,
  },
]

export function estExclu(rel: string): boolean {
  return (
    rel.includes('/__tests__/') ||
    rel.includes('/__mocks__/') ||
    rel.startsWith('src/test/') ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(rel)
  )
}

function walk(dir: string, exts: string[]): string[] {
  const out: string[] = []
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue
    const full = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...walk(full, exts))
    else if (exts.includes(path.extname(e.name))) out.push(full)
  }
  return out
}

export function fichiersScannes(root = REPO_ROOT): { sql: string[]; ts: string[] } {
  return {
    sql: walk(path.join(root, 'scripts'), ['.sql']),
    ts: walk(path.join(root, 'src'), ['.ts', '.tsx']),
  }
}

export function chercherViolations(files: string[], root = REPO_ROOT): Violation[] {
  const violations: Violation[] = []
  for (const abs of files) {
    const rel = path.relative(root, abs).split(path.sep).join('/')
    if (estExclu(rel)) continue
    const brut = fs.readFileSync(abs, 'utf8')
    const code = abs.endsWith('.sql') ? stripSqlComments(brut) : stripComments(brut)
    for (const { forme, re } of FORMES) {
      for (const m of code.matchAll(new RegExp(re.source, re.flags))) {
        const line = code.slice(0, m.index).split('\n').length
        violations.push({ file: rel, line, forme, extrait: m[0] })
      }
    }
  }
  return violations
}

describe('G4 : la sensibilité ne se lit jamais par son id_nomenclature ni comme un nombre', () => {
  it('scanne une surface non vide (une garde à zéro fichier est verte pour rien)', () => {
    const { sql, ts } = fichiersScannes()
    expect(sql.length).toBeGreaterThan(30)
    expect(ts.length).toBeGreaterThan(500)
  })

  it('aucune forme interdite dans scripts/**/*.sql ni src/**/*.ts', () => {
    const { sql, ts } = fichiersScannes()
    expect(chercherViolations([...sql, ...ts])).toEqual([])
  })
})

describe('G4 : une mutation injectée la fait rougir', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'g4-sensi-'))
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

  function ecrire(rel: string, contenu: string): string {
    const abs = path.join(tmp, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, contenu)
    return abs
  }

  it.each([
    ['scripts/a.sql', 'SELECT 1 FROM s WHERE s.id_nomenclature_sensitivity = 69;'],
    ['scripts/b.sql', "SELECT 1 FROM s WHERE id_nomenclature_sensitivity <> '67';"],
    ['scripts/c.sql', 'SELECT 1 FROM s WHERE 69 = s.id_nomenclature_sensitivity;'],
    ['scripts/d.sql', 'SELECT 1 FROM s WHERE id_nomenclature_sensitivity IN (68, 69);'],
    ['scripts/e.sql', 'SELECT n.cd_nomenclature::int AS niveau FROM n;'],
    ['scripts/f.sql', 'SELECT CAST(n.cd_nomenclature AS integer) FROM n;'],
    ['scripts/g.sql', 'SELECT COALESCE(sensi_niveau, 0) FROM s;'],
    ['scripts/h.sql', "SELECT coalesce(s.sensi_code, '0') FROM s;"],
    ['scripts/i.sql', 'SELECT sensi_code::smallint FROM s;'],
    ['src/j.ts', "const sql = `WHERE s.id_nomenclature_sensitivity = 70`"],
    ['src/k.ts', 'const niveau = parseInt(row.sensi_code, 10)'],
    ['src/l.ts', 'const niveau = Number(row.code_sensibilite)'],
    ['src/m.ts', 'if (x.id_nomenclature_sensitivity === 69) {}'],
    ['src/n.ts', 'if (x.id_nomenclature_sensitivity !== 69) {}'],
    ['src/o.ts', 'if (69 === x.id_nomenclature_sensitivity) {}'],
  ])('%s', (rel, contenu) => {
    const abs = ecrire(rel, contenu)
    expect(chercherViolations([abs], tmp)).toHaveLength(1)
  })

  it.each([
    ['scripts/ok1.sql', "SELECT 1 FROM s JOIN n ON n.id_nomenclature = s.id_nomenclature_sensitivity WHERE n.cd_nomenclature = '1b';"],
    ['scripts/ok2.sql', "SELECT ref_nomenclatures.get_id_nomenclature('SENSIBILITE', '2');"],
    ['scripts/ok3.sql', '-- interdit : id_nomenclature_sensitivity = 69\nSELECT 1;'],
    ['scripts/ok4.sql', "/* COALESCE(sensi, 0) */ SELECT 'id_nomenclature_sensitivity -- = 69';"],
    ['scripts/ok5.sql', 'SELECT 1 FROM s WHERE s.id_nomenclature_sensitivity = $1;'],
    ['src/ok6.ts', "// parseInt(sensi) est interdit\nconst a = grainPour(row.cd_nomenclature)"],
  ])('ne mord pas sur la forme permise %s', (rel, contenu) => {
    const abs = ecrire(rel, contenu)
    expect(chercherViolations([abs], tmp)).toEqual([])
  })

  it('rapporte le bon numéro de ligne', () => {
    const abs = ecrire('scripts/ligne.sql', 'SELECT 1;\n-- commentaire\nSELECT 2 WHERE id_nomenclature_sensitivity = 71;\n')
    expect(chercherViolations([abs], tmp)).toEqual([
      expect.objectContaining({ file: 'scripts/ligne.sql', line: 3 }),
    ])
  })
})
