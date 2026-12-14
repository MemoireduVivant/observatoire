// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique : un module serveur ne garde aucun état dans une variable de module.
 * Sous le compilateur de Next, les routes API et les pages chargent chacune leur copie d'un
 * module : un `let` de module y existerait deux fois, et une invalidation faite d'un côté
 * laisserait l'autre servir l'ancienne valeur, sans aucun test rouge. L'état passe par
 * `etatProcessus` (`src/lib/etatProcessus.ts`). Fichiers trouvés, jamais listés ; lus par l'arbre
 * syntaxique de TypeScript. Valve : `etat-processus-exempt: <raison>` au-dessus de la déclaration.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import ts from 'typescript'

const RACINE = resolve(__dirname, '../../..')
const BASE = 'src/lib/db'
const VALVE = /etat-processus-exempt:\s*\S/

/** Les fichiers de code de `src/`, hors tests et déclarations. */
function fichiersSource(dossier: string): string[] {
  const trouves: string[] = []
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, entree.name)
    if (entree.isDirectory()) {
      if (['__tests__', '__mocks__', 'node_modules', 'test'].includes(entree.name)) continue
      trouves.push(...fichiersSource(chemin))
    } else if (
      /\.[cm]?[jt]sx?$/.test(entree.name) &&
      !/\.(test|spec)\.[cm]?[jt]sx?$/.test(entree.name) &&
      !/\.d\.[cm]?ts$/.test(entree.name)
    ) {
      trouves.push(chemin)
    }
  }
  return trouves
}

const unix = (chemin: string) => chemin.split(sep).join('/')

/** Le module visé par un import, en chemin relatif à la racine et sans extension. */
function cibleImport(specifier: string, fichier: string): string {
  if (specifier.startsWith('@/')) return `src/${specifier.slice(2)}`
  if (specifier.startsWith('.')) return unix(relative(RACINE, resolve(dirname(join(RACINE, fichier)), specifier)))
  return specifier
}

type Lecture = {
  /** Vrai si le fichier est le module de la base, ou l'importe. */
  serveur: boolean
  /** Lignes des `let` et `var` de module sans valve. */
  variables: number[]
  /** Lignes des `new Pool(…)`. */
  pools: number[]
  /** Clés passées à `etatProcessus`, `null` si la clé n'est pas un texte littéral. */
  cles: (string | null)[]
}

function lire(source: string, fichier = 'src/lib/exemple.ts'): Lecture {
  const sf = ts.createSourceFile(fichier, source, ts.ScriptTarget.Latest, true, /\.[jt]sx$/.test(fichier) ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const ligne = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1
  let serveur = fichier.replace(/\.[cm]?[jt]sx?$/, '') === BASE
  const variables: number[] = []
  for (const instr of sf.statements) {
    if (ts.isImportDeclaration(instr) && ts.isStringLiteral(instr.moduleSpecifier)) {
      if (!instr.importClause?.isTypeOnly && cibleImport(instr.moduleSpecifier.text, fichier) === BASE) serveur = true
    }
    if (ts.isVariableStatement(instr) && !(instr.declarationList.flags & ts.NodeFlags.Const)) {
      const commentaires = (ts.getLeadingCommentRanges(source, instr.getFullStart()) ?? [])
        .map((c) => source.slice(c.pos, c.end))
        .join('\n')
      if (!VALVE.test(commentaires)) variables.push(ligne(instr))
    }
  }
  const pools: number[] = []
  const cles: (string | null)[] = []
  const visiter = (n: ts.Node): void => {
    if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'Pool') pools.push(ligne(n))
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'etatProcessus') {
      const cle = n.arguments[0]
      cles.push(cle && ts.isStringLiteralLike(cle) ? cle.text : null)
    }
    ts.forEachChild(n, visiter)
  }
  visiter(sf)
  return { serveur, variables, pools, cles }
}

const sources = fichiersSource(join(RACINE, 'src')).map((chemin) => {
  const fichier = unix(relative(RACINE, chemin))
  return { fichier, ...lire(readFileSync(chemin, 'utf-8'), fichier) }
})
const serveurs = sources.filter((s) => s.serveur)

describe('état de processus : aucun état de module dans le code serveur', () => {
  it('le détecteur reconnaît un module serveur, ses variables de module et sa valve', () => {
    // Sans ce contrôle, un détecteur qui ne verrait rien rendrait la garde verte partout.
    const base = `import pool from '@/lib/db'\n`
    expect(lire(`${base}let cache = null`)).toMatchObject({ serveur: true, variables: [2] })
    expect(lire(`${base}var cache = null`).variables).toEqual([2])
    expect(lire(`import pool from './db'\nlet a = 0`, 'src/lib/exemple.ts')).toMatchObject({ serveur: true, variables: [2] })
    expect(lire(`import pool from '../db'\nlet a = 0`, 'src/lib/embed/exemple.ts').serveur).toBe(true)
    expect(lire(`let a = 0`, 'src/lib/db.ts').serveur).toBe(true)
    expect(lire(`${base}// etat-processus-exempt: compteur de diagnostic, jamais invalidé\nlet n = 0`).variables).toEqual([])
    expect(lire(`${base}// etat-processus-exempt:\nlet n = 0`).variables).toEqual([2 + 1])
    expect(lire(`${base}const a = 1\nfunction f() {\n  let local = 0\n  return local\n}`).variables).toEqual([])
    expect(lire(`import type { Pool } from '@/lib/db'\nlet a = 0`).serveur).toBe(false)
    expect(lire(`import { x } from './db'\nlet a = 0`, 'src/utils/exemple.ts').serveur).toBe(false)
    expect(lire(`let a = 0`).serveur).toBe(false)
  })

  it('le détecteur reconnaît un pool créé et une clé d’état', () => {
    expect(lire(`const p = new Pool({})`).pools).toEqual([1])
    expect(lire(`const p = (m.pool ??= new Pool({}))`).pools).toEqual([1])
    expect(lire(`// new Pool({})\nconst t = "new Pool()"`).pools).toEqual([])
    expect(lire(`const e = etatProcessus('a', () => ({}))`).cles).toEqual(['a'])
    expect(lire(`const e = etatProcessus(CLE, () => ({}))`).cles).toEqual([null])
  })

  it('trouve le code serveur du produit', () => {
    // Le compte peut changer ; sous cinquante, c'est le détecteur qui a cessé de voir.
    expect(serveurs.map((s) => s.fichier)).toContain('src/lib/db.ts')
    expect(serveurs.map((s) => s.fichier)).toContain('src/lib/siteAccessEtat.ts')
    expect(serveurs.length).toBeGreaterThanOrEqual(50)
  })

  it('aucun module serveur ne déclare de variable de module', () => {
    const fautifs = serveurs.flatMap(({ fichier, variables }) => variables.map((l) => `${fichier}:${l}`))
    expect(
      fautifs,
      'ranger cet état dans etatProcessus (src/lib/etatProcessus.ts) : une variable de module existe une fois par copie du module, et une invalidation n’atteint que la sienne',
    ).toEqual([])
  })

  it('un seul pool de connexions, créé par le module de la base', () => {
    const pools = sources.flatMap(({ fichier, pools }) => pools.map(() => fichier))
    expect(pools).toEqual(['src/lib/db.ts'])
  })

  it('chaque clé d’état est un texte littéral, employé une seule fois', () => {
    const cles = sources.flatMap(({ fichier, cles }) => cles.map((cle) => ({ fichier, cle })))
    expect(cles.filter(({ cle }) => cle === null).map(({ fichier }) => fichier)).toEqual([])
    const vues = cles.map(({ cle }) => cle)
    expect(vues.filter((cle, i) => vues.indexOf(cle) !== i)).toEqual([])
    expect(vues).toContain('db')
  })
})
