// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique : aucun fichier de `src/` ne construit une carte MapLibre hors de
 * `src/lib/carte/creerCarte.ts`. Une carte construite ailleurs fait tomber toute sa page dans un
 * navigateur qui ne peut pas la dessiner. Les fichiers sont trouvés, jamais listés, et lus par
 * l'arbre syntaxique de TypeScript, comme la garde du worker. Non vus : import dynamique, `require`,
 * destructuration, ré-export (aucun dans `src/`). Détail : docs/data-loading.md.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import ts from 'typescript'

const RACINE = process.cwd()
const PORTE = 'src/lib/carte/creerCarte.ts'
const PAQUET = 'maplibre-gl'

/** Les fichiers de code de `src/`, hors tests et déclarations (même recherche que workerMaplibre.garde.test.ts). */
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

/**
 * Les `new` d'une carte de `maplibre-gl` dans une source : `new X.Map(…)` où `X` est l'espace de
 * noms ou l'import par défaut du paquet, et `new Y(…)` où `Y` est `Map` importé nommément,
 * renommage compris. Rend la ligne de chaque construction.
 */
function constructionsDeCarte(source: string, nom = 'source.tsx'): number[] {
  const sf = ts.createSourceFile(nom, source, ts.ScriptTarget.Latest, true, /\.[jt]sx$/.test(nom) ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const espaces = new Set<string>()
  const classes = new Set<string>()
  for (const instruction of sf.statements) {
    if (!ts.isImportDeclaration(instruction) || instruction.importClause?.isTypeOnly) continue
    const nomModule = instruction.moduleSpecifier
    if (!ts.isStringLiteral(nomModule) || nomModule.text !== PAQUET) continue
    const clause = instruction.importClause
    if (clause?.name) espaces.add(clause.name.text)
    const liaisons = clause?.namedBindings
    if (liaisons && ts.isNamespaceImport(liaisons)) espaces.add(liaisons.name.text)
    if (liaisons && ts.isNamedImports(liaisons)) {
      for (const e of liaisons.elements) {
        if (!e.isTypeOnly && (e.propertyName ?? e.name).text === 'Map') classes.add(e.name.text)
      }
    }
  }
  const lignes: number[] = []
  const visiter = (n: ts.Node): void => {
    if (ts.isNewExpression(n)) {
      const cible = n.expression
      const parEspace = ts.isPropertyAccessExpression(cible) && ts.isIdentifier(cible.expression) && espaces.has(cible.expression.text) && cible.name.text === 'Map'
      const parClasse = ts.isIdentifier(cible) && classes.has(cible.text)
      if (parEspace || parClasse) lignes.push(sf.getLineAndCharacterOfPosition(n.getStart()).line + 1)
    }
    ts.forEachChild(n, visiter)
  }
  visiter(sf)
  return lignes
}

const constructions = fichiersSource(join(RACINE, 'src')).flatMap((chemin) => {
  const fichier = relative(RACINE, chemin).split(sep).join('/')
  return constructionsDeCarte(readFileSync(chemin, 'utf-8'), chemin).map((ligne) => ({ fichier, ligne }))
})

describe('carte MapLibre : une seule porte de création', () => {
  it('le détecteur reconnaît chaque forme de construction, et rien d’autre', () => {
    // Sans ce contrôle, un détecteur qui ne reconnaîtrait rien rendrait la garde verte partout.
    const p = `'${PAQUET}'`
    const constructions = [
      `import * as maplibregl from ${p}\nconst m = new maplibregl.Map({})`,
      `import * as ml from ${p}\nconst m = new ml.Map({})`,
      `import maplibregl from ${p}\nconst m = new maplibregl.Map({})`,
      `import { Map } from ${p}\nconst m = new Map({})`,
      `import { Map as Carte, type LngLat } from ${p}\nconst m = new Carte({})`,
      `import * as maplibregl from ${p}\nfunction f() {\n  return new maplibregl.Map(\n    {},\n  )\n}`,
    ]
    const autres = [
      `const m = new Map()`,
      `import * as maplibregl from ${p}\nconst c = new maplibregl.AttributionControl({})`,
      `import type * as maplibregl from ${p}\nlet m: maplibregl.Map`,
      `import { type Map } from ${p}\nconst m = new Map()`,
      `import * as autre from 'autre-paquet'\nconst m = new autre.Map({})`,
      `// import * as maplibregl from ${p}\n// new maplibregl.Map({})`,
      `const texte = "new maplibregl.Map({})"`,
    ]
    expect(constructions.filter((s) => constructionsDeCarte(s).length !== 1)).toEqual([])
    expect(autres.filter((s) => constructionsDeCarte(s).length > 0)).toEqual([])
  })

  it('la porte est la seule construction de src/', () => {
    const porte = constructions.filter(({ fichier }) => fichier === PORTE)
    expect(porte, `${PORTE} ne construit plus de carte : le détecteur a cessé de voir, ou la porte a changé`).toHaveLength(1)
    const ailleurs = constructions.filter(({ fichier }) => fichier !== PORTE).map(({ fichier, ligne }) => `${fichier}:${ligne}`)
    expect(ailleurs, `passer par creerCarte (${PORTE}) : une carte construite ailleurs fait tomber sa page sans WebGL`).toEqual([])
  })
})
