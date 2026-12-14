// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique : chaque appel de `revalidateTag` (de `next/cache`) dans `src/` purge tout de
 * suite, écrit `{ expire: 0 }` en second argument. Depuis Next 16, sans ce second argument
 * l'appel est déprécié, et la forme que suggère Next (`'max'`) sert l'ancien contenu le temps de
 * le régénérer : un réglage de l'admin ne se verrait plus au premier rechargement, sans aucun
 * test rouge (les tests simulent `next/cache`). Fichiers trouvés, jamais listés ; lus par l'arbre
 * syntaxique de TypeScript, alias et import d'espace de noms compris. Toute autre façon d'atteindre
 * `next/cache` (import dynamique, `require`, import par défaut, réexport, accès par crochets) est
 * refusée : la garde ne saurait pas y suivre `revalidateTag`.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import ts from 'typescript'

const RACINE = resolve(__dirname, '../../..')
const MODULE = 'next/cache'
const FONCTION = 'revalidateTag'

/** Les fichiers de code de `src/`, hors tests et déclarations. */
function fichiersSource(dossier: string): string[] {
  const trouves: string[] = []
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, entree.name)
    if (entree.isDirectory()) {
      if (entree.name === '__tests__' || entree.name === '__mocks__' || entree.name === 'node_modules') continue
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

/** Vrai si l'argument est exactement l'objet littéral `{ expire: 0 }`. */
function estExpirationImmediate(n: ts.Expression | undefined): boolean {
  if (!n || !ts.isObjectLiteralExpression(n) || n.properties.length !== 1) return false
  const p = n.properties[0]
  if (!ts.isPropertyAssignment(p)) return false
  const nom = ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) ? p.name.text : undefined
  return nom === 'expire' && ts.isNumericLiteral(p.initializer) && Number(p.initializer.text) === 0
}

type Appel = { ligne: number; conforme: boolean; texte: string }

/**
 * Les appels de `revalidateTag` importé de `next/cache` dans une source, les références à la
 * fonction qui ne sont pas un appel (passée en valeur, elle échapperait au contrôle), et les
 * lignes qui atteignent `next/cache` par une forme que ce lecteur ne suit pas.
 */
function lireAppels(source: string, nom = 'source.ts'): { appels: Appel[]; referencesNues: number[]; formesNonSuivies: number[] } {
  const sf = ts.createSourceFile(nom, source, ts.ScriptTarget.Latest, true, /\.[jt]sx$/.test(nom) ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const alias = new Set<string>()
  const espaces = new Set<string>()
  const ligne = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1
  const formesNonSuivies: number[] = []
  const viseLeModule = (n: ts.Expression | undefined) => !!n && ts.isStringLiteralLike(n) && n.text === MODULE
  for (const instr of sf.statements) {
    if (ts.isExportDeclaration(instr) && viseLeModule(instr.moduleSpecifier)) formesNonSuivies.push(ligne(instr))
    if (!ts.isImportDeclaration(instr) || !viseLeModule(instr.moduleSpecifier)) continue
    if (instr.importClause?.name) formesNonSuivies.push(ligne(instr))
    const liaisons = instr.importClause?.namedBindings
    if (!liaisons) continue
    if (ts.isNamespaceImport(liaisons)) espaces.add(liaisons.name.text)
    else for (const e of liaisons.elements) if ((e.propertyName ?? e.name).text === FONCTION) alias.add(e.name.text)
  }
  const estCible = (e: ts.Expression) =>
    (ts.isIdentifier(e) && alias.has(e.text)) ||
    (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && espaces.has(e.expression.text) && e.name.text === FONCTION)
  const appels: Appel[] = []
  const referencesNues: number[] = []
  const visiter = (n: ts.Node): void => {
    // `import('next/cache')` et `require('next/cache')` : ce qu'ils rendent n'est pas suivi.
    if (
      ts.isCallExpression(n) &&
      (n.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(n.expression) && n.expression.text === 'require')) &&
      viseLeModule(n.arguments[0])
    ) {
      formesNonSuivies.push(ligne(n))
    }
    // L'espace de noms employé autrement que par `espace.nom` : crochets, déstructuration, valeur.
    if (ts.isIdentifier(n) && espaces.has(n.text)) {
      const p = n.parent
      const objetDunAcces = ts.isPropertyAccessExpression(p) && p.expression === n
      const nomDeMembre = (ts.isPropertyAccessExpression(p) && p.name === n) || (ts.isPropertyAssignment(p) && p.name === n)
      if (!objetDunAcces && !nomDeMembre) formesNonSuivies.push(ligne(n))
    }
    if (ts.isCallExpression(n) && estCible(n.expression)) {
      appels.push({ ligne: ligne(n), conforme: n.arguments.length === 2 && estExpirationImmediate(n.arguments[1]), texte: n.getText(sf) })
      n.arguments.forEach(visiter)
      return
    }
    const nomDeMembre =
      ts.isIdentifier(n) &&
      ((ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) || (ts.isPropertyAssignment(n.parent) && n.parent.name === n))
    if ((ts.isIdentifier(n) || ts.isPropertyAccessExpression(n)) && estCible(n) && !nomDeMembre) {
      referencesNues.push(ligne(n))
      return
    }
    ts.forEachChild(n, visiter)
  }
  for (const instr of sf.statements) if (!ts.isImportDeclaration(instr)) visiter(instr)
  return { appels, referencesNues, formesNonSuivies }
}

const sources = fichiersSource(join(RACINE, 'src')).map((chemin) => ({
  fichier: relative(RACINE, chemin).split(sep).join('/'),
  ...lireAppels(readFileSync(chemin, 'utf-8'), chemin),
}))
const appels = sources.flatMap(({ fichier, appels }) => appels.map((a) => ({ fichier, ...a })))

describe('purges du cache : immédiates, écrites en toutes lettres', () => {
  it('le détecteur reconnaît chaque forme d’appel, et la seule forme conforme', () => {
    // Sans ce contrôle, un détecteur qui ne verrait rien rendrait la garde verte partout.
    const imp = `import { revalidateTag } from '${MODULE}'\n`
    const conformes = [
      `${imp}revalidateTag('a', { expire: 0 })`,
      `${imp}revalidateTag(TAG, { 'expire': 0 })`,
      `import { revalidateTag as purger } from '${MODULE}'\npurger('a', { expire: 0 })`,
      `import * as cache from '${MODULE}'\ncache.revalidateTag('a', { expire: 0 })`,
      `${imp}if (x) revalidateTag('a', {\n  expire: 0,\n})`,
    ]
    const nonConformes = [
      `${imp}revalidateTag('a')`,
      `${imp}revalidateTag('a', 'max')`,
      `${imp}revalidateTag('a', { expire: 60 })`,
      `${imp}revalidateTag('a', { expire: 0, revalidate: 0 })`,
      `${imp}const profil = { expire: 0 }\nrevalidateTag('a', profil)`,
      `import { revalidateTag as purger } from '${MODULE}'\npurger('a', 'max')`,
      `import * as cache from '${MODULE}'\ncache.revalidateTag('a')`,
    ]
    const horsCible = [
      `// revalidateTag('a')`,
      `const t = "revalidateTag('a')"`,
      `import { revalidateTag } from './autre'\nrevalidateTag('a')`,
      `${imp}const revalidateTagX = 1`,
      `${imp}autre.revalidateTag('a')`,
      `${imp}const o = { revalidateTag: 1 }`,
    ]
    expect(conformes.map((s) => lireAppels(s).appels.map((a) => a.conforme))).toEqual(conformes.map(() => [true]))
    expect(nonConformes.map((s) => lireAppels(s).appels.map((a) => a.conforme))).toEqual(nonConformes.map(() => [false]))
    expect(horsCible.map((s) => lireAppels(s).appels.length + lireAppels(s).referencesNues.length)).toEqual(horsCible.map(() => 0))
    expect(lireAppels(`${imp}const f = revalidateTag`).referencesNues).toEqual([2])
  })

  it('le détecteur signale chaque forme qu’il ne suit pas', () => {
    const espace = `import * as cache from '${MODULE}'\n`
    const nonSuivies = [
      `const { revalidateTag } = await import('${MODULE}')\nrevalidateTag('a')`,
      `const { revalidateTag } = require('${MODULE}')\nrevalidateTag('a')`,
      `import cache from '${MODULE}'\ncache.revalidateTag('a')`,
      `export { revalidateTag as purger } from '${MODULE}'`,
      `export * from '${MODULE}'`,
      `${espace}cache['revalidateTag']('a')`,
      `${espace}const { revalidateTag: purger } = cache\npurger('a')`,
      `${espace}appliquer(cache)`,
    ]
    const suivies = [
      `import { revalidateTag, revalidatePath } from '${MODULE}'\nrevalidatePath('/')`,
      `${espace}cache.revalidatePath('/')`,
      `import { unstable_cache } from '${MODULE}'\nconst o = { cache: 1 }`,
      `const m = await import('./autre')`,
    ]
    expect(nonSuivies.map((s) => lireAppels(s).formesNonSuivies.length > 0)).toEqual(nonSuivies.map(() => true))
    expect(suivies.map((s) => lireAppels(s).formesNonSuivies)).toEqual(suivies.map(() => []))
  })

  it('trouve les purges du produit', () => {
    // Neuf appels, dont la purge de l'admin après chaque enregistrement. Une purge retirée, c'est
    // un réglage qui ne se voit plus au premier rechargement : le plancher ne baisse qu'en le sachant.
    expect(appels.map(({ fichier }) => fichier)).toContain('src/lib/adminConfigEcriture.ts')
    expect(appels.length).toBeGreaterThanOrEqual(9)
  })

  it('next/cache n’est atteint que par un import statique, nommé ou d’espace de noms', () => {
    const fautifs = sources.flatMap(({ fichier, formesNonSuivies }) => formesNonSuivies.map((l) => `${fichier}:${l}`))
    expect(fautifs, `importer de 'next/cache' en statique : la garde des purges ne suit aucune autre forme`).toEqual([])
  })

  it('chaque appel de revalidateTag porte { expire: 0 } en second argument', () => {
    const fautifs = appels.filter(({ conforme }) => !conforme).map(({ fichier, ligne, texte }) => `${fichier}:${ligne} ${texte}`)
    expect(fautifs, `écrire revalidateTag(tag, { expire: 0 }) : 'max' ou un appel sans second argument servent l'ancien contenu`).toEqual([])
  })

  it('revalidateTag n’est jamais passé en valeur, hors de portée de ce contrôle', () => {
    const fautifs = sources.flatMap(({ fichier, referencesNues }) => referencesNues.map((l) => `${fichier}:${l}`))
    expect(fautifs).toEqual([])
  })
})
